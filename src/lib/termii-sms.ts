export type TermiiConfig = {
  apiKey: string;
  baseUrl: string;
  senderId: string;
  transactionalChannel: "dnd" | "generic";
};

export function normalizeTermiiPhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "234" + digits.slice(1);
  return /^234(70|80|81|90|91)\d{8}$/.test(digits) ? digits : null;
}

export function getTermiiConfig(
  env: Record<string, string | undefined> = process.env,
): { config: TermiiConfig | null; error?: string } {
  const apiKey = env.TERMII_API_KEY?.trim();
  const senderId = env.TERMII_SENDER_ID?.trim();
  const rawBaseUrl = env.TERMII_BASE_URL?.trim();
  if (!apiKey || !senderId || !rawBaseUrl) {
    return { config: null, error: "Termii is selected but TERMII_API_KEY, TERMII_SENDER_ID or TERMII_BASE_URL is missing." };
  }
  if (!/^[A-Za-z0-9]{3,11}$/.test(senderId)) {
    return { config: null, error: "Termii sender ID must be 3–11 alphanumeric characters and must be approved by Termii." };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    return { config: null, error: "TERMII_BASE_URL must be a valid HTTPS URL from the Termii dashboard." };
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    return { config: null, error: "TERMII_BASE_URL must be an HTTPS base URL without credentials, query strings or fragments." };
  }
  const baseUrl = rawBaseUrl.replace(/\/+$/, "").replace(/\/api$/i, "");
  const channel = (env.TERMII_TRANSACTIONAL_CHANNEL || "dnd").trim().toLowerCase();
  if (channel !== "dnd" && channel !== "generic") {
    return { config: null, error: "TERMII_TRANSACTIONAL_CHANNEL must be dnd or generic." };
  }
  return { config: { apiKey, baseUrl, senderId, transactionalChannel: channel } };
}

export function buildTermiiSmsPayload(
  to: string | string[],
  message: string,
  config: TermiiConfig,
  channel: "dnd" | "generic" = config.transactionalChannel,
) {
  return {
    api_key: config.apiKey,
    to,
    from: config.senderId,
    sms: message,
    type: "plain",
    channel,
  };
}

async function postTermii(
  path: string,
  payload: ReturnType<typeof buildTermiiSmsPayload>,
  fetcher: typeof fetch,
) {
  const response = await fetcher(`${payloadBase(payload, path)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });
  let data: any;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  const accepted = response.ok && (data?.code === "ok" || Boolean(data?.message_id || data?.message_id_str));
  return { accepted, data, status: response.status };
}

function payloadBase(payload: ReturnType<typeof buildTermiiSmsPayload>, path: string) {
  // The API host is supplied by the account dashboard; do not hard-code a regional host.
  const config = activeConfigForPayload.get(payload);
  if (!config) throw new Error("Termii configuration was not attached to the request.");
  return `${config.baseUrl}/api/sms/${path}`;
}

const activeConfigForPayload = new WeakMap<object, TermiiConfig>();

function configuredPayload(
  to: string | string[],
  message: string,
  config: TermiiConfig,
  channel: "dnd" | "generic",
) {
  const payload = buildTermiiSmsPayload(to, message, config, channel);
  activeConfigForPayload.set(payload, config);
  return payload;
}

export async function sendTermiiSms(
  opts: { to: string; message: string },
  configResult = getTermiiConfig(),
  fetcher: typeof fetch = fetch,
) {
  if (!configResult.config) return { ok: false, skipped: true, error: configResult.error };
  const to = normalizeTermiiPhone(opts.to);
  if (!to) return { ok: false, skipped: true, error: "Invalid Nigerian mobile number." };
  const config = configResult.config;
  try {
    const payload = configuredPayload(to, opts.message, config, config.transactionalChannel);
    const result = await postTermii("send", payload, fetcher);
    if (!result.accepted) {
      return { ok: false, error: result.data?.message || result.data?.error || `Termii rejected the SMS (HTTP ${result.status}).` };
    }
    return { ok: true, id: result.data?.message_id_str || result.data?.message_id, data: result.data };
  } catch (error) {
    // Do not automatically retry an ambiguous timeout: the provider may have accepted
    // the message before the connection failed, and a retry could charge/send twice.
    console.error("[sms error – termii]", error);
    return { ok: false, error: error instanceof Error ? error.message : "Termii request failed." };
  }
}

export async function sendTermiiBulkSms(
  opts: { numbers: string[]; message: string },
  configResult = getTermiiConfig(),
  fetcher: typeof fetch = fetch,
) {
  if (!configResult.config) {
    return { ok: false as const, skipped: true, sent: 0, failed: opts.numbers.length, errors: [configResult.error || "Termii is not configured."] };
  }
  const config = configResult.config;
  const unique = Array.from(new Set(opts.numbers.map(normalizeTermiiPhone).filter((value): value is string => Boolean(value))));
  const invalid = opts.numbers.length - unique.length;
  let accepted = 0;
  let failed = invalid;
  const errors: string[] = invalid ? [`${invalid} invalid or duplicate phone number(s) were excluded.`] : [];
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    try {
      // Bulk parent messaging is promotional/non-transactional, so use generic.
      const payload = configuredPayload(batch, opts.message, config, "generic");
      const result = await postTermii("send/bulk", payload, fetcher);
      if (result.accepted) accepted += batch.length;
      else {
        failed += batch.length;
        errors.push(result.data?.message || result.data?.error || `Termii rejected batch ${Math.floor(i / 100) + 1} (HTTP ${result.status}).`);
      }
    } catch (error) {
      failed += batch.length;
      errors.push(error instanceof Error ? error.message : "Termii bulk request failed.");
    }
  }
  return { ok: accepted > 0, skipped: false, sent: accepted, failed, errors: Array.from(new Set(errors)) };
}

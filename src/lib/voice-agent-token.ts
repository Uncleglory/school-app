import crypto from "crypto";

// Short-lived proof that a logged-in school user opened the voice assistant.
// The app mints it (after checking the normal login), the ElevenLabs agent
// sends it back on every tool call, and the /api/voice routes verify it.

const DEFAULT_TTL_SECONDS = 30 * 60;

function sessionKey(): Buffer | null {
  const base = process.env.AUTH_SECRET;
  if (!base) return null;
  return crypto
    .createHmac("sha256", base)
    .update("voice-agent-session-v1")
    .digest();
}

function sign(payload: string, key: Buffer) {
  return crypto.createHmac("sha256", key).update(payload).digest("base64url");
}

export function signVoiceSession(
  user: { id: string; role: string },
  ttlSeconds = DEFAULT_TTL_SECONDS
) {
  const key = sessionKey();
  if (!key) throw new Error("AUTH_SECRET is not set");

  const payload = Buffer.from(
    JSON.stringify({
      uid: user.id,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    })
  ).toString("base64url");

  return `${payload}.${sign(payload, key)}`;
}

export function verifyVoiceSession(token: string, nowMs = Date.now()) {
  const key = sessionKey();
  if (!key || !token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;

  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(signature);
  if (given.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(given, expected)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof data?.uid !== "string" ||
      typeof data?.role !== "string" ||
      typeof data?.exp !== "number"
    ) {
      return null;
    }
    if (data.exp * 1000 < nowMs) return null;
    return { userId: data.uid as string, role: data.role as string };
  } catch {
    return null;
  }
}

// Splits a spoken name into up to 4 lowercase search words.
export function nameTokens(query: string) {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
}

export function naira(amount: number) {
  return `₦${Math.round(amount).toLocaleString("en-US")}`;
}

// Roles allowed to open the voice assistant at all. Each command still checks
// its own, stricter list.
export const VOICE_SESSION_ROLES = ["ADMIN", "ACCOUNTANT", "MANAGER"] as const;

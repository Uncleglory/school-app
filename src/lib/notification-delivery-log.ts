import { createHmac } from "node:crypto";
import { db } from "@/lib/db";

export type DeliveryChannel = "EMAIL" | "SMS";
export type DeliveryStatus = "ACCEPTED" | "FAILED" | "SKIPPED";

function recipientFingerprint(recipient: string): { hash: string; masked: string } {
  const normalized = recipient.trim().toLowerCase();
  const key = process.env.AUTH_SECRET;
  if (!key) throw new Error("AUTH_SECRET is required to fingerprint notification recipients safely.");
  const hash = createHmac("sha256", key).update(normalized).digest("hex");
  if (normalized.includes("@")) {
    const [local, domain] = normalized.split("@");
    return { hash, masked: `${local.slice(0, 1)}***@${domain || ""}` };
  }
  const digits = normalized.replace(/\D/g, "");
  return { hash, masked: digits.length >= 4 ? `***${digits.slice(-4)}` : "***" };
}

/**
 * Best-effort audit logging: provider delivery must never fail because an
 * audit write failed. Do not pass message bodies, API keys or full recipients.
 */
export async function recordNotificationDelivery(input: {
  channel: DeliveryChannel;
  category?: string;
  recipient: string;
  provider: string;
  status: DeliveryStatus;
  providerMessageId?: string | null;
  error?: unknown;
  segments?: number;
}) {
  try {
    const recipientData = recipientFingerprint(input.recipient);
    const costPerSegment = Number.parseInt(process.env.SMS_COST_PER_SEGMENT_KOBO || "0", 10);
    const estimatedCostKobo =
      input.channel === "SMS" && Number.isFinite(costPerSegment) && costPerSegment > 0
        ? Math.max(1, input.segments || 1) * costPerSegment
        : 0;
    const safeError =
      input.error == null
        ? null
        : String(input.error instanceof Error ? input.error.message : input.error)
            .replace(/(api[_ -]?key|password|secret|token)\s*[:=]\s*\S+/gi, "$1=[redacted]")
            .slice(0, 240);

    await db.notificationDeliveryLog.create({
      data: {
        channel: input.channel,
        category: input.category || "OTHER",
        recipientHash: recipientData.hash,
        recipientMasked: recipientData.masked,
        provider: input.provider,
        status: input.status,
        providerMessageId: input.providerMessageId || null,
        error: safeError,
        segments: Math.max(1, input.segments || 1),
        estimatedCostKobo,
      },
    });
  } catch (error) {
    console.error("[notification delivery audit error]", error);
  }
}

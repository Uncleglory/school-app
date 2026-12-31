import crypto from "crypto";

type PaymentMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "MOBILE_MONEY" | "CHEQUE";
export type VoicePaymentItem = {
  invoiceId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
};
type ApprovalPayload = {
  uid: string;
  sessionHash: string;
  exp: number;
  nonce: string;
  payments: VoicePaymentItem[];
};

function approvalKey(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", secret).update("glory-voice-payment-approval-v1").digest();
}
function signature(payload: string) {
  return crypto.createHmac("sha256", approvalKey()).update(payload).digest("base64url");
}
export function createVoicePaymentApproval(
  userId: string,
  sessionToken: string,
  payments: VoicePaymentItem[],
  ttlSeconds = 180
) {
  const payload: ApprovalPayload = {
    uid: userId,
    sessionHash: crypto.createHash("sha256").update(sessionToken).digest("base64url"),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: crypto.randomBytes(24).toString("base64url"),
    payments,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + signature(encoded);
}
export function verifyVoicePaymentApproval(
  token: string,
  userId: string,
  sessionToken: string
): (ApprovalPayload & { nonce: string }) | null {
  try {
    const [encoded, supplied, extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected = Buffer.from(signature(encoded));
    const actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ApprovalPayload;
    const sessionHash = crypto.createHash("sha256").update(sessionToken).digest("base64url");
    if (
      payload.uid !== userId ||
      payload.sessionHash !== sessionHash ||
      typeof payload.exp !== "number" ||
      payload.exp * 1000 < Date.now() ||
      typeof payload.nonce !== "string" ||
      !Array.isArray(payload.payments) ||
      payload.payments.length < 1 ||
      payload.payments.length > 20
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

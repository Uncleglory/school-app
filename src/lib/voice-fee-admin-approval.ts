import crypto from "crypto";

export type VoiceFeeAdminOperation = "UPDATE_INVOICE" | "REVOKE_SCHOLARSHIP";
type Payload = {
  uid: string;
  sessionHash: string;
  exp: number;
  nonce: string;
  operation: VoiceFeeAdminOperation;
  invoiceId: string;
  invoiceNumber: string;
  studentName: string;
  admissionNo: string;
  className: string;
  reason: string;
  before: { description: string | null; amount: string; amountPaid: string; issuedAt: string; dueDate: string; status: string };
  after?: { description: string; amount: string; issuedAt: string; dueDate: string };
};
function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", secret).update("glory-voice-fee-admin-v1").digest();
}
function sign(value: string) { return crypto.createHmac("sha256", key()).update(value).digest("base64url"); }
export function createVoiceFeeAdminApproval(userId: string, sessionToken: string, data: Omit<Payload, "uid" | "sessionHash" | "exp" | "nonce">, ttlSeconds = 180) {
  const payload: Payload = {
    uid: userId,
    sessionHash: crypto.createHash("sha256").update(sessionToken).digest("base64url"),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: crypto.randomBytes(24).toString("base64url"),
    ...data,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
}
export function verifyVoiceFeeAdminApproval(token: string, userId: string, sessionToken: string): Payload | null {
  try {
    const [encoded, supplied, extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected = Buffer.from(sign(encoded));
    const actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Payload;
    const sessionHash = crypto.createHash("sha256").update(sessionToken).digest("base64url");
    if (payload.uid !== userId || payload.sessionHash !== sessionHash || typeof payload.exp !== "number" ||
      payload.exp * 1000 < Date.now() || !["UPDATE_INVOICE", "REVOKE_SCHOLARSHIP"].includes(payload.operation) ||
      typeof payload.nonce !== "string" || typeof payload.invoiceId !== "string" || typeof payload.invoiceNumber !== "string" ||
      typeof payload.studentName !== "string" || typeof payload.admissionNo !== "string" || typeof payload.reason !== "string" ||
      !payload.before || typeof payload.before.amount !== "string") return null;
    return payload;
  } catch { return null; }
}

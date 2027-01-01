import crypto from "crypto";

type ScholarshipPayload = {
  uid: string;
  sessionHash: string;
  exp: number;
  nonce: string;
  invoiceId: string;
  invoiceNumber: string;
  studentName: string;
  amount: string;
  reason: string;
};
function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", secret).update("glory-voice-scholarship-approval-v1").digest();
}
function sign(value: string) { return crypto.createHmac("sha256", key()).update(value).digest("base64url"); }
export function createVoiceScholarshipApproval(userId: string, sessionToken: string, data: Omit<ScholarshipPayload, "uid" | "sessionHash" | "exp" | "nonce">, ttlSeconds = 180) {
  const payload: ScholarshipPayload = {
    uid: userId,
    sessionHash: crypto.createHash("sha256").update(sessionToken).digest("base64url"),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: crypto.randomBytes(24).toString("base64url"),
    ...data,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
}
export function verifyVoiceScholarshipApproval(token: string, userId: string, sessionToken: string): ScholarshipPayload | null {
  try {
    const [encoded, supplied, extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected = Buffer.from(sign(encoded));
    const actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ScholarshipPayload;
    const sessionHash = crypto.createHash("sha256").update(sessionToken).digest("base64url");
    if (payload.uid !== userId || payload.sessionHash !== sessionHash || typeof payload.exp !== "number" ||
      payload.exp * 1000 < Date.now() || typeof payload.nonce !== "string" || typeof payload.invoiceId !== "string" ||
      typeof payload.invoiceNumber !== "string" || typeof payload.studentName !== "string" || typeof payload.reason !== "string" ||
      typeof payload.amount !== "string") return null;
    return payload;
  } catch { return null; }
}

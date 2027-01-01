import crypto from "crypto";

export type VoiceWritePayload =
  | { kind: "STUDENT_ATTENDANCE"; classId: string; date: string; entries: { studentId: string; status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "HALF_DAY"; note?: string }[] }
  | { kind: "EXAM_RESULTS"; examId: string; classId: string; entries: { studentId: string; subjectId: string; score: number; remark?: string }[] }
  | { kind: "STAFF_ATTENDANCE"; date: string; entries: { staffId: string; status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "HALF_DAY"; checkIn?: string; checkOut?: string; note?: string }[] };

type SignedPayload = { uid: string; sessionHash: string; exp: number; nonce: string; write: VoiceWritePayload };
function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", secret).update("glory-voice-write-approval-v1").digest();
}
function sign(encoded: string) { return crypto.createHmac("sha256", key()).update(encoded).digest("base64url"); }
export function createVoiceWriteApproval(userId: string, sessionToken: string, write: VoiceWritePayload, ttlSeconds = 180) {
  const payload: SignedPayload = { uid:userId, sessionHash:crypto.createHash("sha256").update(sessionToken).digest("base64url"), exp:Math.floor(Date.now()/1000)+ttlSeconds, nonce:crypto.randomBytes(24).toString("base64url"), write };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
}
export function verifyVoiceWriteApproval(token: string, userId: string, sessionToken: string): (SignedPayload & { nonce: string }) | null {
  try {
    const [encoded,supplied,extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected=Buffer.from(sign(encoded)), actual=Buffer.from(supplied);
    if (expected.length!==actual.length || !crypto.timingSafeEqual(expected,actual)) return null;
    const payload=JSON.parse(Buffer.from(encoded,"base64url").toString("utf8")) as SignedPayload;
    const sessionHash=crypto.createHash("sha256").update(sessionToken).digest("base64url");
    if (payload.uid!==userId || payload.sessionHash!==sessionHash || typeof payload.exp!=="number" || payload.exp*1000<Date.now() ||
      typeof payload.nonce!=="string" || !payload.write || !["STUDENT_ATTENDANCE","STAFF_ATTENDANCE","EXAM_RESULTS"].includes(payload.write.kind)) return null;
    return payload;
  } catch { return null; }
}

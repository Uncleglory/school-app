import crypto from "crypto";

export type LibraryApprovalPayload = {
  uid: string;
  sessionHash: string;
  exp: number;
  nonce: string;
  action: "LOAN" | "RETURN";
  bookId: string;
  loanId?: string;
  borrowerId?: string;
  bookTitle: string;
  bookAuthor: string;
  borrowerName: string;
  dueDate?: string;
};

function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", secret).update("glory-voice-library-approval-v1").digest();
}
function sign(value: string) { return crypto.createHmac("sha256", key()).update(value).digest("base64url"); }

export function createVoiceLibraryApproval(
  userId: string,
  sessionToken: string,
  data: Omit<LibraryApprovalPayload, "uid" | "sessionHash" | "exp" | "nonce">,
  ttlSeconds = 180
) {
  const payload: LibraryApprovalPayload = {
    uid: userId,
    sessionHash: crypto.createHash("sha256").update(sessionToken).digest("base64url"),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: crypto.randomBytes(24).toString("base64url"),
    ...data,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
}

export function verifyVoiceLibraryApproval(token: string, userId: string, sessionToken: string): LibraryApprovalPayload | null {
  try {
    const [encoded, supplied, extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected = Buffer.from(sign(encoded));
    const actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as LibraryApprovalPayload;
    const sessionHash = crypto.createHash("sha256").update(sessionToken).digest("base64url");
    if (payload.uid !== userId || payload.sessionHash !== sessionHash || typeof payload.exp !== "number" ||
      payload.exp * 1000 < Date.now() || typeof payload.nonce !== "string" ||
      (payload.action !== "LOAN" && payload.action !== "RETURN") || typeof payload.bookId !== "string" ||
      typeof payload.bookTitle !== "string" || typeof payload.bookAuthor !== "string" || typeof payload.borrowerName !== "string" ||
      (payload.action === "LOAN" && (typeof payload.borrowerId !== "string" || typeof payload.dueDate !== "string")) ||
      (payload.action === "RETURN" && typeof payload.loanId !== "string")) return null;
    return payload;
  } catch { return null; }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
const prepareSchema = z.object({
  action: z.literal("PREPARE_EXAM_PAYMENT"),
  exam: z.enum(["WAEC", "NECO", "BECE", "PRIMARY", "NAPPS"]),
  year: z.string().regex(/^\d{4}$/),
  candidateName: z.string().trim().min(2).max(160),
  className: z.string().trim().min(1).max(80).optional(),
  examNumber: z.string().trim().min(1).max(80).optional(),
  installment: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  amount: z.number().finite().positive().max(1000000),
});
const commitSchema = z.object({ action: z.literal("COMMIT_EXAM_PAYMENT"), approvalToken: z.string().min(40).max(8000) });
type Input = z.infer<typeof prepareSchema>;
type Signed = { uid: string; sessionHash: string; exp: number; nonce: string; data: { registrationId: string; exam: Input["exam"]; year: string; candidateName: string; className: string | null; examNumber: string | null; installment: 1 | 2 | 3; previousAmount: number; nextAmount: number; amountDue: number; delta: number } };
const secret = () => {
  if (!process.env.AUTH_SECRET) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", process.env.AUTH_SECRET).update("glory-voice-exam-payment-v1").digest();
};
const sign = (value: string) => crypto.createHmac("sha256", secret()).update(value).digest("base64url");
const issue = (uid: string, session: string, data: Signed["data"]) => {
  const payload: Signed = { uid, sessionHash: crypto.createHash("sha256").update(session).digest("base64url"), exp: Math.floor(Date.now()/1000)+180, nonce: crypto.randomBytes(24).toString("base64url"), data };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
};
const verify = (token: string, uid: string, session: string): Signed | null => {
  try {
    const [encoded, supplied, extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected = Buffer.from(sign(encoded)), actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Signed;
    const hash = crypto.createHash("sha256").update(session).digest("base64url");
    if (payload.uid !== uid || payload.sessionHash !== hash || payload.exp * 1000 < Date.now() || !payload.nonce || !payload.data) return null;
    return payload;
  } catch { return null; }
};
const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });
const norm = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleUpperCase();

async function prepare(input: Input, uid: string, session: string) {
  const candidates = await db.examRegistration.findMany({
    where: {
      exam: input.exam, examYear: input.year,
      ...(input.examNumber ? { examNumber: { equals: input.examNumber, mode: "insensitive" as const } } : { candidateName: { equals: norm(input.candidateName) } }),
      ...(input.className ? { className: { equals: input.className, mode: "insensitive" as const } } : {}),
    },
    select: { id: true, candidateName: true, className: true, examNumber: true, amountDue: true, paid1: true, paid2: true, paid3: true },
    take: 10,
  });
  if (!candidates.length) return bad("I could not find that candidate in the " + input.exam + " " + input.year + " register. No payment was prepared.");
  if (candidates.length > 1) return NextResponse.json({ success: false, ambiguous: true, matches: candidates.map(c => ({ candidateName: c.candidateName, className: c.className, examNumber: c.examNumber })), error: "More than one candidate matches. Please specify the class or examination number." }, { status: 409 });
  const candidate = candidates[0];
  const amountDue = candidate.amountDue.toNumber();
  const previous = (input.installment === 1 ? candidate.paid1 : input.installment === 2 ? candidate.paid2 : candidate.paid3).toNumber();
  const paidTotal = candidate.paid1.toNumber() + candidate.paid2.toNumber() + candidate.paid3.toNumber();
  const nextAmount = Math.round((previous + input.amount) * 100) / 100;
  const newTotal = Math.round((paidTotal + input.amount) * 100) / 100;
  if (newTotal > amountDue + 0.001) return bad("This payment would exceed the candidate's outstanding balance of ₦" + Math.max(amountDue - paidTotal, 0).toLocaleString("en-NG") + ".");
  const data: Signed["data"] = { registrationId: candidate.id, exam: input.exam, year: input.year, candidateName: candidate.candidateName, className: candidate.className, examNumber: candidate.examNumber, installment: input.installment, previousAmount: previous, nextAmount, amountDue, delta: input.amount };
  return NextResponse.json({
    prepared: true, approvalToken: issue(uid, session, data), expiresInSeconds: 180,
    readback: { action: "record an external examination payment", candidate: candidate.candidateName, class: candidate.className || "Not recorded", exam: input.exam, year: input.year, examNumber: candidate.examNumber, installment: input.installment, paymentAmount: input.amount, previousInstallmentAmount: previous, newInstallmentAmount: nextAmount, totalPreviouslyPaid: paidTotal, newTotalPaid: newTotal, amountDue, remainingBalance: Math.max(amountDue - newTotal, 0) },
    confirmationInstruction: "Read the candidate, examination, year, installment, payment amount and resulting balance aloud. Ask for a clear yes in the next turn. Do not commit in the same turn.",
  });
}

async function commit(token: string, uid: string, role: string, session: string) {
  if (!["ADMIN", "ACCOUNTANT"].includes(role)) return bad("Only the Admin or Accountant can record external examination payments.", 403);
  const approval = verify(token, uid, session);
  if (!approval) return bad("This payment approval is invalid, expired or belongs to another voice session. Nothing was recorded.", 403);
  const marker = "[voice-exam-payment:" + approval.nonce + "]";
  try {
    const saved = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
      const used = await tx.auditLog.findFirst({ where: { action: "VOICE_EXAM_PAYMENT_APPROVAL_USED", meta: { path: ["marker"], equals: marker } }, select: { id: true } });
      if (used) throw new Error("This payment approval has already been used.");
      const row = await tx.examRegistration.findUnique({ where: { id: approval.data.registrationId } });
      if (!row || row.exam !== approval.data.exam || row.examYear !== approval.data.year || norm(row.candidateName) !== norm(approval.data.candidateName)) throw new Error("The candidate register changed. No payment was recorded.");
      const current = (approval.data.installment === 1 ? row.paid1 : approval.data.installment === 2 ? row.paid2 : row.paid3).toNumber();
      if (Math.abs(current - approval.data.previousAmount) > 0.001) throw new Error("That instalment has changed since preparation. Please check the register and prepare again.");
      const total = row.paid1.toNumber() + row.paid2.toNumber() + row.paid3.toNumber();
      if (total + approval.data.delta > row.amountDue.toNumber() + 0.001) throw new Error("The outstanding balance has changed. No payment was recorded.");
      const now = new Date();
      const nextValue = new Prisma.Decimal(approval.data.nextAmount);
      const updated = approval.data.installment === 1
        ? await tx.examRegistration.update({ where: { id: row.id }, data: { paid1: nextValue, paid1At: now } })
        : approval.data.installment === 2
          ? await tx.examRegistration.update({ where: { id: row.id }, data: { paid2: nextValue, paid2At: now } })
          : await tx.examRegistration.update({ where: { id: row.id }, data: { paid3: nextValue, paid3At: now } });
      await tx.auditLog.create({ data: { actorId: uid, action: "VOICE_EXAM_PAYMENT_APPROVAL_USED", entity: "ExamRegistration", entityId: row.id, meta: { marker, exam: row.exam, year: row.examYear, installment: approval.data.installment, amount: approval.data.delta } } });
      return { updated, candidateName: row.candidateName, exam: row.exam, year: row.examYear, amount: approval.data.delta, totalPaid: updated.paid1.toNumber() + updated.paid2.toNumber() + updated.paid3.toNumber(), balance: Math.max(updated.amountDue.toNumber() - updated.paid1.toNumber() - updated.paid2.toNumber() - updated.paid3.toNumber(), 0) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    try {
      const recipients = await db.user.findMany({ where: { role: { in: ["ADMIN", "ACCOUNTANT"] }, isActive: true }, select: { id: true } });
      const message = saved.candidateName + " recorded an examination payment of ₦" + saved.amount.toLocaleString("en-NG") + " for " + saved.exam + " " + saved.year + ". Total paid: ₦" + saved.totalPaid.toLocaleString("en-NG") + ".";
      if (recipients.length) await db.notification.createMany({ data: recipients.map(user => ({ userId: user.id, type: "GENERAL", title: "[EXAM_PAYMENT] Examination payment received — " + saved.candidateName, message, link: "/dashboard/exam-payments" })) });
    } catch (error) { console.error("[voice-exam-payment] notification failed after payment was saved", error); }
    revalidatePath("/dashboard/exam-payments", "layout");
    return NextResponse.json({ success: true, message: "Recorded ₦" + saved.amount.toLocaleString("en-NG") + " for " + saved.candidateName + ", " + saved.exam + " " + saved.year + ". Total paid is ₦" + saved.totalPaid.toLocaleString("en-NG") + " and the remaining balance is ₦" + saved.balance.toLocaleString("en-NG") + "." });
  } catch (error) {
    console.error("[voice-exam-payment] failed", error);
    return bad(error instanceof Error ? error.message : "The payment could not be recorded. Check the register before retrying.", 409);
  }
}

export async function POST(req: Request) {
  const sessionToken = req.headers.get("x-voice-session") || "";
  const raw = await req.json().catch(() => null);
  const commitInput = commitSchema.safeParse(raw);
  if (commitInput.success) {
    const gate = await authorizeVoiceRequest(req, ["ADMIN", "ACCOUNTANT"]);
    if ("error" in gate) return gate.error;
    return commit(commitInput.data.approvalToken, gate.caller.userId, gate.caller.role, sessionToken);
  }
  const input = prepareSchema.safeParse(raw);
  if (!input.success) return bad("Invalid examination payment details. Nothing was prepared.");
  const gate = await authorizeVoiceRequest(req, ["ADMIN", "ACCOUNTANT"]);
  if ("error" in gate) return gate.error;
  return prepare(input.data, gate.caller.userId, sessionToken);
}

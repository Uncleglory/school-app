import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { createVoiceScholarshipApproval, verifyVoiceScholarshipApproval } from "@/lib/voice-scholarship-approval";
import { naira } from "@/lib/voice-agent-token";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
const prepareSchema = z.object({
  action: z.literal("PREPARE_SCHOLARSHIP"),
  studentName: z.string().trim().min(2).max(100),
  className: z.string().trim().min(1).max(80).optional(),
  invoiceNumber: z.string().trim().min(3).max(60),
  reason: z.string().trim().min(3).max(300),
});
const commitSchema = z.object({ action: z.literal("COMMIT_SCHOLARSHIP"), approvalToken: z.string().min(30).max(12000) });
const norm = (value: string) => value.trim().toLocaleLowerCase().replace(/\\s+/g, " ");

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, ["ADMIN"]);
  if ("error" in gate) return gate.error;
  const sessionToken = req.headers.get("x-voice-session") ?? "";
  const raw = await req.json().catch(() => null);
  const commit = commitSchema.safeParse(raw);
  if (commit.success) {
    const approval = verifyVoiceScholarshipApproval(commit.data.approvalToken, gate.caller.userId, sessionToken);
    if (!approval) return NextResponse.json({ error: "The scholarship approval is invalid, expired or belongs to another session. Nothing was changed." }, { status: 403 });
    try {
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.invoiceId}))`;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
        const marker = "[voice-scholarship:" + approval.nonce + "]";
        const used = await tx.auditLog.findFirst({ where: { action: "VOICE_SCHOLARSHIP_GRANTED", meta: { path: ["marker"], equals: marker } }, select: { id: true } });
        if (used) throw new Error("This scholarship approval has already been used.");
        const invoice = await tx.invoice.findUnique({
          where: { id: approval.invoiceId },
          include: { student: { select: { firstName: true, lastName: true, otherName: true, class: { select: { name: true } } } } },
        });
        if (!invoice || invoice.number !== approval.invoiceNumber) throw new Error("The invoice changed or no longer exists.");
        if (invoice.status === "WAIVED") throw new Error("This invoice is already covered by a scholarship.");
        if (invoice.status !== "UNPAID" && invoice.status !== "OVERDUE") throw new Error("Only a fully unpaid invoice can receive a full scholarship waiver. No change was made.");
        if (Number(invoice.amountPaid) !== 0) throw new Error("This invoice already has a payment. Partial or paid invoices cannot be waived by this action.");
        const updated = await tx.invoice.update({ where: { id: invoice.id }, data: { status: "WAIVED" } });
        await tx.auditLog.create({ data: {
          actorId: gate.caller.userId,
          action: "VOICE_SCHOLARSHIP_GRANTED",
          entity: "Invoice",
          entityId: invoice.id,
          meta: { marker, invoiceNumber: invoice.number, studentId: invoice.studentId, reason: approval.reason, waivedAmount: invoice.amount.toString() },
        }});
        return { invoice: updated, student: [invoice.student.firstName, invoice.student.otherName, invoice.student.lastName].filter(Boolean).join(" "), className: invoice.student.class?.name ?? "No class" };
      }, { isolationLevel: "Serializable" });
      try {
        const admins = await db.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } });
        if (admins.length) await db.notification.createMany({ data: admins.map((admin) => ({
          userId: admin.id, type: "GENERAL" as const, title: "Scholarship granted — " + approval.invoiceNumber,
          message: approval.studentName + ": full scholarship waiver for " + naira(Number(approval.amount)) + ". Reason: " + approval.reason,
          link: "/dashboard/fees",
        })) });
      } catch (error) { console.error("[voice-scholarship] notification failed", error); }
      revalidatePath("/dashboard/fees");
      revalidatePath("/dashboard");
      return NextResponse.json({ success: true, message: "Full scholarship waiver recorded for " + result.student + ", " + result.className + ". Invoice " + approval.invoiceNumber + " for " + naira(Number(approval.amount)) + " is now waived." });
    } catch (error) {
      return NextResponse.json({ error: (error instanceof Error ? error.message : "Scholarship was not recorded.") + " Please check the Fees page before retrying." }, { status: 409 });
    }
  }

  const parsed = prepareSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Provide the student's full name, exact invoice number and scholarship reason." }, { status: 400 });
  const input = parsed.data;
  const candidates = await db.student.findMany({
    where: { status: "ACTIVE", ...(input.className ? { class: { name: { equals: input.className, mode: "insensitive" } } } : {}),
      AND: input.studentName.trim().split(/\\s+/).map((token) => ({ OR: [
        { firstName: { contains: token, mode: "insensitive" } }, { lastName: { contains: token, mode: "insensitive" } },
        { otherName: { contains: token, mode: "insensitive" } },
      ] })) },
    select: { id: true, firstName: true, lastName: true, otherName: true, admissionNo: true, class: { select: { name: true } } },
    take: 8,
  });
  if (candidates.length !== 1) return NextResponse.json({
    error: candidates.length ? "More than one student matches. Specify the class or admission number; no scholarship was prepared." : "No active student matches that name.",
    matches: candidates.map((student) => ({ name: [student.firstName, student.otherName, student.lastName].filter(Boolean).join(" "), admissionNo: student.admissionNo, class: student.class?.name ?? "No class" })),
  }, { status: 409 });
  const student = candidates[0];
  const invoice = await db.invoice.findFirst({ where: { studentId: student.id, number: input.invoiceNumber }, select: { id: true, number: true, description: true, amount: true, amountPaid: true, status: true, term: { select: { name: true, academicYear: { select: { name: true } } } } } });
  if (!invoice) return NextResponse.json({ error: "That exact invoice number does not belong to the matched student." }, { status: 404 });
  if ((invoice.status !== "UNPAID" && invoice.status !== "OVERDUE") || Number(invoice.amountPaid) !== 0) return NextResponse.json({ error: "Only a fully unpaid invoice can receive a full scholarship waiver. Existing payments will never be erased." }, { status: 409 });
  const studentName = [student.firstName, student.otherName, student.lastName].filter(Boolean).join(" ");
  const approvalToken = createVoiceScholarshipApproval(gate.caller.userId, sessionToken, {
    invoiceId: invoice.id, invoiceNumber: invoice.number, studentName, amount: invoice.amount.toString(), reason: input.reason,
  });
  return NextResponse.json({
    prepared: true, approvalToken, expiresInSeconds: 180,
    readback: { action: "grant full scholarship waiver", student: studentName, admissionNo: student.admissionNo, class: student.class?.name ?? "No class", invoice: invoice.number, description: invoice.description ?? invoice.number, term: invoice.term?.name ?? "Unspecified term", academicYear: invoice.term?.academicYear.name ?? "Unspecified year", amountWaived: naira(Number(invoice.amount)), amountAlreadyPaid: naira(0), reason: input.reason },
    confirmationInstruction: "Read every detail aloud. Ask for a separate clear spoken yes. Only then commit this exact scholarship waiver.",
  });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { naira } from "@/lib/voice-agent-token";
import { createVoiceFeeAdminApproval, verifyVoiceFeeAdminApproval } from "@/lib/voice-fee-admin-approval";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

const prepareUpdate = z.object({
  action: z.literal("PREPARE_UPDATE_INVOICE"),
  invoiceNumber: z.string().trim().min(3).max(60),
  studentName: z.string().trim().min(2).max(100),
  className: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().min(2).max(180),
  amount: z.number().finite().min(0).max(100000000),
  issuedAt: z.string().datetime(),
  dueDate: z.string().datetime(),
  reason: z.string().trim().min(3).max(300),
});
const prepareRevoke = z.object({
  action: z.literal("PREPARE_REVOKE_SCHOLARSHIP"),
  invoiceNumber: z.string().trim().min(3).max(60),
  studentName: z.string().trim().min(2).max(100),
  className: z.string().trim().min(1).max(80).optional(),
  reason: z.string().trim().min(3).max(300),
});
const commit = z.object({
  action: z.enum(["COMMIT_UPDATE_INVOICE", "COMMIT_REVOKE_SCHOLARSHIP"]),
  approvalToken: z.string().min(30).max(12000),
});

function money(value: Prisma.Decimal | number | string) {
  return naira(Number(value));
}

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, ["ADMIN"]);
  if ("error" in gate) return gate.error;
  const sessionToken = req.headers.get("x-voice-session") ?? "";
  const raw = await req.json().catch(() => null);

  const committed = commit.safeParse(raw);
  if (committed.success) {
    const approval = verifyVoiceFeeAdminApproval(committed.data.approvalToken, gate.caller.userId, sessionToken);
    if (!approval) return NextResponse.json({ error: "The approval is invalid, expired or belongs to another session. Nothing was changed." }, { status: 403 });
    const expectedOperation = committed.data.action === "COMMIT_UPDATE_INVOICE" ? "UPDATE_INVOICE" : "REVOKE_SCHOLARSHIP";
    if (approval.operation !== expectedOperation) return NextResponse.json({ error: "This approval does not match the requested fee action." }, { status: 403 });
    try {
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.invoiceId}))`;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
        const marker = "[voice-fee-admin:" + approval.nonce + "]";
        const used = await tx.auditLog.findFirst({ where: { action: "VOICE_FEE_ADMIN_ACTION", meta: { path: ["marker"], equals: marker } }, select: { id: true } });
        if (used) throw new Error("This approval has already been used.");
        const invoice = await tx.invoice.findUnique({ where: { id: approval.invoiceId }, include: { student: { select: { firstName: true, otherName: true, lastName: true, admissionNo: true, class: { select: { name: true } } } } } });
        if (!invoice || invoice.number !== approval.invoiceNumber || invoice.student.admissionNo !== approval.admissionNo) throw new Error("The invoice or student identity has changed.");
        const currentName = [invoice.student.firstName, invoice.student.otherName, invoice.student.lastName].filter(Boolean).join(" ");
        if (currentName !== approval.studentName) throw new Error("The student identity no longer matches the prepared approval.");
        if (invoice.description !== approval.before.description || invoice.amount.toString() !== approval.before.amount ||
          invoice.amountPaid.toString() !== approval.before.amountPaid || invoice.issuedAt.toISOString() !== approval.before.issuedAt ||
          invoice.dueDate.toISOString() !== approval.before.dueDate || invoice.status !== approval.before.status) {
          throw new Error("This invoice was changed after preparation. Please check Fees and prepare the action again.");
        }
        if (approval.operation === "UPDATE_INVOICE") {
          if (!approval.after) throw new Error("The prepared invoice update is incomplete.");
          const nextAmount = new Prisma.Decimal(approval.after.amount);
          if (nextAmount.lessThan(invoice.amountPaid)) throw new Error("The new fee cannot be lower than payments already received.");
          if (invoice.status === "WAIVED") throw new Error("Edit a scholarship invoice only after reviewing its scholarship status; this action will not change a waiver.");
          const nextStatus = nextAmount.equals(invoice.amountPaid) ? "PAID" : invoice.amountPaid.greaterThan(0) ? "PARTIALLY_PAID" : "UNPAID";
          await tx.invoice.update({ where: { id: invoice.id }, data: {
            description: approval.after.description,
            amount: nextAmount,
            issuedAt: new Date(approval.after.issuedAt),
            dueDate: new Date(approval.after.dueDate),
            status: nextStatus,
          }});
          await tx.auditLog.create({ data: {
            actorId: gate.caller.userId, action: "UPDATE", entity: "Invoice", entityId: invoice.id,
            meta: { marker, source: "VOICE_FEE_ADMIN", reason: approval.reason, invoiceNumber: invoice.number,
              before: approval.before, after: approval.after },
          }});
          return { message: "Invoice " + invoice.number + " was updated for " + currentName + ". New fee: " + money(approval.after.amount) + ". Due date: " + approval.after.dueDate.slice(0, 10) + "." };
        }
        if (invoice.status !== "WAIVED") throw new Error("This invoice is no longer marked as scholarship.");
        if (!invoice.amountPaid.equals(0)) throw new Error("A scholarship with payment history cannot be revoked by voice. Nothing was changed.");
        await tx.invoice.update({ where: { id: invoice.id }, data: { status: "UNPAID" } });
        await tx.auditLog.create({ data: {
          actorId: gate.caller.userId, action: "UPDATE", entity: "Invoice", entityId: invoice.id,
          meta: { marker, source: "VOICE_FEE_ADMIN", reason: approval.reason, invoiceNumber: invoice.number,
            before: approval.before, after: { status: "UNPAID" } },
        }});
        return { message: "Scholarship waiver removed from invoice " + invoice.number + " for " + currentName + ". The original unpaid fee is restored; no payment record was changed." };
      }, { isolationLevel: "Serializable" });
      revalidatePath("/dashboard/fees");
      revalidatePath("/dashboard/fees/terms");
      revalidatePath("/dashboard");
      return NextResponse.json({ success: true, message: result.message });
    } catch (error) {
      return NextResponse.json({ error: (error instanceof Error ? error.message : "The fee action was not completed.") + " Please check the Fees page before retrying." }, { status: 409 });
    }
  }

  const update = prepareUpdate.safeParse(raw);
  const revoke = prepareRevoke.safeParse(raw);
  if (!update.success && !revoke.success) return NextResponse.json({ error: "Provide the exact invoice number, student's full name and the details required for the requested fee action." }, { status: 400 });
  const input = update.success ? update.data : revoke.success ? revoke.data : null;
  if (!input) return NextResponse.json({ error: "The fee action details are incomplete." }, { status: 400 });
  const invoice = await db.invoice.findUnique({
    where: { number: input.invoiceNumber },
    include: { student: { select: { firstName: true, otherName: true, lastName: true, admissionNo: true, class: { select: { name: true } } } } },
  });
  if (!invoice) return NextResponse.json({ error: "That exact invoice number was not found." }, { status: 404 });
  const studentName = [invoice.student.firstName, invoice.student.otherName, invoice.student.lastName].filter(Boolean).join(" ");
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  if (normalize(studentName) !== normalize(input.studentName) || (input.className && normalize(invoice.student.class?.name ?? "") !== normalize(input.className))) {
    return NextResponse.json({ error: "The full student name or class does not match that invoice. No action was prepared.", matches: [{ student: studentName, admissionNo: invoice.student.admissionNo, className: invoice.student.class?.name ?? "No class" }] }, { status: 409 });
  }
  if (update.success) {
    if (invoice.status === "WAIVED") return NextResponse.json({ error: "This invoice is a scholarship waiver. Use the scholarship review action instead of editing its fee amount." }, { status: 409 });
    if (new Prisma.Decimal(update.data.amount).lessThan(invoice.amountPaid)) return NextResponse.json({ error: "The new fee cannot be lower than payments already received." }, { status: 409 });
  } else {
    if (invoice.status !== "WAIVED") return NextResponse.json({ error: "This invoice is not currently marked as scholarship." }, { status: 409 });
    if (!invoice.amountPaid.equals(0)) return NextResponse.json({ error: "A scholarship with payment history cannot be revoked by voice." }, { status: 409 });
  }
  const before = { description: invoice.description, amount: invoice.amount.toString(), amountPaid: invoice.amountPaid.toString(), issuedAt: invoice.issuedAt.toISOString(), dueDate: invoice.dueDate.toISOString(), status: invoice.status };
  const operation = update.success ? "UPDATE_INVOICE" : "REVOKE_SCHOLARSHIP";
  const after = update.success ? { description: update.data.description, amount: String(update.data.amount), issuedAt: update.data.issuedAt, dueDate: update.data.dueDate } : undefined;
  const approvalToken = createVoiceFeeAdminApproval(gate.caller.userId, sessionToken, {
    operation, invoiceId: invoice.id, invoiceNumber: invoice.number, studentName, admissionNo: invoice.student.admissionNo,
    className: invoice.student.class?.name ?? "No class", reason: input.reason, before, ...(after ? { after } : {}),
  });
  return NextResponse.json({
    prepared: true, approvalToken, expiresInSeconds: 180,
    readback: update.success ? {
      action: "update school-fee invoice", student: studentName, admissionNo: invoice.student.admissionNo,
      class: invoice.student.class?.name ?? "No class", invoice: invoice.number,
      currentDescription: invoice.description ?? invoice.number, currentAmount: money(invoice.amount),
      currentAmountPaid: money(invoice.amountPaid), newDescription: update.data.description,
      newAmount: money(update.data.amount), issuedAt: update.data.issuedAt, dueDate: update.data.dueDate, reason: update.data.reason,
    } : {
      action: "revoke scholarship waiver and restore unpaid invoice", student: studentName,
      admissionNo: invoice.student.admissionNo, class: invoice.student.class?.name ?? "No class",
      invoice: invoice.number, amountRestored: money(invoice.amount), term: "Existing invoice term",
      reason: revoke.data.reason,
    },
    confirmationInstruction: "Read every detail aloud, ask for a separate clear spoken yes, and only then commit this exact action.",
  });
}

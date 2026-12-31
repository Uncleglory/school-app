import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { Decimal } from "@prisma/client/runtime/library";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_FEE_ROLES } from "@/lib/voice-agent";
import { naira } from "@/lib/voice-agent-token";
import { verifyVoicePaymentApproval } from "@/lib/voice-payment-approval";

export const dynamic = "force-dynamic";
const bodySchema = z.object({ approvalToken: z.string().min(20).max(12000) });

type Recorded = {
  receiptNo: string;
  student: string;
  className: string;
  amount: number;
  balance: number;
  status: string;
  invoiceId: string;
};

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_FEE_ROLES);
  if ("error" in gate) return gate.error;
  const sessionToken = req.headers.get("x-voice-session") ?? "";
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A valid spoken approval is required. Nothing was recorded." }, { status: 400 });
  const approval = verifyVoicePaymentApproval(parsed.data.approvalToken, gate.caller.userId, sessionToken);
  if (!approval) return NextResponse.json({ error: "This approval is invalid, expired, or belongs to another voice session. Nothing was recorded. Please read the details back and ask again." }, { status: 403 });

  let recorded: Recorded[];
  try {
    recorded = await db.$transaction(async (tx) => {
      // Serialize approvals for the same invoice and make this approval nonce single-use.
      for (const invoiceId of [...approval.payments.map((p) => p.invoiceId)].sort()) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${invoiceId}))`;
      }
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
      const marker = `[voice-approval:${approval.nonce}]`;
      const alreadyUsed = await tx.payment.findFirst({ where: { note: { contains: marker } }, select: { id: true } });
      if (alreadyUsed) throw new Error("This spoken approval has already been used. No additional payment was recorded.");

      const validated = [];
      for (const item of approval.payments) {
        const invoice = await tx.invoice.findUnique({
          where: { id: item.invoiceId },
          include: { student: { select: { firstName: true, lastName: true, otherName: true, class: { select: { name: true } } } } },
        });
        if (!invoice) throw new Error("An invoice in this batch no longer exists. No payment was recorded.");
        if (invoice.status === "WAIVED") throw new Error("A scholarship invoice cannot receive payment. No payment was recorded.");
        const total = new Decimal(invoice.amount);
        const paid = new Decimal(invoice.amountPaid);
        const balance = total.minus(paid);
        const amount = new Decimal(item.amount);
        if (balance.lessThanOrEqualTo(0) || amount.greaterThan(balance)) throw new Error("An invoice balance changed or an amount is no longer valid. No payment was recorded.");
        if (invoice.termId) {
          const term = await tx.term.findUnique({ where: { id: invoice.termId } });
          const earlier = term ? await tx.invoice.findFirst({
            where: { studentId: invoice.studentId, status: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] }, term: { startDate: { lt: term.startDate } } },
            select: { id: true },
          }) : null;
          if (earlier) throw new Error("An earlier term is still owing for one student. No payment was recorded.");
        }
        validated.push({ item, invoice, total, paid, amount, balance });
      }

      const results: Recorded[] = [];
      for (const row of validated) {
        const year = new Date().getFullYear();
        const count = await tx.payment.count();
        const receiptNo = `RCP-${year}-${String(count + 1).padStart(5, "0")}`;
        const newPaid = row.paid.plus(row.amount);
        const status = newPaid.greaterThanOrEqualTo(row.total) ? "PAID" : "PARTIALLY_PAID";
        await tx.payment.create({
          data: {
            invoiceId: row.invoice.id,
            receiptNo,
            amount: row.amount,
            method: row.item.method,
            reference: row.item.reference || null,
            note: `Recorded by Glory AI ${marker}`,
            receivedById: gate.caller.userId,
          },
        });
        await tx.invoice.update({ where: { id: row.invoice.id }, data: { amountPaid: newPaid, status } });
        results.push({
          receiptNo,
          student: [row.invoice.student.firstName, row.invoice.student.otherName, row.invoice.student.lastName].filter(Boolean).join(" "),
          className: row.invoice.student.class?.name ?? "No class",
          amount: row.amount.toNumber(),
          balance: row.total.minus(newPaid).toNumber(),
          status,
          invoiceId: row.invoice.id,
        });
      }
      return results;
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    console.error("[voice] secure batch payment failed:", error);
    const message = error instanceof Error ? error.message : "The payment could not be recorded.";
    return NextResponse.json({ error: message + " Please check the Fees page before trying again." }, { status: 409 });
  }

  try {
    const admins = await db.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } });
    if (admins.length) {
      await db.notification.createMany({
        data: recorded.flatMap((item) => admins.map((admin) => ({
          userId: admin.id,
          type: "PAYMENT_RECEIVED" as const,
          title: `Payment received — ${item.receiptNo}`,
          message: `${item.student} (${item.className}) paid ${naira(item.amount)} through Glory AI.`,
          link: `/dashboard/fees?invoice=${item.invoiceId}`,
        }))),
      });
    }
  } catch (error) {
    console.error("[voice] payment notification failed:", error);
  }
  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard");
  return NextResponse.json({
    success: true,
    count: recorded.length,
    payments: recorded.map((item) => ({
      receiptNo: item.receiptNo,
      student: item.student,
      class: item.className,
      amountText: naira(item.amount),
      balanceText: naira(item.balance),
      status: item.status,
    })),
    message: recorded.length === 1
      ? `Payment recorded. Receipt ${recorded[0].receiptNo}.`
      : `${recorded.length} payments recorded together. All receipts were created successfully.`,
  });
}

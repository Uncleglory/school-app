import { NextResponse } from "next/server";
import { Decimal } from "@prisma/client/runtime/library";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_FEE_ROLES } from "@/lib/voice-agent";
import { naira } from "@/lib/voice-agent-token";
import { createVoicePaymentApproval } from "@/lib/voice-payment-approval";

export const dynamic = "force-dynamic";
const itemSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive().max(10_000_000),
  method: z.enum(["CASH", "BANK_TRANSFER", "CARD", "MOBILE_MONEY", "CHEQUE"]),
  reference: z.string().trim().max(80).optional(),
});
const bodySchema = z.object({ payments: z.array(itemSchema).min(1).max(20) })
  .refine((v) => new Set(v.payments.map((p) => p.invoiceId)).size === v.payments.length, {
    message: "Each invoice may appear only once in a batch.",
  });

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_FEE_ROLES);
  if ("error" in gate) return gate.error;
  const sessionToken = req.headers.get("x-voice-session") ?? "";
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Provide between one and twenty distinct invoice payments." }, { status: 400 });

  const readback = [];
  for (const item of parsed.data.payments) {
    const invoice = await db.invoice.findUnique({
      where: { id: item.invoiceId },
      include: { student: { select: { firstName: true, lastName: true, otherName: true, class: { select: { name: true } } } } },
    });
    if (!invoice) return NextResponse.json({ error: "An invoice in this batch was not found. Nothing was prepared." }, { status: 404 });
    if (invoice.status === "WAIVED") return NextResponse.json({ error: "A scholarship invoice cannot receive payment. Nothing was prepared." }, { status: 400 });
    const balance = new Decimal(invoice.amount).minus(new Decimal(invoice.amountPaid));
    if (balance.lessThanOrEqualTo(0)) return NextResponse.json({ error: "An invoice in this batch is already paid. Nothing was prepared." }, { status: 400 });
    const amount = new Decimal(item.amount);
    if (amount.greaterThan(balance)) return NextResponse.json({ error: "A payment amount exceeds its invoice balance. Nothing was prepared." }, { status: 400 });
    if (invoice.termId) {
      const term = await db.term.findUnique({ where: { id: invoice.termId } });
      const earlier = term ? await db.invoice.findFirst({
        where: { studentId: invoice.studentId, status: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] }, term: { startDate: { lt: term.startDate } } },
        select: { id: true },
      }) : null;
      if (earlier) return NextResponse.json({ error: "An earlier term is still owing for one student. Nothing was prepared." }, { status: 400 });
    }
    readback.push({
      student: [invoice.student.firstName, invoice.student.otherName, invoice.student.lastName].filter(Boolean).join(" "),
      class: invoice.student.class?.name ?? "No class",
      invoice: invoice.number,
      amount: amount.toNumber(),
      amountText: naira(amount.toNumber()),
      method: item.method,
    });
  }
  const approvalToken = createVoicePaymentApproval(gate.caller.userId, sessionToken, parsed.data.payments);
  return NextResponse.json({
    prepared: true,
    approvalToken,
    expiresInSeconds: 180,
    count: readback.length,
    payments: readback,
    instruction: "Read every payment back, ask for one clear spoken yes for the complete batch, and only then call record_payment with this approvalToken. If anything changes or the person says no, do not call it.",
  });
}

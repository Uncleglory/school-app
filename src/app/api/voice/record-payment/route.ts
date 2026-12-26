import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { Decimal } from "@prisma/client/runtime/library";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_FEE_ROLES } from "@/lib/voice-agent";
import { naira } from "@/lib/voice-agent-token";

export const dynamic = "force-dynamic";

const VOICE_NOTE = "Recorded by voice assistant";

// "confirmed" must be true: the agent sets it only after the person has heard
// the details read back and said yes.
const bodySchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive().max(10_000_000),
  method: z.enum(["CASH", "BANK_TRANSFER", "CARD", "MOBILE_MONEY", "CHEQUE"]),
  confirmed: z.literal(true),
  reference: z.string().trim().max(80).optional(),
});

type Outcome =
  | { ok: false; status: number; error: string }
  | {
      ok: true;
      receiptNo: string;
      studentName: string;
      className: string;
      amount: number;
      newPaid: number;
      balance: number;
      newStatus: string;
      invoiceId: string;
    };

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_FEE_ROLES);
  if ("error" in gate) return gate.error;
  const { caller } = gate;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Missing details. Need the invoice, a positive amount, the payment method, and the person's spoken confirmation.",
      },
      { status: 400 }
    );
  }
  const { invoiceId, amount, method, reference } = parsed.data;

  let outcome: Outcome;
  try {
    outcome = await db.$transaction(async (tx): Promise<Outcome> => {
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
        include: {
          student: {
            select: {
              firstName: true,
              lastName: true,
              class: { select: { name: true } },
            },
          },
        },
      });

      if (!invoice) {
        return { ok: false, status: 404, error: "That invoice was not found." };
      }
      if (invoice.status === "WAIVED") {
        return {
          ok: false,
          status: 400,
          error: "This fee is a scholarship, so no payment can be recorded on it.",
        };
      }

      const total = new Decimal(invoice.amount);
      const alreadyPaid = new Decimal(invoice.amountPaid);
      const balance = total.minus(alreadyPaid);

      if (balance.lessThanOrEqualTo(0)) {
        return {
          ok: false,
          status: 400,
          error: "This invoice is already fully paid.",
        };
      }

      // Oldest debt first: refuse a later term while an earlier one is still owing
      if (invoice.termId) {
        const term = await tx.term.findUnique({ where: { id: invoice.termId } });
        const earlier = term
          ? await tx.invoice.findFirst({
              where: {
                studentId: invoice.studentId,
                status: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] },
                term: { startDate: { lt: term.startDate } },
              },
              select: { id: true },
            })
          : null;
        if (earlier) {
          return {
            ok: false,
            status: 400,
            error: "An earlier term is still owing. Record this on the Term payments page so it clears that first. Nothing was recorded.",
          };
        }
      }

      const pay = new Decimal(amount);
      if (pay.greaterThan(balance)) {
        return {
          ok: false,
          status: 400,
          error: `That is more than the balance of ${naira(balance.toNumber())}. Nothing was recorded.`,
        };
      }

      // Stops a retried call from recording the same payment twice.
      const duplicate = await tx.payment.findFirst({
        where: {
          invoiceId,
          amount: pay,
          note: VOICE_NOTE,
          paidAt: { gte: new Date(Date.now() - 2 * 60 * 1000) },
        },
        select: { receiptNo: true },
      });
      if (duplicate) {
        return {
          ok: false,
          status: 409,
          error: `This exact payment was just recorded (receipt ${duplicate.receiptNo}). Nothing new was added.`,
        };
      }

      // Same receipt numbering as the Fees page.
      const year = new Date().getFullYear();
      const count = await tx.payment.count();
      const receiptNo = `RCP-${year}-${String(count + 1).padStart(5, "0")}`;

      await tx.payment.create({
        data: {
          invoiceId,
          receiptNo,
          amount: pay,
          method,
          reference: reference || null,
          note: VOICE_NOTE,
          receivedById: caller.userId,
        },
      });

      const newPaid = alreadyPaid.plus(pay);
      const newStatus = newPaid.greaterThanOrEqualTo(total)
        ? "PAID"
        : "PARTIALLY_PAID";

      await tx.invoice.update({
        where: { id: invoiceId },
        data: { amountPaid: newPaid, status: newStatus },
      });

      return {
        ok: true,
        receiptNo,
        studentName: `${invoice.student.firstName} ${invoice.student.lastName}`.trim(),
        className: invoice.student.class?.name ?? "No class",
        amount: pay.toNumber(),
        newPaid: newPaid.toNumber(),
        balance: total.minus(newPaid).toNumber(),
        newStatus,
        invoiceId,
      };
    });
  } catch (error) {
    console.error("[voice] record payment failed:", error);
    return NextResponse.json(
      { error: "The payment could not be recorded. Nothing was saved. Please try again." },
      { status: 500 }
    );
  }

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  // In-app note for the admins. A failure here must not undo the payment.
  try {
    const admins = await db.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { id: true },
    });
    if (admins.length > 0) {
      await db.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: "PAYMENT_RECEIVED" as const,
          title: `Payment received — ${outcome.receiptNo}`,
          message: `${outcome.studentName} paid ${naira(outcome.amount)} (voice assistant).`,
          link: `/dashboard/fees?invoice=${outcome.invoiceId}`,
        })),
      });
    }
  } catch (error) {
    console.error("[voice] admin notification failed:", error);
  }

  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard");

  return NextResponse.json({
    success: true,
    receiptNo: outcome.receiptNo,
    student: outcome.studentName,
    class: outcome.className,
    amountText: naira(outcome.amount),
    paidSoFarText: naira(outcome.newPaid),
    balanceText: naira(outcome.balance),
    status: outcome.newStatus,
  });
}

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_FEE_ROLES } from "@/lib/voice-agent";
import { nameTokens, naira } from "@/lib/voice-agent-token";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  student: z.string().trim().min(2).max(80),
  className: z.string().trim().max(40).optional(),
});

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_FEE_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please give the student's full name or admission number." },
      { status: 400 }
    );
  }

  const { student: query, className } = parsed.data;
  const ci = Prisma.QueryMode.insensitive;
  const tokens = nameTokens(query);

  const where: Prisma.StudentWhereInput = {
    status: "ACTIVE",
    ...(className
      ? { class: { name: { contains: className, mode: ci } } }
      : {}),
    OR: [
      { admissionNo: { equals: query.trim(), mode: ci } },
      ...(tokens.length
        ? [
            {
              AND: tokens.map((token) => ({
                OR: [
                  { firstName: { contains: token, mode: ci } },
                  { lastName: { contains: token, mode: ci } },
                  { otherName: { contains: token, mode: ci } },
                ],
              })),
            },
          ]
        : []),
    ],
  };

  const candidates = await db.student.findMany({
    where,
    select: {
      id: true,
      admissionNo: true,
      firstName: true,
      lastName: true,
      otherName: true,
      class: { select: { name: true } },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: 6,
  });

  if (candidates.length === 0) {
    return NextResponse.json({
      found: 0,
      message:
        "No active student matches that. Ask for the admission number or the class.",
    });
  }

  const exactAdmission = candidates.find(
    (c) => c.admissionNo.toLowerCase() === query.trim().toLowerCase()
  );
  const chosen = exactAdmission ?? (candidates.length === 1 ? candidates[0] : null);

  if (!chosen) {
    return NextResponse.json({
      found: candidates.length,
      message:
        "More than one student matches. Read the list and ask which one is meant.",
      matches: candidates.map((c) => ({
        name: [c.firstName, c.otherName, c.lastName].filter(Boolean).join(" "),
        admissionNo: c.admissionNo,
        class: c.class?.name ?? "No class",
      })),
    });
  }

  const activeTerm = await db.term.findFirst({
    where: { isActive: true },
    select: { id: true, name: true },
  });

  const invoiceSelect = {
    id: true,
    number: true,
    description: true,
    amount: true,
    amountPaid: true,
    status: true,
  } satisfies Prisma.InvoiceSelect;

  let scope = activeTerm ? activeTerm.name : "all terms";
  let invoices = await db.invoice.findMany({
    where: {
      studentId: chosen.id,
      ...(activeTerm ? { termId: activeTerm.id } : {}),
    },
    select: invoiceSelect,
    orderBy: { issuedAt: "desc" },
  });

  if (activeTerm && invoices.length === 0) {
    invoices = await db.invoice.findMany({
      where: { studentId: chosen.id },
      select: invoiceSelect,
      orderBy: { issuedAt: "desc" },
    });
    scope = "all terms";
  }

  const rows = invoices.map((inv) => {
    const amount = Number(inv.amount);
    const paid = Number(inv.amountPaid);
    const scholarship = inv.status === "WAIVED";
    const balance = scholarship ? 0 : Math.max(amount - paid, 0);
    return {
      invoiceId: inv.id,
      invoiceNumber: inv.number,
      description: inv.description || inv.number,
      status: inv.status,
      scholarship,
      amount,
      paid,
      balance,
      balanceText: naira(balance),
    };
  });

  const counted = rows.filter((r) => !r.scholarship);
  const totalInvoiced = counted.reduce((sum, r) => sum + r.amount, 0);
  const totalPaid = counted.reduce((sum, r) => sum + r.paid, 0);
  const totalOwing = counted.reduce((sum, r) => sum + r.balance, 0);

  return NextResponse.json({
    found: 1,
    student: {
      name: [chosen.firstName, chosen.otherName, chosen.lastName]
        .filter(Boolean)
        .join(" "),
      admissionNo: chosen.admissionNo,
      class: chosen.class?.name ?? "No class",
    },
    scope,
    invoices: rows,
    totals: {
      invoiced: totalInvoiced,
      paid: totalPaid,
      owing: totalOwing,
      invoicedText: naira(totalInvoiced),
      paidText: naira(totalPaid),
      owingText: naira(totalOwing),
    },
    allScholarship: rows.length > 0 && counted.length === 0,
    message:
      rows.length === 0
        ? "This student has no invoice yet."
        : "Report the totals. If paying, use the invoiceId of the invoice with a balance.",
  });
}

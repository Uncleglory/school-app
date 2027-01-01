import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_FEE_ROLES } from "@/lib/voice-agent";
import { naira } from "@/lib/voice-agent-token";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  className: z.string().trim().min(1).max(80).optional(),
  termName: z.string().trim().min(1).max(80).optional(),
  academicYear: z.string().trim().min(1).max(30).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_FEE_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide an optional class, term, academic year and page number." }, { status: 400 });
  }

  const { className, termName, academicYear, page } = parsed.data;
  const where = {
    status: "WAIVED" as const,
    ...(className ? { student: { class: { name: { contains: className, mode: "insensitive" as const } } } } : {}),
    ...(termName || academicYear ? {
      term: {
        ...(termName ? { name: { contains: termName, mode: "insensitive" as const } } : {}),
        ...(academicYear ? { academicYear: { name: { contains: academicYear, mode: "insensitive" as const } } } : {}),
      },
    } : {}),
  };

  const [totalInvoices, totals, distinctStudents, invoices] = await Promise.all([
    db.invoice.count({ where }),
    db.invoice.aggregate({ where, _sum: { amount: true } }),
    db.invoice.findMany({ where, distinct: ["studentId"], select: { studentId: true } }),
    db.invoice.findMany({
      where,
      orderBy: [{ issuedAt: "desc" }, { number: "asc" }],
      skip: (page - 1) * 20,
      take: 21,
      select: {
        number: true,
        description: true,
        amount: true,
        issuedAt: true,
        student: {
          select: {
            firstName: true,
            otherName: true,
            lastName: true,
            admissionNo: true,
            class: { select: { name: true } },
          },
        },
        term: { select: { name: true, academicYear: { select: { name: true } } } },
      },
    }),
  ]);

  const hasMore = invoices.length > 20;
  const rows = invoices.slice(0, 20).map((invoice) => ({
    student: [invoice.student.firstName, invoice.student.otherName, invoice.student.lastName].filter(Boolean).join(" "),
    admissionNo: invoice.student.admissionNo,
    className: invoice.student.class?.name ?? "No class",
    invoice: invoice.number,
    description: invoice.description || invoice.number,
    amount: invoice.amount.toNumber(),
    amountText: naira(invoice.amount.toNumber()),
    term: invoice.term?.name ?? "Unspecified term",
    academicYear: invoice.term?.academicYear.name ?? "Unspecified year",
    issuedAt: invoice.issuedAt.toISOString(),
  }));

  return NextResponse.json({
    readOnly: true,
    filters: { className: className ?? null, termName: termName ?? null, academicYear: academicYear ?? null },
    summary: {
      scholarshipBeneficiaries: distinctStudents.length,
      waivedInvoices: totalInvoices,
      totalWaivedValue: totals._sum.amount?.toNumber() ?? 0,
      totalWaivedValueText: naira(totals._sum.amount?.toNumber() ?? 0),
    },
    page,
    pageSize: 20,
    hasMore,
    records: rows,
    message: totalInvoices === 0
      ? "No scholarship invoices match those filters."
      : "These are waived school-fee invoices, not cash payments. Continue to the next page while hasMore is true.",
  });
}

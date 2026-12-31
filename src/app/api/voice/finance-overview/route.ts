import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_FEE_ROLES } from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_FEE_ROLES);
  if ("error" in gate) return gate.error;

  const activeTerm = await db.term.findFirst({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true, academicYear: { select: { name: true } } },
  });

  const [cashReceived, invoiceTotals, activeStudents, waivedInvoices, activeTermCash, activeTermInvoices] =
    await Promise.all([
      db.payment.aggregate({ _sum: { amount: true }, _count: { _all: true } }),
      db.invoice.aggregate({
        where: { status: { not: "WAIVED" } },
        _sum: { amount: true, amountPaid: true },
        _count: { _all: true },
      }),
      db.student.findMany({
        where: { status: "ACTIVE" },
        select: { id: true },
      }),
      db.invoice.findMany({
        where: { status: "WAIVED" },
        select: { studentId: true, amount: true },
      }),
      activeTerm
        ? db.payment.aggregate({
            where: { invoice: { termId: activeTerm.id } },
            _sum: { amount: true },
            _count: { _all: true },
          })
        : Promise.resolve(null),
      activeTerm
        ? db.invoice.aggregate({
            where: { termId: activeTerm.id, status: { not: "WAIVED" } },
            _sum: { amount: true, amountPaid: true },
            _count: { _all: true },
          })
        : Promise.resolve(null),
    ]);

  const activeIds = new Set(activeStudents.map((student) => student.id));
  const scholarshipStudents = new Set(
    waivedInvoices.filter((invoice) => activeIds.has(invoice.studentId)).map((invoice) => invoice.studentId)
  );
  const scholarshipValue = waivedInvoices.reduce((sum, invoice) => sum + invoice.amount.toNumber(), 0);
  const invoiced = invoiceTotals._sum.amount?.toNumber() ?? 0;
  const credited = invoiceTotals._sum.amountPaid?.toNumber() ?? 0;
  const owing = Math.max(invoiced - credited, 0);

  return NextResponse.json({
    activeTerm: activeTerm
      ? { name: activeTerm.name, academicYear: activeTerm.academicYear.name }
      : null,
    allTime: {
      paymentTransactions: cashReceived._count._all,
      cashReceived: cashReceived._sum.amount?.toNumber() ?? 0,
      invoices: invoiceTotals._count._all,
      invoiced,
      creditedToInvoices: credited,
      outstanding: owing,
    },
    activeTermFinance: activeTerm
      ? {
          term: activeTerm.name,
          academicYear: activeTerm.academicYear.name,
          paymentTransactions: activeTermCash?._count._all ?? 0,
          cashReceived: activeTermCash?._sum.amount?.toNumber() ?? 0,
          invoices: activeTermInvoices?._count._all ?? 0,
          invoiced: activeTermInvoices?._sum.amount?.toNumber() ?? 0,
          creditedToInvoices: activeTermInvoices?._sum.amountPaid?.toNumber() ?? 0,
          outstanding: Math.max(
            (activeTermInvoices?._sum.amount?.toNumber() ?? 0) -
              (activeTermInvoices?._sum.amountPaid?.toNumber() ?? 0),
            0
          ),
        }
      : null,
    scholarships: {
      activeStudentsWithAtLeastOneWaivedInvoice: scholarshipStudents.size,
      waivedInvoiceCount: waivedInvoices.length,
      waivedInvoiceValue: scholarshipValue,
    },
    activeStudentCount: activeStudents.length,
    readOnly: true,
    message:
      "Cash received is summed from actual Payment records. Invoiced, credited and outstanding figures are summed from non-scholarship invoices. Scholarship value is the face value of all WAIVED invoices; the scholarship student count is distinct active students with at least one WAIVED invoice. These are all-time figures unless a field explicitly says activeTermFinance.",
  });
}

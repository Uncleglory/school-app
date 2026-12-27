import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { TermFeesClient } from "@/components/fees/term-fees-client";

export const dynamic = "force-dynamic";

export default async function FeesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role === "PARENT") redirect("/dashboard/my-children");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const year =
    (await db.academicYear.findFirst({ where: { isActive: true } })) ??
    (await db.academicYear.findFirst({ orderBy: { startDate: "desc" } }));
  const terms = year
    ? await db.term.findMany({ where: { academicYearId: year.id }, orderBy: { startDate: "asc" } })
    : [];
  const invoices = await db.invoice.findMany({
    where: { student: { status: "ACTIVE" } },
    include: { term: true, payments: true, student: { include: { class: true } } },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">School fees <span className="text-sm font-normal text-muted-foreground">{year?.name}</span></h1>
        <div className="flex gap-3 text-sm font-medium underline">
          <Link href="/dashboard/fees/receipts">Receipts</Link>
          <Link href="/dashboard/fees/manage">Other fee tools</Link>
        </div>
      </div>
      <TermFeesClient
        isAdmin={session.user.role === "ADMIN"}
        terms={terms.map((t) => ({
          id: t.id,
          name: t.name,
          start: t.startDate.toISOString(),
          end: t.endDate.toISOString(),
          active: t.isActive,
        }))}
        rows={invoices.map((i) => ({
          invoiceId: i.id,
          studentId: i.studentId,
          name: `${i.student.lastName} ${i.student.firstName}`,
          className: i.student.class?.name ?? "No class",
          admissionNo: i.student.admissionNo,
          termId: i.termId,
          termName: i.term?.name ?? "Earlier fee",
          description: i.description,
          termStart: i.term?.startDate.toISOString() ?? "",
          issuedAt: i.issuedAt.toISOString(),
          dueDate: i.dueDate.toISOString(),
          amount: Number(i.amount),
          paid: Number(i.amountPaid),
          waived: i.status === "WAIVED",
          payments: i.payments.map((p) => ({ amount: Number(p.amount), paidAt: p.paidAt.toISOString() })),
        }))}
      />
    </div>
  );
}

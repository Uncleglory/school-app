import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { TermFeesClient } from "@/components/fees/term-fees-client";

export const dynamic = "force-dynamic";

export default async function TermFeesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const year =
    (await db.academicYear.findFirst({ where: { isActive: true } })) ??
    (await db.academicYear.findFirst({ orderBy: { startDate: "desc" } }));
  const terms = year
    ? await db.term.findMany({ where: { academicYearId: year.id }, orderBy: { startDate: "asc" } })
    : [];
  const invoices = await db.invoice.findMany({
    where: { student: { status: "ACTIVE" } },
    include: { term: true, student: { include: { class: true } } },
  });

  return (
    <div className="space-y-4">
      <div>
        <Link href="/dashboard/fees" className="text-sm text-muted-foreground underline">
          Back to fees
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Term payments</h1>
        <p className="text-muted-foreground">
          {year?.name} · Every payment clears the oldest debt first.
        </p>
      </div>
      <TermFeesClient
        isAdmin={session.user.role === "ADMIN"}
        terms={terms.map((t) => ({
          id: t.id,
          name: t.name,
          start: t.startDate.toISOString(),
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
        }))}
      />
    </div>
  );
}

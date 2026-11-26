import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getFeeCollectionReport } from "@/server/actions/reports";
import { getExams } from "@/server/actions/exams";
import { getFeeStats } from "@/server/actions/fees";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/utils";
import { BarChart3, BookOpenCheck, ClipboardList, Coins, GraduationCap, TrendingUp, Wallet } from "lucide-react";

export default async function ReportsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");

  // The School Manager sees attendance and exam reports, but never fee figures.
  const canSeeFees = session.user.role === "ADMIN";

  const [feeReport, feeStats, exams] = await Promise.all([
    canSeeFees ? getFeeCollectionReport() : Promise.resolve(null),
    canSeeFees ? getFeeStats() : Promise.resolve(null),
    getExams(),
  ]);

  const totalResults = exams.reduce((sum, exam) => sum + exam._count.results, 0);
  const publishedExams = exams.filter((exam) => exam.isPublished).length;
  const draftExams = exams.length - publishedExams;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[24px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-1/4 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-amber-200">
              <BarChart3 className="h-3.5 w-3.5" /> SCHOOL INTELLIGENCE
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Reports & Analytics</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/80">
              A clear view of school collections and examination activity, with role-appropriate access to sensitive financial information.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3">
            <ClipboardList className="h-5 w-5 text-amber-200" />
            <div><p className="text-xs text-blue-100/70">Reporting workspace</p><p className="text-sm font-semibold">Glory Schools</p></div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-indigo-50 p-3 text-indigo-700"><GraduationCap className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Examinations</p><p className="text-2xl font-bold text-slate-900">{exams.length}</p><p className="text-xs text-muted-foreground">Exams created</p></div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><BookOpenCheck className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Published</p><p className="text-2xl font-bold text-slate-900">{publishedExams}</p><p className="text-xs text-muted-foreground">Available to view</p></div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-amber-50 p-3 text-amber-700"><ClipboardList className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Draft exams</p><p className="text-2xl font-bold text-slate-900">{draftExams}</p><p className="text-xs text-muted-foreground">Not yet published</p></div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-sky-50 p-3 text-sky-700"><TrendingUp className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Results entered</p><p className="text-2xl font-bold text-slate-900">{totalResults.toLocaleString()}</p><p className="text-xs text-muted-foreground">Across all examinations</p></div>
          </CardContent>
        </Card>
      </section>

      {feeStats && feeReport && (
        <>
          <div className="flex items-end justify-between gap-3">
            <div><h2 className="text-lg font-bold text-slate-900">Financial performance</h2><p className="text-sm text-muted-foreground">Fee collection position and recent receipts.</p></div>
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">Administrator view</span>
          </div>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="border-slate-200 shadow-sm"><CardContent className="p-4"><div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Coins className="h-4 w-4" /> Total invoiced</div><p className="mt-2 text-xl font-bold text-slate-900">{formatCurrency(feeStats.totalInvoiced)}</p></CardContent></Card>
            <Card className="border-emerald-200 bg-emerald-50/40 shadow-sm"><CardContent className="p-4"><div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-emerald-800"><Wallet className="h-4 w-4" /> Amount collected</div><p className="mt-2 text-xl font-bold text-emerald-800">{formatCurrency(feeStats.totalPaid)}</p></CardContent></Card>
            <Card className="border-amber-200 bg-amber-50/40 shadow-sm"><CardContent className="p-4"><div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-amber-800"><TrendingUp className="h-4 w-4" /> Outstanding</div><p className="mt-2 text-xl font-bold text-amber-800">{formatCurrency(feeStats.totalInvoiced - feeStats.totalPaid)}</p></CardContent></Card>
            <Card className="border-slate-200 shadow-sm"><CardContent className="p-4"><div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><ClipboardList className="h-4 w-4" /> Unpaid / overdue</div><p className="mt-2 text-xl font-bold text-slate-900">{feeStats.unpaidCount} <span className="text-sm font-medium text-muted-foreground">/ {feeStats.overdueCount}</span></p></CardContent></Card>
          </section>

          <Card className="overflow-hidden border-slate-200 shadow-sm">
            <CardHeader className="border-b bg-slate-50/80">
              <CardTitle className="text-base">Fee collection by status</CardTitle>
              <CardDescription>Invoice totals and payments received, grouped by payment status.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {feeReport.byStatus.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No invoice data yet.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Invoices</th><th className="px-5 py-3 font-semibold">Total amount</th><th className="px-5 py-3 font-semibold">Amount paid</th></tr></thead>
                    <tbody>{feeReport.byStatus.map((row) => <tr key={row.status} className="border-t border-slate-100"><td className="px-5 py-3 font-semibold text-slate-800">{row.status.replace(/_/g, " ")}</td><td className="px-5 py-3 tabular-nums">{row._count}</td><td className="px-5 py-3 tabular-nums">{formatCurrency(Number(row._sum.amount || 0))}</td><td className="px-5 py-3 font-semibold tabular-nums text-emerald-700">{formatCurrency(Number(row._sum.amountPaid || 0))}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="overflow-hidden border-slate-200 shadow-sm">
            <CardHeader className="border-b bg-slate-50/80"><CardTitle className="text-base">Recent payments</CardTitle><CardDescription>Latest 10 recorded payments.</CardDescription></CardHeader>
            <CardContent className="p-0">
              {feeReport.recentPayments.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No payments recorded yet.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Receipt</th><th className="px-5 py-3 font-semibold">Student</th><th className="px-5 py-3 font-semibold">Amount</th><th className="px-5 py-3 font-semibold">Method</th><th className="px-5 py-3 font-semibold">Date</th></tr></thead>
                    <tbody>{feeReport.recentPayments.map((p) => <tr key={p.id} className="border-t border-slate-100"><td className="px-5 py-3 font-mono text-xs text-slate-500">{p.receiptNo}</td><td className="px-5 py-3 font-medium text-slate-900">{p.invoice.student.firstName} {p.invoice.student.lastName}</td><td className="px-5 py-3 font-semibold tabular-nums">{formatCurrency(Number(p.amount))}</td><td className="px-5 py-3">{p.method.replace(/_/g, " ")}</td><td className="px-5 py-3 text-slate-500">{formatDate(p.paidAt)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Card className="overflow-hidden border-slate-200 shadow-sm">
        <CardHeader className="border-b bg-slate-50/80"><CardTitle className="text-base">Examination performance register</CardTitle><CardDescription>Results recorded and publication status for each examination.</CardDescription></CardHeader>
        <CardContent className="p-0">
          {exams.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No exams created yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Examination</th><th className="px-5 py-3 font-semibold">Type</th><th className="px-5 py-3 font-semibold">Results entered</th><th className="px-5 py-3 font-semibold">Publication</th></tr></thead>
                <tbody>{exams.map((e) => <tr key={e.id} className="border-t border-slate-100"><td className="px-5 py-3 font-semibold text-slate-900">{e.name}</td><td className="px-5 py-3 text-slate-600">{e.type.replace(/_/g, " ")}</td><td className="px-5 py-3 tabular-nums">{e._count.results}</td><td className="px-5 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${e.isPublished ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{e.isPublished ? "Published" : "Draft"}</span></td></tr>)}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

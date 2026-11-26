"use client";

import { PrintArea } from "@/components/print/print-area";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { CheckCircle2, Clock3, AlertCircle, GraduationCap, Wallet, TrendingUp, Users } from "lucide-react";

type SummaryInvoice = {
  description?: string | null;
  number?: string | null;
  amount: any;
  amountPaid: any;
  status: string;
  student: {
    firstName: string;
    lastName: string;
    admissionNo: string;
    class: { name: string } | null;
  };
};

type Row = {
  key: string;
  name: string;
  className: string;
  billed: number;
  paid: number;
  owing: number;
  state: "PAID" | "PART" | "NONE";
};

type ClassTotals = {
  className: string;
  full: number;
  part: number;
  none: number;
  paid: number;
  owing: number;
  billed: number;
};

type ScholarRow = {
  key: string;
  name: string;
  className: string;
  value: number;
  notes: string[];
};

const UNASSIGNED = "Unassigned";
const byClass = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

function buildScholarRows(invoices: SummaryInvoice[]): ScholarRow[] {
  const map = new Map<string, ScholarRow>();
  for (const inv of invoices) {
    if (inv.status !== "WAIVED") continue;
    const s = inv.student;
    const row = map.get(s.admissionNo) || {
      key: s.admissionNo,
      name: `${s.firstName} ${s.lastName}`,
      className: s.class?.name || UNASSIGNED,
      value: 0,
      notes: [],
    };
    row.value += Number(inv.amount);
    const match = /\\(Scholarship:\\s*(.+)\\)\\s*$/.exec(inv.description || "");
    if (match && !row.notes.includes(match[1])) row.notes.push(match[1]);
    map.set(s.admissionNo, row);
  }
  return Array.from(map.values());
}

function buildRows(invoices: SummaryInvoice[]): Row[] {
  const map = new Map<string, Row>();
  for (const inv of invoices) {
    if (inv.status === "WAIVED") continue;
    const s = inv.student;
    const row = map.get(s.admissionNo) || {
      key: s.admissionNo,
      name: `${s.firstName} ${s.lastName}`,
      className: s.class?.name || UNASSIGNED,
      billed: 0,
      paid: 0,
      owing: 0,
      state: "NONE" as const,
    };
    row.billed += Number(inv.amount);
    row.paid += Number(inv.amountPaid);
    map.set(s.admissionNo, row);
  }
  return Array.from(map.values())
    .filter((row) => row.billed > 0)
    .map((row) => {
      row.owing = Math.max(row.billed - row.paid, 0);
      row.state = row.owing <= 0 ? "PAID" : row.paid > 0 ? "PART" : "NONE";
      return row;
    });
}

function MetricCard({
  label,
  value,
  note,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  note: string;
  tone: "blue" | "green" | "amber" | "red";
  icon: typeof Wallet;
}) {
  const tones = {
    blue: "border-blue-200 bg-gradient-to-br from-blue-50 to-white text-blue-800",
    green: "border-emerald-200 bg-gradient-to-br from-emerald-50 to-white text-emerald-800",
    amber: "border-amber-200 bg-gradient-to-br from-amber-50 to-white text-amber-800",
    red: "border-rose-200 bg-gradient-to-br from-rose-50 to-white text-rose-800",
  };
  return (
    <Card className={`overflow-hidden border ${tones[tone]}`}>
      <CardContent className="flex items-start justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-75">{label}</p>
          <p className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">{value}</p>
          <p className="mt-1 text-xs opacity-75">{note}</p>
        </div>
        <span className="rounded-xl bg-white/80 p-2 shadow-sm">
          <Icon className="h-5 w-5" />
        </span>
      </CardContent>
    </Card>
  );
}

function StatusPill({ state }: { state: Row["state"] }) {
  const style = state === "PAID"
    ? "bg-emerald-100 text-emerald-800"
    : state === "PART"
      ? "bg-amber-100 text-amber-800"
      : "bg-rose-100 text-rose-800";
  const label = state === "PAID" ? "Fully paid" : state === "PART" ? "Part paid" : "Not paid";
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}

export function FeesSummary({ invoices }: { invoices: SummaryInvoice[] }) {
  const rows = buildRows(invoices);
  const scholars = buildScholarRows(invoices);
  const full = rows.filter((row) => row.state === "PAID");
  const part = rows.filter((row) => row.state === "PART");
  const none = rows.filter((row) => row.state === "NONE");
  const sum = (list: Row[], field: "paid" | "owing" | "billed") => list.reduce((total, row) => total + row[field], 0);
  const totalBilled = sum(rows, "billed");
  const totalPaid = sum(rows, "paid");
  const totalOwing = sum(rows, "owing");
  const collectionRate = totalBilled > 0 ? Math.min(100, (totalPaid / totalBilled) * 100) : 0;
  const scholarTotal = scholars.reduce((total, row) => total + row.value, 0);

  const classMap = new Map<string, ClassTotals>();
  for (const row of rows) {
    const item = classMap.get(row.className) || {
      className: row.className, full: 0, part: 0, none: 0, paid: 0, owing: 0, billed: 0,
    };
    if (row.state === "PAID") item.full += 1;
    else if (row.state === "PART") item.part += 1;
    else item.none += 1;
    item.paid += row.paid;
    item.owing += row.owing;
    item.billed += row.billed;
    classMap.set(row.className, item);
  }
  const classes = Array.from(classMap.values()).sort((a, b) => byClass(a.className, b.className));
  const debtors = rows.filter((row) => row.owing > 0).sort((a, b) => byClass(a.className, b.className) || a.name.localeCompare(b.name));
  const payers = rows.filter((row) => row.paid > 0).sort((a, b) => byClass(a.className, b.className) || a.name.localeCompare(b.name));
  const sortedScholars = [...scholars].sort((a, b) => byClass(a.className, b.className) || a.name.localeCompare(b.name));

  if (rows.length === 0 && scholars.length === 0) {
    return (
      <Card className="border-dashed">
        <CardHeader>
          <CardTitle>School Fee Summary</CardTitle>
          <CardDescription>No invoices have been generated yet. Your financial summary will appear here once fees are billed.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PrintArea title="School Fee Financial Summary">
        <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-200">Glory Schools · Finance overview</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">School Fee Summary</h2>
              <p className="mt-2 max-w-xl text-sm text-blue-100">A clear picture of fees billed, payments received and balances still outstanding.</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
              <Wallet className="h-7 w-7 text-amber-300" />
            </div>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div><p className="text-xs text-blue-200">Total fee billed</p><p className="mt-1 text-xl font-bold sm:text-2xl">{formatCurrency(totalBilled)}</p></div>
            <div><p className="text-xs text-blue-200">Total money received</p><p className="mt-1 text-xl font-bold text-emerald-300 sm:text-2xl">{formatCurrency(totalPaid)}</p></div>
            <div><p className="text-xs text-blue-200">Outstanding balance</p><p className="mt-1 text-xl font-bold text-amber-300 sm:text-2xl">{formatCurrency(totalOwing)}</p></div>
          </div>
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between text-xs text-blue-100">
              <span>Collection progress</span><strong>{collectionRate.toFixed(1)}%</strong>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-300 to-emerald-400" style={{ width: `${collectionRate}%` }} />
            </div>
          </div>
        </section>
      </PrintArea>

      <PrintArea title="Payment status overview">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Fully paid" value={`${full.length} students`} note={`${formatCurrency(sum(full, "paid"))} received in full`} tone="green" icon={CheckCircle2} />
          <MetricCard label="Part payment" value={`${part.length} students`} note={`${formatCurrency(sum(part, "owing"))} still outstanding`} tone="amber" icon={Clock3} />
          <MetricCard label="Not paid" value={`${none.length} students`} note={`${formatCurrency(sum(none, "owing"))} outstanding`} tone="red" icon={AlertCircle} />
          <MetricCard label="Scholarship" value={`${scholars.length} students`} note={`${formatCurrency(scholarTotal)} fees waived · not cash`} tone="blue" icon={GraduationCap} />
        </div>
      </PrintArea>

      <PrintArea title="Fee performance by class">
        <Card className="overflow-hidden">
          <CardHeader className="bg-slate-50/80">
            <CardTitle className="flex items-center gap-2"><TrendingUp className="h-5 w-5 text-blue-700" /> Class-by-class performance</CardTitle>
            <CardDescription>Compare collections, outstanding balances and student payment status across classes.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {classes.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No fee records to compare yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-4 py-3 text-left">Class</th><th className="px-3 py-3 text-right">Students</th><th className="px-3 py-3 text-right">Billed</th><th className="px-3 py-3 text-right">Collected</th><th className="px-3 py-3 text-right">Outstanding</th><th className="px-4 py-3 text-left">Status mix</th></tr>
                  </thead>
                  <tbody>
                    {classes.map((item) => {
                      const count = item.full + item.part + item.none;
                      const paidPct = item.billed > 0 ? Math.min(100, item.paid / item.billed * 100) : 0;
                      return (
                        <tr key={item.className} className="border-t hover:bg-blue-50/40">
                          <td className="px-4 py-3 font-semibold">{item.className}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{count}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{formatCurrency(item.billed)}</td>
                          <td className="px-3 py-3 text-right font-semibold text-emerald-700 tabular-nums">{formatCurrency(item.paid)}</td>
                          <td className="px-3 py-3 text-right font-semibold text-rose-700 tabular-nums">{formatCurrency(item.owing)}</td>
                          <td className="px-4 py-3">
                            <div className="mb-1 flex flex-wrap gap-2 text-[11px] font-semibold">
                              <span className="text-emerald-700">{item.full} full</span><span className="text-amber-700">{item.part} part</span><span className="text-rose-700">{item.none} unpaid</span>
                            </div>
                            <div className="flex h-2 min-w-28 overflow-hidden rounded-full bg-slate-100">
                              <div className="bg-emerald-500" style={{ width: `${count ? item.full / count * 100 : 0}%` }} />
                              <div className="bg-amber-400" style={{ width: `${count ? item.part / count * 100 : 0}%` }} />
                              <div className="bg-rose-400" style={{ width: `${count ? item.none / count * 100 : 0}%` }} />
                            </div>
                            <p className="mt-1 text-[10px] text-muted-foreground">{paidPct.toFixed(0)}% of billed amount collected</p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t-2 bg-slate-50 font-bold">
                    <tr><td className="px-4 py-3">All classes</td><td className="px-3 py-3 text-right">{rows.length}</td><td className="px-3 py-3 text-right">{formatCurrency(totalBilled)}</td><td className="px-3 py-3 text-right text-emerald-700">{formatCurrency(totalPaid)}</td><td className="px-3 py-3 text-right text-rose-700">{formatCurrency(totalOwing)}</td><td className="px-4 py-3 text-xs text-muted-foreground">Collection: {collectionRate.toFixed(1)}%</td></tr>
                  </tfoot>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </PrintArea>

      <PrintArea title="Student payment registers">
        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="overflow-hidden">
            <CardHeader className="border-b bg-emerald-50/70">
              <CardTitle className="flex items-center gap-2 text-emerald-900"><CheckCircle2 className="h-5 w-5" /> Students who have paid</CardTitle>
              <CardDescription>Includes fully paid and part-paying students, grouped below in one searchable-style register.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {payers.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No payments recorded yet.</p> : (
                <div className="max-h-[440px] overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-white text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left">Student</th><th className="px-2 py-2 text-left">Status</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
                    <tbody>{payers.map((row) => <tr key={row.key} className="border-t"><td className="px-3 py-2"><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.className} · {row.key}</p></td><td className="px-2 py-2"><StatusPill state={row.state} /></td><td className="px-3 py-2 text-right font-semibold text-emerald-700">{formatCurrency(row.paid)}</td><td className="px-3 py-2 text-right">{row.owing > 0 ? formatCurrency(row.owing) : "—"}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader className="border-b bg-rose-50/70">
              <CardTitle className="flex items-center gap-2 text-rose-900"><AlertCircle className="h-5 w-5" /> Students with outstanding fees</CardTitle>
              <CardDescription>Part-paying and unpaid students, with the remaining amount clearly shown.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {debtors.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Excellent. No outstanding student balances.</p> : (
                <div className="max-h-[440px] overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-white text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left">Student</th><th className="px-2 py-2 text-left">Status</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2 text-right">Owing</th></tr></thead>
                    <tbody>{debtors.map((row) => <tr key={row.key} className="border-t"><td className="px-3 py-2"><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.className} · {row.key}</p></td><td className="px-2 py-2"><StatusPill state={row.state} /></td><td className="px-3 py-2 text-right">{formatCurrency(row.paid)}</td><td className="px-3 py-2 text-right font-bold text-rose-700">{formatCurrency(row.owing)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </PrintArea>

      {sortedScholars.length > 0 && (
        <PrintArea title="Scholarship beneficiaries">
          <Card className="overflow-hidden">
            <CardHeader className="border-b bg-blue-50/70">
              <CardTitle className="flex items-center gap-2 text-blue-900"><GraduationCap className="h-5 w-5" /> Scholarship beneficiaries</CardTitle>
              <CardDescription>{sortedScholars.length} students · {formatCurrency(scholarTotal)} in fees waived. This amount is reported separately and is not treated as cash collected or debt owed.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-sm">
                  <thead className="bg-white text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left">Student</th><th className="px-3 py-2 text-left">Class</th><th className="px-3 py-2 text-left">Note</th><th className="px-4 py-2 text-right">Fees waived</th></tr></thead>
                  <tbody>{sortedScholars.map((row) => <tr key={row.key} className="border-t"><td className="px-4 py-2 font-medium">{row.name}<p className="text-xs font-normal text-muted-foreground">{row.key}</p></td><td className="px-3 py-2">{row.className}</td><td className="px-3 py-2 text-muted-foreground">{row.notes.join(", ") || "Scholarship"}</td><td className="px-4 py-2 text-right font-semibold text-blue-800">{formatCurrency(row.value)}</td></tr>)}</tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </PrintArea>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-blue-900">
        <Users className="h-4 w-4 shrink-0" />
        <p>Student totals are calculated once per student across all non-waived invoices. Scholarship beneficiaries are listed separately and excluded from cash collected and outstanding balances.</p>
      </div>
    </div>
  );
}

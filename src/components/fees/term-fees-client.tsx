"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { adminDeleteInvoice, adminUpdateInvoice, recordTermPayment } from "@/server/actions/fees";
import { allocatePayment, oldestFirst } from "@/lib/term-fees";
import { cn, formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CheckCircle2,
  ChevronDown,
  CreditCard,
  GraduationCap,
  Search,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";

type Term = { id: string; name: string; start: string; active: boolean };
type Row = {
  invoiceId: string;
  studentId: string;
  name: string;
  className: string;
  admissionNo: string;
  termId: string | null;
  termName: string;
  description: string | null;
  termStart: string;
  issuedAt: string;
  dueDate: string;
  amount: number;
  paid: number;
  waived: boolean;
};
type Receipt = { paymentId: string; receiptNo: string; label: string; amount: number };
type StudentSummary = {
  id: string;
  list: Row[];
  name: string;
  className: string;
  admissionNo: string;
  termOwing: number[];
  otherOwing: number;
  currentBilled: number;
  currentPaid: number;
  currentOwing: number;
  totalOwing: number;
  waived: boolean;
};

const owing = (r: Row) => (r.waived ? 0 : Math.max(0, r.amount - r.paid));
const sum = (rows: Row[], f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
const termTone = [
  { head: "bg-sky-50 text-sky-900", cell: "bg-sky-50/60 text-sky-900", dot: "bg-sky-500", active: "border-sky-300 bg-sky-50 text-sky-900 ring-sky-100" },
  { head: "bg-violet-50 text-violet-900", cell: "bg-violet-50/60 text-violet-900", dot: "bg-violet-500", active: "border-violet-300 bg-violet-50 text-violet-900 ring-violet-100" },
  { head: "bg-amber-50 text-amber-950", cell: "bg-amber-50/70 text-amber-950", dot: "bg-amber-500", active: "border-amber-300 bg-amber-50 text-amber-950 ring-amber-100" },
];

export function TermFeesClient({ terms, rows, isAdmin }: { terms: Term[]; rows: Row[]; isAdmin: boolean }) {
  const router = useRouter();
  const [termId, setTermId] = useState((terms.find((t) => t.active) ?? terms[0])?.id ?? "");
  const [search, setSearch] = useState("");
  const [cls, setCls] = useState("");
  const [owingOnly, setOwingOnly] = useState(true);
  const [studentId, setStudentId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [error, setError] = useState("");
  const [done, setDone] = useState<Receipt[]>([]);
  const [pending, start] = useTransition();
  const [editingInvoice, setEditingInvoice] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ description: "", amount: "", issuedAt: "", dueDate: "" });
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminMessage, setAdminMessage] = useState("");

  const term = terms.find((t) => t.id === termId);
  const orderedTerms = terms.slice(0, 3);
  const byStudent = useMemo(() => {
    const grouped = new Map<string, Row[]>();
    for (const row of rows) grouped.set(row.studentId, [...(grouped.get(row.studentId) ?? []), row]);
    return grouped;
  }, [rows]);

  const students: StudentSummary[] = useMemo(() => Array.from(byStudent.entries())
    .map(([id, list]) => {
      const termOwing = orderedTerms.map((t) => sum(list.filter((r) => r.termId === t.id), owing));
      const otherOwing = sum(list.filter((r) => !orderedTerms.some((t) => t.id === r.termId)), owing);
      const currentRows = term ? list.filter((r) => r.termId === term.id) : [];
      return {
        id,
        list,
        name: list[0].name,
        className: list[0].className,
        admissionNo: list[0].admissionNo,
        termOwing,
        otherOwing,
        currentBilled: sum(currentRows, (r) => r.waived ? 0 : r.amount),
        currentPaid: sum(currentRows, (r) => r.waived ? 0 : r.paid),
        currentOwing: sum(currentRows, owing),
        totalOwing: sum(list, owing),
        waived: currentRows.some((r) => r.waived),
      };
    })
    .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }) || a.name.localeCompare(b.name)),
  [byStudent, orderedTerms, term]);

  const classes = Array.from(new Set(students.map((s) => s.className)));
  const shown = students.filter((s) =>
    (!cls || s.className === cls) &&
    (!owingOnly || s.totalOwing > 0 || s.id === studentId) &&
    `${s.name} ${s.admissionNo}`.toLowerCase().includes(search.toLowerCase())
  );
  const selected = students.find((s) => s.id === studentId) ?? null;
  const totals = students.reduce((acc, s) => ({
    billed: acc.billed + s.currentBilled,
    paid: acc.paid + s.currentPaid,
    owing: acc.owing + s.totalOwing,
    debtors: acc.debtors + (s.totalOwing > 0 ? 1 : 0),
  }), { billed: 0, paid: 0, owing: 0, debtors: 0 });
  const currentCollection = totals.billed > 0 ? Math.min(100, totals.paid / totals.billed * 100) : 0;

  function plan(list: Row[]) {
    const items = oldestFirst(list.filter((r) => owing(r) > 0).map((r) => ({ ...r, balance: owing(r) })));
    const total = items.reduce((a, r) => a + r.balance, 0);
    return { items, total, parts: allocatePayment(items, Number(amount) || 0).parts };
  }

  function selectStudent(id: string) {
    setStudentId((current) => current === id ? "" : id);
    setAmount("");
    setError("");
    setDone([]);
  }

  function submit(e: React.FormEvent<HTMLFormElement>, id: string, total: number) {
    e.preventDefault();
    const value = Number(amount);
    if (!value || value <= 0) return setError("Enter the amount paid.");
    if (value > total) return setError(`That is more than the total owing (${formatCurrency(total)}).`);
    setError("");
    start(async () => {
      try {
        const result = await recordTermPayment({ studentId: id, amount: value, method: method as any });
        if (!result.ok) return setError(result.error);
        setDone(result.receipts);
        setAmount("");
        router.refresh();
      } catch {
        setError("The payment may not have saved. Check the receipts before trying again.");
      }
    });
  }

  if (!term) return <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No term has been set up yet.</p>;

  const paymentPlan = selected ? plan(selected.list) : null;
  const currentTermIndex = orderedTerms.findIndex((t) => t.id === term.id);
  const previousTerm = currentTermIndex > 0 ? orderedTerms[currentTermIndex - 1] : null;
  const previousTermRows = previousTerm ? rows.filter((r) => r.termId === previousTerm.id) : [];
  const previousTermBilled = sum(previousTermRows, (r) => r.waived ? 0 : r.amount);
  const previousTermPaid = sum(previousTermRows, (r) => r.waived ? 0 : r.paid);
  const previousTermOwing = sum(previousTermRows, owing);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-xl sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[28px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200">
              <Sparkles className="h-3.5 w-3.5" /> Glory Schools · Finance office
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Term Fees &amp; Outstanding Balances</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
              A complete student-by-student view of first, second and third term balances, current term billing and payments.
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3 text-amber-200 shadow-inner">
            <Wallet className="h-7 w-7" />
          </div>
        </div>
        <div className="relative mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs font-medium text-blue-100">Current term · billed</p>
            <p className="mt-2 text-xl font-bold tabular-nums sm:text-2xl">{formatCurrency(totals.billed)}</p>
            <p className="mt-1 text-[11px] text-blue-200">{term.name} fee charges</p>
          </div>
          <div className="rounded-2xl border border-emerald-300/20 bg-emerald-400/10 p-4">
            <p className="text-xs font-medium text-emerald-100">Collected this term</p>
            <p className="mt-2 text-xl font-bold tabular-nums text-emerald-200 sm:text-2xl">{formatCurrency(totals.paid)}</p>
            <p className="mt-1 text-[11px] text-emerald-100/80">{currentCollection.toFixed(1)}% of current billing</p>
          </div>
          <div className="rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4">
            <p className="text-xs font-medium text-rose-100">Total outstanding</p>
            <p className="mt-2 text-xl font-bold tabular-nums text-rose-200 sm:text-2xl">{formatCurrency(totals.owing)}</p>
            <p className="mt-1 text-[11px] text-rose-100/80">Across all recorded terms</p>
          </div>
          <div className="rounded-2xl border border-amber-300/20 bg-amber-300/10 p-4">
            <p className="text-xs font-medium text-amber-100">Students with balances</p>
            <p className="mt-2 text-xl font-bold tabular-nums text-amber-200 sm:text-2xl">{totals.debtors}</p>
            <p className="mt-1 text-[11px] text-amber-100/80">Require fee follow-up</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-3 shadow-sm sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900">Academic term view</h3>
            <p className="text-xs text-muted-foreground">Choose the active billing term to update the current-fee and collection columns.</p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{shown.length} students shown</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {terms.map((t, index) => {
            const tone = termTone[index % termTone.length];
            const active = t.id === term.id;
            return (
              <button key={t.id} type="button" aria-pressed={active}
                onClick={() => { setTermId(t.id); setStudentId(""); setDone([]); setError(""); }}
                className={cn("rounded-xl border px-2 py-3 text-center text-sm font-semibold transition-all sm:px-4", active ? `${tone.active} ring-2 shadow-sm` : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50")}>
                <span className={cn("mx-auto mb-1 block h-2 w-2 rounded-full", tone.dot)} />
                {t.name}
                {t.active && <span className="mt-1 block text-[10px] font-medium uppercase tracking-wide opacity-70">Active term</span>}
              </button>
            );
          })}
        </div>
      </section>

      {previousTerm && (
        <section className="overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-sm">
          <div className="border-b border-violet-100 bg-violet-50/70 px-4 py-3">
            <h3 className="font-bold text-violet-950">Opening account carried from {previousTerm.name}</h3>
            <p className="mt-1 text-xs text-violet-800">The original previous-term charges and payments remain intact. Only the unpaid balance carries forward; no duplicate invoice is created.</p>
          </div>
          <div className="grid grid-cols-3 divide-x divide-violet-100">
            <div className="p-3 sm:p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Previous fee billed</p><p className="mt-1 text-sm font-extrabold tabular-nums text-slate-900 sm:text-xl">{formatCurrency(previousTermBilled)}</p></div>
            <div className="p-3 sm:p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Previous paid</p><p className="mt-1 text-sm font-extrabold tabular-nums text-emerald-800 sm:text-xl">{formatCurrency(previousTermPaid)}</p></div>
            <div className="bg-rose-50/60 p-3 sm:p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">Opening balance</p><p className="mt-1 text-sm font-extrabold tabular-nums text-rose-900 sm:text-xl">{formatCurrency(previousTermOwing)}</p></div>
          </div>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-sky-200 bg-sky-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-800">{orderedTerms[0]?.name ?? "First term"} · owing</p>
          <p className="mt-2 text-xl font-extrabold tabular-nums text-sky-950">{formatCurrency(students.reduce((n, s) => n + (s.termOwing[0] ?? 0), 0))}</p>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-violet-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">{orderedTerms[1]?.name ?? "Second term"} · owing</p>
          <p className="mt-2 text-xl font-extrabold tabular-nums text-violet-950">{formatCurrency(students.reduce((n, s) => n + (s.termOwing[1] ?? 0), 0))}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">{orderedTerms[2]?.name ?? "Third term"} · owing</p>
          <p className="mt-2 text-xl font-extrabold tabular-nums text-amber-950">{formatCurrency(students.reduce((n, s) => n + (s.termOwing[2] ?? 0), 0))}</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">Earlier / other terms</p>
          <p className="mt-2 text-xl font-extrabold tabular-nums text-rose-950">{formatCurrency(students.reduce((n, s) => n + s.otherOwing, 0))}</p>
        </div>
      </section>

      {!rows.some((r) => r.termId === term.id) && (
        <p className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          No {term.name} fees have been billed yet. Set the amounts and create invoices in{" "}
          <Link href="/dashboard/term-setup" className="font-semibold underline">Term setup</Link>.
        </p>
      )}

      <section className="overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="border-b bg-gradient-to-r from-slate-50 to-blue-50/70 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-slate-950">Student fee register</h3>
              <p className="mt-1 text-xs text-slate-600">Term balances are separated so outstanding fees are never hidden inside a carried-forward total.</p>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
              <Users className="h-3.5 w-3.5" /> {shown.length} records
            </div>
          </div>
          <div className="mt-4 grid gap-2 md:grid-cols-[1fr_220px_auto]">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input aria-label="Search student" placeholder="Search student name or admission number" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10 bg-white pl-9" />
            </label>
            <select aria-label="Class" className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={cls} onChange={(e) => setCls(e.target.value)}>
              <option value="">All classes</option>
              {classes.map((c) => <option key={c}>{c}</option>)}
            </select>
            <label className="flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700">
              <input type="checkbox" checked={owingOnly} onChange={(e) => setOwingOnly(e.target.checked)} className="h-4 w-4 accent-blue-700" />
              Owing only
            </label>
          </div>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1260px] border-collapse text-sm">
            <thead>
              <tr className="border-b text-[11px] uppercase tracking-wide">
                <th className="sticky left-0 z-20 bg-slate-100 px-4 py-3 text-left text-slate-600">Student</th>
                <th className="bg-slate-100 px-3 py-3 text-left text-slate-600">Class</th>
                {orderedTerms.map((t, i) => <th key={t.id} className={cn("px-3 py-3 text-right", termTone[i % termTone.length].head)}>{t.name}<span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">Owing</span></th>)}
                <th className="bg-rose-50/70 px-3 py-3 text-right text-rose-900">Prior / other<span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">Owing</span></th>
                <th className="bg-blue-50 px-3 py-3 text-right text-blue-950">{term.name}<span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">Fee billed</span></th>
                <th className="bg-emerald-50 px-3 py-3 text-right text-emerald-950">Paid<span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">This term</span></th>
                <th className="bg-rose-50 px-4 py-3 text-right text-rose-950">Total owing<span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">All terms</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => {
                const open = s.id === studentId;
                return (
                  <tr key={s.id} onClick={() => selectStudent(s.id)} className={cn("cursor-pointer border-b transition-colors hover:bg-blue-50/60", open && "bg-blue-50/70")}>
                    <td className="sticky left-0 z-10 bg-white px-4 py-3.5 text-left group-hover:bg-blue-50">
                      <div className="flex items-center gap-2">
                        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold", open ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600")}>{s.name.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase()}</span>
                        <span className="min-w-0"><span className="block font-semibold text-slate-900">{s.name}</span><span className="block text-[11px] text-slate-500">{s.admissionNo}</span></span>
                        <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} />
                      </div>
                    </td>
                    <td className="bg-white px-3 py-3.5 text-slate-600">{s.className}</td>
                    {orderedTerms.map((t, i) => <td key={t.id} className={cn("px-3 py-3.5 text-right font-semibold tabular-nums", termTone[i % termTone.length].cell)}>{formatCurrency(s.termOwing[i] ?? 0)}</td>)}
                    <td className="bg-rose-50/50 px-3 py-3.5 text-right font-semibold tabular-nums text-rose-800">{formatCurrency(s.otherOwing)}</td>
                    <td className="bg-blue-50/60 px-3 py-3.5 text-right font-semibold tabular-nums text-blue-950">{s.currentBilled > 0 ? formatCurrency(s.currentBilled) : "—"}</td>
                    <td className="bg-emerald-50/60 px-3 py-3.5 text-right font-semibold tabular-nums text-emerald-800">{s.currentPaid > 0 ? formatCurrency(s.currentPaid) : "—"}</td>
                    <td className="bg-rose-50/70 px-4 py-3.5 text-right font-extrabold tabular-nums text-rose-800">{formatCurrency(s.totalOwing)}</td>
                  </tr>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={orderedTerms.length + 6} className="px-4 py-12 text-center text-sm text-slate-500">No student fee records match these filters.</td></tr>}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-sm font-bold">
              <tr>
                <td className="px-4 py-3" colSpan={2}>Visible register totals</td>
                {orderedTerms.map((t, i) => <td key={t.id} className={cn("px-3 py-3 text-right tabular-nums", termTone[i % termTone.length].cell)}>{formatCurrency(shown.reduce((n, s) => n + (s.termOwing[i] ?? 0), 0))}</td>)}
                <td className="bg-rose-50 px-3 py-3 text-right tabular-nums text-rose-900">{formatCurrency(shown.reduce((n, s) => n + s.otherOwing, 0))}</td>
                <td className="bg-blue-50 px-3 py-3 text-right tabular-nums text-blue-950">{formatCurrency(shown.reduce((n, s) => n + s.currentBilled, 0))}</td>
                <td className="bg-emerald-50 px-3 py-3 text-right tabular-nums text-emerald-800">{formatCurrency(shown.reduce((n, s) => n + s.currentPaid, 0))}</td>
                <td className="bg-rose-50 px-4 py-3 text-right tabular-nums text-rose-900">{formatCurrency(shown.reduce((n, s) => n + s.totalOwing, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="divide-y md:hidden">
          {shown.map((s) => {
            const open = s.id === studentId;
            return (
              <button key={s.id} type="button" onClick={() => selectStudent(s.id)} aria-expanded={open} className={cn("block w-full p-4 text-left transition-colors", open ? "bg-blue-50" : "bg-white hover:bg-slate-50")}>
                <span className="flex items-start justify-between gap-3">
                  <span><span className="block font-semibold text-slate-950">{s.name}</span><span className="mt-0.5 block text-xs text-slate-500">{s.className} · {s.admissionNo}</span></span>
                  <span className="text-right"><span className="block text-[10px] font-semibold uppercase tracking-wide text-rose-700">Total owing</span><span className="block font-bold tabular-nums text-rose-800">{formatCurrency(s.totalOwing)}</span></span>
                </span>
                <span className="mt-3 grid grid-cols-3 gap-2">
                  {orderedTerms.map((t, i) => <span key={t.id} className={cn("rounded-lg px-2 py-2", termTone[i % termTone.length].cell)}><span className="block text-[10px] font-semibold">{t.name}</span><span className="mt-1 block text-xs font-bold tabular-nums">{formatCurrency(s.termOwing[i] ?? 0)}</span></span>)}
                </span>
                {s.otherOwing > 0 && <span className="mt-2 block rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">Prior / other terms owing: {formatCurrency(s.otherOwing)}</span>}
                <span className="mt-2 flex items-center justify-between text-xs"><span className="text-blue-800">{term.name} fee: {formatCurrency(s.currentBilled)}</span><span className="font-semibold text-emerald-700">Paid: {formatCurrency(s.currentPaid)}</span><ChevronDown className={cn("h-4 w-4 text-slate-400 transition-transform", open && "rotate-180")} /></span>
              </button>
            );
          })}
          {shown.length === 0 && <p className="px-4 py-12 text-center text-sm text-slate-500">No student fee records match these filters.</p>}
        </div>
      </section>

      {selected && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b bg-gradient-to-r from-slate-50 to-amber-50/70 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="text-lg font-bold text-slate-950">Complete fee history &amp; carry-forward</h3><p className="mt-1 text-xs text-slate-600">Earlier term invoices remain linked to their original terms. Their unpaid balances are carried into the current account without creating duplicate charges.</p></div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Opening balance: {formatCurrency(selected.list.filter((r) => r.termStart && r.termStart < (term?.start ?? "")).reduce((n, r) => n + owing(r), 0))}</span>
            </div>
          </div>
          {adminMessage && <p role="status" className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">{adminMessage}</p>}
          <div className="divide-y">
            {[...selected.list].sort((a, b) => a.issuedAt.localeCompare(b.issuedAt)).map((invoice) => {
              const isEditing = editingInvoice === invoice.invoiceId;
              const canDelete = invoice.paid <= 0 && !invoice.waived;
              return <div key={invoice.invoiceId} className="p-4">
                {isEditing ? (
                  <form className="grid gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 sm:grid-cols-2" onSubmit={async (e) => {
                    e.preventDefault(); setAdminBusy(true); setAdminMessage("");
                    try {
                      await adminUpdateInvoice({ invoiceId: invoice.invoiceId, description: editDraft.description, amount: Number(editDraft.amount), issuedAt: editDraft.issuedAt, dueDate: editDraft.dueDate });
                      setEditingInvoice(null); setAdminMessage("Fee record updated. The student balance has been recalculated."); router.refresh();
                    } catch (err) { setAdminMessage(err instanceof Error ? err.message : "Could not update this fee record."); }
                    finally { setAdminBusy(false); }
                  }}>
                    <label className="space-y-1 text-xs font-semibold text-slate-700">Fee description<Input value={editDraft.description} onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })} className="bg-white" /></label>
                    <label className="space-y-1 text-xs font-semibold text-slate-700">Fee amount (₦)<Input type="number" min={invoice.paid} step="0.01" value={editDraft.amount} onChange={(e) => setEditDraft({ ...editDraft, amount: e.target.value })} className="bg-white" /></label>
                    <label className="space-y-1 text-xs font-semibold text-slate-700">Date entered<Input type="date" value={editDraft.issuedAt} onChange={(e) => setEditDraft({ ...editDraft, issuedAt: e.target.value })} className="bg-white" /></label>
                    <label className="space-y-1 text-xs font-semibold text-slate-700">Payment due date<Input type="date" value={editDraft.dueDate} onChange={(e) => setEditDraft({ ...editDraft, dueDate: e.target.value })} className="bg-white" /></label>
                    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={adminBusy || !editDraft.amount || !editDraft.issuedAt || !editDraft.dueDate}>{adminBusy ? "Saving…" : "Save changes"}</Button><Button type="button" size="sm" variant="outline" disabled={adminBusy} onClick={() => setEditingInvoice(null)}>Cancel</Button></div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-900">{invoice.termName}</span>{invoice.waived && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">Scholarship</span>}<span className="text-[11px] text-slate-500">Entered {new Date(invoice.issuedAt).toLocaleDateString("en-NG")}</span></div>
                      <p className="mt-1 text-sm text-slate-600">{invoice.description || invoice.termName} · {invoice.admissionNo} · {invoice.className}</p>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Fee billed</p><p className="text-sm font-bold tabular-nums">{formatCurrency(invoice.amount)}</p></div>
                        <div className="rounded-lg bg-emerald-50 p-2"><p className="text-[10px] text-emerald-700">Paid</p><p className="text-sm font-bold tabular-nums text-emerald-800">{formatCurrency(invoice.paid)}</p></div>
                        <div className="rounded-lg bg-rose-50 p-2"><p className="text-[10px] text-rose-700">Owing</p><p className="text-sm font-bold tabular-nums text-rose-800">{formatCurrency(owing(invoice))}</p></div>
                        <div className="rounded-lg bg-blue-50 p-2"><p className="text-[10px] text-blue-700">Due date</p><p className="text-sm font-semibold text-blue-900">{new Date(invoice.dueDate).toLocaleDateString("en-NG")}</p></div>
                      </div>
                    </div>
                    {isAdmin && <div className="flex shrink-0 gap-2">
                      <Button type="button" size="sm" variant="outline" disabled={adminBusy} onClick={() => { setAdminMessage(""); setEditingInvoice(invoice.invoiceId); setEditDraft({ description: invoice.description ?? invoice.termName, amount: String(invoice.amount), issuedAt: invoice.issuedAt.slice(0, 10), dueDate: invoice.dueDate.slice(0, 10) }); }}>Edit</Button>
                      <Button type="button" size="sm" variant="destructive" disabled={adminBusy || !canDelete} title={canDelete ? "Delete this unpaid fee record" : "Paid or scholarship records are protected"} onClick={async () => {
                        if (!window.confirm("Delete this unpaid fee record? This action will be recorded in the audit log.")) return;
                        setAdminBusy(true); setAdminMessage("");
                        try { await adminDeleteInvoice(invoice.invoiceId); setAdminMessage("Unpaid fee record deleted and recorded in the audit log."); router.refresh(); }
                        catch (err) { setAdminMessage(err instanceof Error ? err.message : "Could not delete this fee record."); }
                        finally { setAdminBusy(false); }
                      }}>Delete</Button>
                    </div>}
                  </div>
                )}
              </div>;
            })}
            {selected.list.length === 0 && <p className="p-5 text-sm text-slate-500">No fee invoices are recorded for this student.</p>}
          </div>
        </section>
      )}

      {selected && paymentPlan && (
        <section className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-gradient-to-r from-blue-950 to-blue-800 p-4 text-white sm:p-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-200">Student payment desk</p>
              <h3 className="mt-1 text-lg font-bold">{selected.name}</h3>
              <p className="text-xs text-blue-100">{selected.className} · {selected.admissionNo}</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-right">
              <p className="text-[10px] uppercase tracking-wide text-blue-100">Total outstanding</p>
              <p className="text-xl font-extrabold tabular-nums text-amber-200">{formatCurrency(paymentPlan.total)}</p>
            </div>
          </div>
          <div className="grid gap-5 p-4 lg:grid-cols-[1fr_1.1fr] sm:p-5">
            <div className="space-y-3">
              <h4 className="font-semibold text-slate-900">Outstanding by term</h4>
              {paymentPlan.items.length === 0 ? <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Nothing is owing. This student&apos;s fee account is clear.</p> : paymentPlan.items.map((item) => {
                const pay = paymentPlan.parts.find((x) => x.item.invoiceId === item.invoiceId)?.pay ?? 0;
                const pct = item.balance > 0 ? Math.min(100, pay / item.balance * 100) : 0;
                return (
                  <div key={item.invoiceId} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex justify-between gap-3 text-sm"><span className="font-semibold text-slate-800">{item.termName}</span><span className="font-bold tabular-nums text-rose-700">{formatCurrency(item.balance)} owing</span></div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
                    <p className="mt-1 text-[10px] text-slate-500">Proposed allocation: {formatCurrency(pay)}</p>
                  </div>
                );
              })}
              {done.length > 0 && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"><p className="mb-2 flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Payment recorded</p>{done.map((r) => <Link key={r.paymentId} className="flex justify-between gap-3 border-t border-emerald-200 py-2 underline" href={`/dashboard/fees/receipt/${r.paymentId}`}><span>{r.receiptNo} · {r.label}</span><span>{formatCurrency(r.amount)}</span></Link>)}</div>}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="mb-3 flex items-center gap-2"><CreditCard className="h-5 w-5 text-blue-700" /><h4 className="font-semibold text-slate-900">Record a payment</h4></div>
              {paymentPlan.total === 0 ? <p className="text-sm text-slate-600">No payment is required for this student at present.</p> : (
                <form className="space-y-3" onSubmit={(e) => submit(e, selected.id, paymentPlan.total)}>
                  <label className="block space-y-1.5 text-xs font-semibold text-slate-700"><span>Amount received (₦)</span><Input type="number" inputMode="decimal" min="1" step="0.01" aria-label="Amount paid" placeholder="Enter amount received" value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); setDone([]); }} className="h-11 bg-white text-base" /></label>
                  <label className="block space-y-1.5 text-xs font-semibold text-slate-700"><span>Payment method</span><select aria-label="Payment method" className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-normal" value={method} onChange={(e) => setMethod(e.target.value)}><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="CARD">Card</option><option value="MOBILE_MONEY">Mobile money</option><option value="CHEQUE">Cheque</option></select></label>
                  <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">Payments are allocated to the oldest outstanding term first. The allocation preview updates as you enter the amount.</div>
                  {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
                  <Button type="submit" className="h-11 w-full bg-blue-800 hover:bg-blue-900" disabled={pending}>{pending ? "Saving payment…" : "Record payment securely"}</Button>
                </form>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-5 text-slate-600">
        <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
        <p>Term balances are calculated from each student&apos;s non-waived invoices. Scholarships remain excluded from cash collected and amounts owing. Previous academic-year invoices are retained in the earlier / other terms balance so no outstanding debt is concealed.</p>
      </div>
    </div>
  );
}

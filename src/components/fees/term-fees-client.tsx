"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { adminDeleteInvoice, adminUpdateInvoice, recordTermPayment } from "@/server/actions/fees";
import { allocatePayment, oldestFirst, registerRow } from "@/lib/term-fees";
import { cn, formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CheckCircle2,
  CreditCard,
  GraduationCap,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";

type Term = { id: string; name: string; start: string; end: string; active: boolean };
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
  payments: { amount: number; paidAt: string }[];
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

export function TermFeesClient({ terms, rows, isAdmin }: { terms: Term[]; rows: Row[]; isAdmin: boolean }) {
  const router = useRouter();
  const [termId, setTermId] = useState((terms.find((t) => /second/i.test(t.name)) ?? terms.find((t) => t.active) ?? terms[0])?.id ?? "");
  const [search, setSearch] = useState("");
  const [cls, setCls] = useState("");
  const [owingOnly, setOwingOnly] = useState(false);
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

  // Admin row buttons work on the school fee of the term being viewed.
  const termInvoice = (list: Row[]) =>
    list.filter((r) => r.termId === termId).sort((a, b) => b.amount - a.amount)[0];

  function editRow(id: string, invoice: Row) {
    setStudentId(id);
    setDone([]);
    setError("");
    setAdminMessage("");
    setEditingInvoice(invoice.invoiceId);
    setEditDraft({ description: invoice.description ?? invoice.termName, amount: String(invoice.amount), issuedAt: invoice.issuedAt.slice(0, 10), dueDate: invoice.dueDate.slice(0, 10) });
    window.setTimeout(() => document.getElementById("fee-edit")?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
  }

  async function deleteRow(name: string, invoice: Row) {
    if (invoice.paid > 0 || invoice.waived) {
      window.alert("This fee has a payment or scholarship on it, so it cannot be deleted. Use Edit instead.");
      return;
    }
    if (!window.confirm(`Delete ${invoice.termName} fee of ${formatCurrency(invoice.amount)} for ${name}?`)) return;
    setAdminBusy(true);
    try {
      await adminDeleteInvoice(invoice.invoiceId);
      router.refresh();
    } catch {
      window.alert("Could not delete this fee record.");
    } finally {
      setAdminBusy(false);
    }
  }

  const register = shown.map((s) => ({ s, r: registerRow(s.list, terms, termId) }));
  const hasFee = rows.some((r) => r.termId === termId && !r.waived);
  const selectedTermIndex = terms.findIndex((t) => t.id === termId);
  const priorTermNames = terms.slice(0, Math.max(0, selectedTermIndex)).map((t) => t.name);
  const priorOwingLabel = priorTermNames.length ? `${priorTermNames.join(' + ')} owing` : "Earlier terms owing";
  const columns = ([
    { key: "priorOwing", label: priorOwingLabel, short: "Prev. owing", tone: "font-semibold text-rose-800" },
    ...(hasFee ? [{ key: "fee", label: "This term fee", short: "Fee", tone: "" } as const] : []),
    { key: "first", label: "1st instalment paid", short: "Pay 1", tone: "" },
    { key: "second", label: "2nd instalment paid", short: "Pay 2", tone: "" },
    { key: "third", label: "3rd instalment paid", short: "Pay 3", tone: "" },
    { key: "total", label: "Total paid", short: "Paid", tone: "font-bold text-emerald-800" },
    { key: "balance", label: "Balance", short: "Bal.", tone: "font-bold text-rose-800" },
  ] as const);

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
  return (
    <div className="space-y-6">
      <label className="flex items-center gap-3 rounded-xl border border-blue-200 bg-white px-3 py-2">
        <span className="whitespace-nowrap text-xs font-semibold text-slate-600">Term</span>
        <select aria-label="Billing term" className="h-9 min-w-0 flex-1 bg-transparent text-sm font-bold text-blue-950 outline-none" value={termId} onChange={(e) => { setTermId(e.target.value); setStudentId(""); setDone([]); setError(""); }}>
          {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>

      {!rows.some((r) => r.termId === term.id) && (
        <p className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          No {term.name} fees have been billed yet. Set the amounts and create invoices in{" "}
          <Link href="/dashboard/term-setup" className="font-semibold underline">Term setup</Link>.
        </p>
      )}

      <section className="-mx-3 overflow-hidden border-y bg-white md:mx-0 md:rounded-2xl md:border">
        <div className="border-b bg-slate-50 p-2">
          <div className="grid grid-cols-[1fr_auto] gap-2 md:grid-cols-[1fr_220px_auto]">
            <label className="relative col-span-2 block md:col-span-1">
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

        <p className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">The red “{priorOwingLabel}” column shows unpaid balances from earlier terms. When Second Term is selected, this is each student’s outstanding First Term balance. It is separate from the fee and balance for {term.name}.</p>
        <p className="border-b bg-slate-50 px-2 py-1 text-[10px] text-slate-500">Amounts in ₦. Tap a student to record a payment.</p>
        <div className="max-h-[75vh] overflow-auto">
          <table className="w-full table-fixed border-separate border-spacing-0 text-[9px] leading-[1.15] sm:text-sm">
            <thead>
              <tr>
                <th className="sticky top-0 z-20 w-[21%] border-b bg-slate-100 px-0.5 py-1 text-left text-[9px] leading-none sm:px-2 sm:text-xs">Student</th>
                {columns.map((c) => <th key={c.key} title={c.label} className="sticky top-0 z-20 border-b border-l bg-slate-100 px-0 py-1 text-center text-[8px] leading-none sm:px-1 sm:text-xs sm:text-right">{c.short}</th>)}
                {isAdmin && <th title="Edit or delete" className="sticky top-0 z-20 w-8 border-b border-l bg-slate-100 py-1 sm:w-20"><span className="sr-only">Edit or delete</span></th>}
              </tr>
            </thead>
            <tbody>
              {register.map(({ s, r }) => (
                <tr key={s.id} onClick={() => selectStudent(s.id)} className="cursor-pointer">
                  <td className={cn("border-b px-1 py-1", s.id === studentId ? "bg-blue-100" : "bg-white")}>
                    <button type="button" className="block w-full break-words text-left font-semibold text-slate-900">{s.name}</button>
                    <span className="block text-[9px] text-slate-500">{s.className}{s.waived ? " · Sch." : ""}</span>
                  </td>
                  {columns.map((c) => <td key={c.key} className={cn("border-b border-l px-0 py-1 text-right text-[8px] tabular-nums tracking-tighter whitespace-nowrap sm:px-1 sm:text-xs sm:tracking-tight", s.id === studentId && "bg-blue-50", c.tone)}>{(c.key === "priorOwing" ? s.termOwing.slice(0, Math.max(0, selectedTermIndex)).reduce((a, n) => a + n, 0) : r[c.key]) > 0 ? (c.key === "priorOwing" ? s.termOwing.slice(0, Math.max(0, selectedTermIndex)).reduce((a, n) => a + n, 0) : r[c.key]).toLocaleString("en-NG") : "—"}</td>)}
                  {isAdmin && <td className={cn("border-b border-l px-0.5 py-1", s.id === studentId && "bg-blue-50")} onClick={(e) => e.stopPropagation()}>
                    {termInvoice(s.list) && <span className="flex flex-col items-center gap-1 sm:flex-row sm:justify-center">
                      <button type="button" aria-label={`Edit fee for ${s.name}`} title="Edit" className="rounded border border-blue-200 bg-blue-50 p-1 text-blue-700" onClick={() => editRow(s.id, termInvoice(s.list))}><Pencil className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label={`Delete fee for ${s.name}`} title="Delete" disabled={adminBusy} className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 disabled:opacity-50" onClick={() => deleteRow(s.name, termInvoice(s.list))}><Trash2 className="h-3.5 w-3.5" /></button>
                    </span>}
                  </td>}
                </tr>
              ))}
              {register.length === 0 && <tr><td colSpan={columns.length + (isAdmin ? 2 : 1)} className="px-4 py-10 text-center text-slate-500">No student fee records match.</td></tr>}
            </tbody>
          </table>
        </div>
        <dl className="grid grid-cols-3 gap-x-2 gap-y-1 border-t bg-slate-100 px-2 py-2 text-[10px] sm:grid-cols-6 sm:text-xs">
          {columns.map((c) => <div key={c.key}><dt className="text-slate-500">Total {c.short.toLowerCase()}</dt><dd className="font-bold tabular-nums">{formatCurrency(register.reduce((n, x) => n + (c.key === "priorOwing" ? x.s.termOwing.slice(0, Math.max(0, selectedTermIndex)).reduce((a, v) => a + v, 0) : x.r[c.key]), 0))}</dd></div>)}
        </dl>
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
                  <form id="fee-edit" className="grid gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 sm:grid-cols-2" onSubmit={async (e) => {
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

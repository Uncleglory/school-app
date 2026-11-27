"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  saveAcademicYear,
  saveTerm,
  setActiveTerm,
  copyFeeStructures,
  previewTermInvoices,
  type TermSetupData,
  type InvoicePreviewRow,
} from "@/server/actions/term-setup";
import { generateInvoicesForStructure } from "@/server/actions/fees";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

export function TermSetupClient({ data }: { data: TermSetupData }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const allTerms = data.years.flatMap((y) => y.terms.map((t) => ({ ...t, label: `${y.name} · ${t.name}`, yearId: y.id })));
  const active = allTerms.find((t) => t.isActive);

  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const msg = await fn();
      if (msg) setMessage(msg);
      router.refresh();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const [yearName, setYearName] = useState("");
  const [yearStart, setYearStart] = useState("");
  const [yearEnd, setYearEnd] = useState("");
  const [termYear, setTermYear] = useState(data.years[0]?.id ?? "");
  const [termName, setTermName] = useState("1st Term");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [edits, setEdits] = useState<Record<string, { startDate: string; endDate: string }>>({});

  const termsWithFees = allTerms.filter((t) => t.feeStructures > 0);
  const [fromTerm, setFromTerm] = useState(termsWithFees[0]?.id ?? "");
  const [toTerm, setToTerm] = useState("");
  const [dueDate, setDueDate] = useState("");

  const [invTerm, setInvTerm] = useState(active?.id ?? "");
  const [preview, setPreview] = useState<{ rows: InvoicePreviewRow[]; totalInvoices: number; totalAmount: number } | null>(null);
  const [progress, setProgress] = useState("");

  async function runInvoices() {
    if (!preview) return;
    await run(async () => {
      let created = 0;
      const todo = preview.rows.filter((r) => !r.needsClass && r.toCreate > 0);
      for (let i = 0; i < todo.length; i++) {
        setProgress(`Working on ${todo[i].name} (${i + 1} of ${todo.length})...`);
        const res = await generateInvoicesForStructure(todo[i].feeStructureId);
        created += res.created;
      }
      setProgress("");
      setPreview(null);
      return `Done. ${created} invoices created. Open the Fees page to see them.`;
    });
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
        <div className="absolute -right-10 -top-16 h-48 w-48 rounded-full border-[24px] border-white/10" />
        <div className="relative max-w-3xl">
          <div className="mb-3 inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-100">Academic administration</div>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Academic year & term control</h2>
          <p className="mt-2 text-sm leading-6 text-blue-100 sm:text-base">
            Prepare a new term carefully: confirm dates, select the current term, carry forward fee structures, then review invoices before creating them.
          </p>
        </div>
      </section>

      {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">{message}</div>}
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Current academic term</p>
          <p className="mt-2 text-lg font-bold text-slate-950">{active?.label ?? "Not selected"}</p>
          <p className="mt-1 text-xs text-slate-600">{active ? `${active.startDate} — ${active.endDate}` : "Choose a term below to activate it."}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active students</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{data.checklist.activeStudents.toLocaleString("en-NG")}</p>
          <p className="mt-1 text-xs text-slate-500">Students currently marked active</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fees in current term</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{active?.feeStructures ?? 0}</p>
          <p className="mt-1 text-xs text-slate-500">Fee structures configured</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Outstanding balance</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{naira(active?.outstanding ?? 0)}</p>
          <p className="mt-1 text-xs text-slate-600">Unpaid in the current term</p>
        </div>
      </section>

      <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3 text-sm leading-6 text-blue-950">
        <strong>Important:</strong> Money owed from earlier terms is not moved or changed. Old invoices remain open and continue to appear in Fee Clearance and parent balances. Creating invoices is a separate, review-first step.
      </div>

      <Card className="overflow-hidden border-slate-200 shadow-sm">
        <CardHeader className="border-b bg-slate-50/80 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-lg font-bold text-blue-800">01</div>
            <div>
              <CardTitle className="text-base sm:text-lg">Academic years & term dates</CardTitle>
              <CardDescription className="mt-1">Review existing dates, add a year or term, and explicitly choose the current term.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 p-4 sm:p-6">
          {data.years.length === 0 && <div className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">No academic year has been created yet. Add the first academic year below.</div>}
          {data.years.map((y) => (
            <div key={y.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h3 className="font-bold text-slate-950">{y.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">{y.startDate} — {y.endDate}</p>
                </div>
                {y.isActive && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">Current academic year</span>}
              </div>
              <div className="mt-3 space-y-3">
                {y.terms.length === 0 && <p className="text-sm text-muted-foreground">No terms added to this year yet.</p>}
                {y.terms.map((t) => {
                  const e = edits[t.id] ?? { startDate: t.startDate, endDate: t.endDate };
                  const dirty = e.startDate !== t.startDate || e.endDate !== t.endDate;
                  return (
                    <div key={t.id} className={`rounded-lg p-3 ${t.isActive ? "border border-emerald-200 bg-emerald-50/60" : "border border-slate-100 bg-slate-50/70"}`}>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{t.name}</span>
                          {t.isActive && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Current term</span>}
                        </div>
                        <span className="text-xs text-slate-500">{t.feeStructures} fee structures · {t.invoices} invoices · {t.exams} exams</span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto] lg:items-end">
                        <div className="space-y-1.5">
                          <Label className="text-xs text-slate-600">Term starts</Label>
                          <Input type="date" value={e.startDate} onChange={(ev) => setEdits({ ...edits, [t.id]: { ...e, startDate: ev.target.value } })} className="h-10 bg-white" />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs text-slate-600">Term ends</Label>
                          <Input type="date" value={e.endDate} onChange={(ev) => setEdits({ ...edits, [t.id]: { ...e, endDate: ev.target.value } })} className="h-10 bg-white" />
                        </div>
                        {dirty && <Button size="sm" disabled={busy} onClick={() => run(async () => { await saveTerm({ id: t.id, academicYearId: y.id, name: t.name, ...e }); setEdits((current) => { const next = { ...current }; delete next[t.id]; return next; }); return "Term dates saved."; })}>Save dates</Button>}
                        {!t.isActive && <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (confirm(`Make ${y.name} ${t.name} the current term? Clearance passes and report cards will use it by default.`)) run(async () => { await setActiveTerm(t.id); return `${y.name} ${t.name} is now the current term.`; }); }}>Make current</Button>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div>
                <h3 className="font-bold text-slate-950">Add an academic year</h3>
                <p className="mt-1 text-xs text-muted-foreground">Example: 2026/2027</p>
              </div>
              <div className="space-y-1.5"><Label>Academic year name</Label><Input placeholder="2026/2027" value={yearName} onChange={(e) => setYearName(e.target.value)} className="h-10" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label>Starts</Label><Input type="date" value={yearStart} onChange={(e) => setYearStart(e.target.value)} className="h-10" /></div>
                <div className="space-y-1.5"><Label>Ends</Label><Input type="date" value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} className="h-10" /></div>
              </div>
              <Button className="w-full bg-blue-800 hover:bg-blue-900 sm:w-auto" disabled={busy || !yearName.trim() || !yearStart || !yearEnd} onClick={() => run(async () => { await saveAcademicYear({ name: yearName, startDate: yearStart, endDate: yearEnd }); setYearName(""); setYearStart(""); setYearEnd(""); return "Academic year added."; })}>Add academic year</Button>
            </div>
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div>
                <h3 className="font-bold text-slate-950">Add a term</h3>
                <p className="mt-1 text-xs text-muted-foreground">Create a term under an existing academic year.</p>
              </div>
              <div className="space-y-1.5">
                <Label>Academic year</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={termYear} onChange={(e) => setTermYear(e.target.value)}>
                  <option value="">Choose academic year</option>
                  {data.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Term name</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={termName} onChange={(e) => setTermName(e.target.value)}>
                  {["1st Term", "2nd Term", "3rd Term"].map((n) => <option key={n}>{n}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label>Starts</Label><Input type="date" value={termStart} onChange={(e) => setTermStart(e.target.value)} className="h-10" /></div>
                <div className="space-y-1.5"><Label>Ends</Label><Input type="date" value={termEnd} onChange={(e) => setTermEnd(e.target.value)} className="h-10" /></div>
              </div>
              <Button className="w-full bg-blue-800 hover:bg-blue-900 sm:w-auto" disabled={busy || !termYear || !termStart || !termEnd} onClick={() => run(async () => { await saveTerm({ academicYearId: termYear, name: termName, startDate: termStart, endDate: termEnd }); setTermStart(""); setTermEnd(""); return "Term added."; })}>Add term</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden border-slate-200 shadow-sm">
        <CardHeader className="border-b bg-slate-50/80 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-lg font-bold text-amber-800">02</div>
            <div>
              <CardTitle className="text-base sm:text-lg">Carry forward fee structures</CardTitle>
              <CardDescription className="mt-1">Copy fee names, class assignments and amounts into another term. This does not create invoices.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Copy fees from</Label>
              <select className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={fromTerm} onChange={(e) => setFromTerm(e.target.value)}>
                <option value="">Choose source term</option>
                {termsWithFees.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.feeStructures} fees)</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Copy fees into</Label>
              <select className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={toTerm} onChange={(e) => setToTerm(e.target.value)}>
                <option value="">Choose destination term</option>
                {allTerms.filter((t) => t.id !== fromTerm).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Payment due date</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-11" />
            </div>
          </div>
          <div className="flex flex-col gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
            <p>Existing fees in the destination term are skipped to avoid duplicate fee structures. You can adjust amounts later on the Fees page.</p>
            <Button disabled={busy || !fromTerm || !toTerm || !dueDate} onClick={() => run(async () => { const r = await copyFeeStructures({ fromTermId: fromTerm, toTermId: toTerm, dueDate }); return `${r.created} fee structures copied${r.skipped ? `, ${r.skipped} already existed and were skipped` : ""}.`; })} className="shrink-0 bg-blue-800 hover:bg-blue-900">Copy fee structures</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden border-slate-200 shadow-sm">
        <CardHeader className="border-b bg-slate-50/80 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-lg font-bold text-emerald-800">03</div>
            <div>
              <CardTitle className="text-base sm:text-lg">Invoice preview & generation</CardTitle>
              <CardDescription className="mt-1">Preview the exact number and value of invoices before confirming creation.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="w-full space-y-1.5 sm:max-w-md">
              <Label>Term to preview</Label>
              <select className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={invTerm} onChange={(e) => { setInvTerm(e.target.value); setPreview(null); }}>
                <option value="">Choose a term</option>
                {allTerms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <Button variant="outline" disabled={busy || !invTerm} onClick={() => run(async () => { setPreview(await previewTermInvoices(invTerm)); return "Invoice preview is ready. No invoices have been created."; })}>Generate preview</Button>
          </div>

          {preview && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border bg-slate-50 p-3"><p className="text-xs text-slate-500">Invoices to create</p><p className="mt-1 text-xl font-bold tabular-nums">{preview.totalInvoices}</p></div>
                <div className="rounded-lg border bg-slate-50 p-3"><p className="text-xs text-slate-500">Total amount to bill</p><p className="mt-1 text-xl font-bold tabular-nums">{naira(preview.totalAmount)}</p></div>
                <div className="rounded-lg border bg-slate-50 p-3"><p className="text-xs text-slate-500">Fee structures reviewed</p><p className="mt-1 text-xl font-bold tabular-nums">{preview.rows.length}</p></div>
              </div>
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-3">Fee</th><th className="px-3 py-3">Class</th><th className="px-3 py-3 text-right">Amount</th><th className="px-3 py-3 text-right">Students</th><th className="px-3 py-3 text-right">Already billed</th><th className="px-3 py-3 text-right">To create</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.feeStructureId} className="border-t">
                        <td className="px-3 py-3 font-medium text-slate-900">{r.name}</td>
                        <td className="px-3 py-3">{r.className}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{naira(r.amount)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{r.needsClass ? "—" : r.students}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{r.alreadyInvoiced}</td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums">{r.needsClass ? <span className="text-amber-700">Set class first</span> : r.toCreate}</td>
                      </tr>
                    ))}
                    {preview.rows.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No fee structures are configured for this term.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-semibold text-amber-950">Review before creating invoices</p>
                <p className="mt-1 text-sm leading-5 text-amber-900">Students who already have an invoice for a fee are skipped. Fee structures without a class assignment are not billed. Please check the totals above before proceeding.</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Button disabled={busy || preview.totalInvoices === 0} onClick={() => { if (confirm(`Create ${preview.totalInvoices} invoices totalling ${naira(preview.totalAmount)}?`)) runInvoices(); }} className="bg-emerald-700 hover:bg-emerald-800">
                    Confirm & create {preview.totalInvoices} invoices
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => setPreview(null)}>Close preview</Button>
                </div>
              </div>
              {progress && <p role="status" className="text-sm font-medium text-blue-800">{progress}</p>}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

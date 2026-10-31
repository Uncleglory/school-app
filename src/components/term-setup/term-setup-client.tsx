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

const naira = (n: number) => "N" + Math.round(n).toLocaleString("en-NG");

export function TermSetupClient({ data }: { data: TermSetupData }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const allTerms = data.years.flatMap((y) => y.terms.map((t) => ({ ...t, label: `${y.name} ${t.name}`, yearId: y.id })));
  const active = allTerms.find((t) => t.isActive);

  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const msg = await fn();
      if (msg) setMessage(msg);
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  // ---- year / term forms
  const [yearName, setYearName] = useState("");
  const [yearStart, setYearStart] = useState("");
  const [yearEnd, setYearEnd] = useState("");
  const [termYear, setTermYear] = useState(data.years[0]?.id ?? "");
  const [termName, setTermName] = useState("1st Term");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [edits, setEdits] = useState<Record<string, { startDate: string; endDate: string }>>({});

  // ---- fees copy
  const termsWithFees = allTerms.filter((t) => t.feeStructures > 0);
  const [fromTerm, setFromTerm] = useState(termsWithFees[0]?.id ?? "");
  const [toTerm, setToTerm] = useState("");
  const [dueDate, setDueDate] = useState("");

  // ---- invoices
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
      {message && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{message}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</div>}

      <Card>
        <CardHeader>
          <CardTitle>Where you are now</CardTitle>
          <CardDescription>
            {active ? `Current term: ${active.label} (${active.startDate} to ${active.endDate}).` : "No term is marked as current."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <div>Active students: <b>{data.checklist.activeStudents}</b></div>
          <div>Fees set for current term: <b>{active?.feeStructures ?? 0}</b></div>
          <div>Invoices in current term: <b>{active?.invoices ?? 0}</b></div>
          <div>Exams in current term: <b>{active?.exams ?? 0}</b></div>
          <div>
            Classes with no subjects: <b>{data.checklist.classesWithoutSubjects}</b> of {data.checklist.classesTotal}
            {data.checklist.classesWithoutSubjects > 0 && <span className="text-muted-foreground"> (fix on the Subjects page)</span>}
          </div>
          <div>Unpaid in current term: <b>{naira(active?.outstanding ?? 0)}</b></div>
          <p className="text-muted-foreground sm:col-span-2">
            Money owed from earlier terms is not moved or changed. Those old invoices stay open and still show in Fee Clearance and parent balances.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>1. Years and terms</CardTitle>
          <CardDescription>Correct the dates, add the new year or term, then choose which term is current.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.years.map((y) => (
            <div key={y.id} className="rounded-md border p-3">
              <div className="font-semibold">{y.name} <span className="text-xs font-normal text-muted-foreground">{y.startDate} to {y.endDate}</span></div>
              <div className="mt-2 space-y-2">
                {y.terms.map((t) => {
                  const e = edits[t.id] ?? { startDate: t.startDate, endDate: t.endDate };
                  const dirty = e.startDate !== t.startDate || e.endDate !== t.endDate;
                  return (
                    <div key={t.id} className="flex flex-wrap items-end gap-2">
                      <div className="w-24 text-sm font-medium">{t.name}{t.isActive && <span className="ml-1 rounded bg-emerald-100 px-1 text-xs text-emerald-800">current</span>}</div>
                      <Input type="date" className="w-40" value={e.startDate} onChange={(ev) => setEdits({ ...edits, [t.id]: { ...e, startDate: ev.target.value } })} />
                      <Input type="date" className="w-40" value={e.endDate} onChange={(ev) => setEdits({ ...edits, [t.id]: { ...e, endDate: ev.target.value } })} />
                      {dirty && (
                        <Button size="sm" disabled={busy} onClick={() => run(async () => { await saveTerm({ id: t.id, academicYearId: y.id, name: t.name, ...e }); setEdits({ ...edits, [t.id]: undefined as never }); return "Dates saved."; })}>Save dates</Button>
                      )}
                      {!t.isActive && (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (confirm(`Make ${y.name} ${t.name} the current term? Clearance passes and report cards will use it by default.`)) run(async () => { await setActiveTerm(t.id); return `${y.name} ${t.name} is now the current term.`; }); }}>Make current</Button>
                      )}
                      <span className="text-xs text-muted-foreground">{t.feeStructures} fees, {t.invoices} invoices</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-md border p-3">
              <div className="text-sm font-semibold">Add an academic year</div>
              <Label>Name</Label>
              <Input placeholder="2026/2027" value={yearName} onChange={(e) => setYearName(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <div><Label>Starts</Label><Input type="date" value={yearStart} onChange={(e) => setYearStart(e.target.value)} /></div>
                <div><Label>Ends</Label><Input type="date" value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} /></div>
              </div>
              <Button size="sm" disabled={busy} onClick={() => run(async () => { await saveAcademicYear({ name: yearName, startDate: yearStart, endDate: yearEnd }); setYearName(""); return "Year added."; })}>Add year</Button>
            </div>
            <div className="space-y-2 rounded-md border p-3">
              <div className="text-sm font-semibold">Add a term</div>
              <Label>Year</Label>
              <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={termYear} onChange={(e) => setTermYear(e.target.value)}>
                {data.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
              <Label>Term name</Label>
              <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={termName} onChange={(e) => setTermName(e.target.value)}>
                {["1st Term", "2nd Term", "3rd Term"].map((n) => <option key={n}>{n}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>Starts</Label><Input type="date" value={termStart} onChange={(e) => setTermStart(e.target.value)} /></div>
                <div><Label>Ends</Label><Input type="date" value={termEnd} onChange={(e) => setTermEnd(e.target.value)} /></div>
              </div>
              <Button size="sm" disabled={busy || !termYear} onClick={() => run(async () => { await saveTerm({ academicYearId: termYear, name: termName, startDate: termStart, endDate: termEnd }); return "Term added."; })}>Add term</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Copy last term&apos;s fees</CardTitle>
          <CardDescription>Copies the fee list (names, classes, amounts) into the new term. No invoice is made. Adjust any amount afterwards on the Fees page.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div>
            <Label>Copy from</Label>
            <select className="h-10 rounded-md border bg-background px-2 text-sm" value={fromTerm} onChange={(e) => setFromTerm(e.target.value)}>
              {termsWithFees.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.feeStructures} fees)</option>)}
            </select>
          </div>
          <div>
            <Label>Copy into</Label>
            <select className="h-10 rounded-md border bg-background px-2 text-sm" value={toTerm} onChange={(e) => setToTerm(e.target.value)}>
              <option value="">Choose a term</option>
              {allTerms.filter((t) => t.id !== fromTerm).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <Label>Payment due date</Label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <Button disabled={busy || !fromTerm || !toTerm || !dueDate} onClick={() => run(async () => { const r = await copyFeeStructures({ fromTermId: fromTerm, toTermId: toTerm, dueDate }); return `${r.created} fees copied${r.skipped ? `, ${r.skipped} already there` : ""}.`; })}>Copy fees</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. Preview, then create invoices</CardTitle>
          <CardDescription>Shows exactly how many invoices would be made and the total billed. Students who already have an invoice for a fee are skipped. Unpaid invoices can be cleared from the Fees page if you need to undo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label>Term</Label>
              <select className="h-10 rounded-md border bg-background px-2 text-sm" value={invTerm} onChange={(e) => { setInvTerm(e.target.value); setPreview(null); }}>
                <option value="">Choose a term</option>
                {allTerms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <Button variant="outline" disabled={busy || !invTerm} onClick={() => run(async () => { setPreview(await previewTermInvoices(invTerm)); })}>Preview</Button>
          </div>

          {preview && (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-1 pr-3">Fee</th><th className="pr-3">Class</th><th className="pr-3">Amount</th><th className="pr-3">Students</th><th className="pr-3">Already billed</th><th>To create</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.feeStructureId} className="border-b">
                        <td className="py-1 pr-3">{r.name}</td>
                        <td className="pr-3">{r.className}</td>
                        <td className="pr-3">{naira(r.amount)}</td>
                        <td className="pr-3">{r.needsClass ? "-" : r.students}</td>
                        <td className="pr-3">{r.alreadyInvoiced}</td>
                        <td>{r.needsClass ? <span className="text-amber-700">Skipped: set a class on the Fees page</span> : r.toCreate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="text-sm">
                Total: <b>{preview.totalInvoices}</b> invoices, <b>{naira(preview.totalAmount)}</b> billed.
              </div>
              <Button disabled={busy || preview.totalInvoices === 0} onClick={() => { if (confirm(`Create ${preview.totalInvoices} invoices totalling ${naira(preview.totalAmount)}?`)) runInvoices(); }}>
                Create {preview.totalInvoices} invoices
              </Button>
              {progress && <div className="text-sm text-muted-foreground">{progress}</div>}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

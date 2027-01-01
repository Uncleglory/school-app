"use client";

import { useMemo, useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";
import {
  examPaymentBreakdown,
  regStatus,
  totalPaid,
  WAEC_NECO_TOTAL_FEE,
  type ExamRegRow,
} from "@/lib/exam-payments";
import {
  addExamClass,
  addExamRegistration,
  deleteExamRegistration,
  saveExamRegistration,
} from "@/server/actions/exam-payments";

type StudentOpt = { id: string; name: string; admissionNo: string; className: string };

const STATUS_STYLE = {
  PAID: "bg-emerald-100 text-emerald-700",
  PART: "bg-amber-100 text-amber-700",
  UNPAID: "bg-red-100 text-red-700",
} as const;
const STATUS_LABEL = { PAID: "Fully paid", PART: "Part paid", UNPAID: "Not paid" } as const;

function Row({ r, exam }: { r: ExamRegRow; exam: string }) {
  const [name, setName] = useState(r.candidateName.toUpperCase());
  const [examNumber, setExamNumber] = useState(r.examNumber ?? "");
  const [due, setDue] = useState(String(r.amountDue || ""));
  const [p1, setP1] = useState(String(r.paid1 || ""));
  const [p2, setP2] = useState(String(r.paid2 || ""));
  const [p3, setP3] = useState(String(r.paid3 || ""));
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const live: ExamRegRow = {
    ...r,
    amountDue: Number(due) || 0,
    paid1: Number(p1) || 0,
    paid2: Number(p2) || 0,
    paid3: Number(p3) || 0,
  };
  const paid = totalPaid(live);
  const balance = Math.max(live.amountDue - paid, 0);
  const st = regStatus(live);
  const breakdown = examPaymentBreakdown(exam, live.amountDue, paid);

  const save = () =>
    start(async () => {
      const res = await saveExamRegistration({
        id: r.id,
        candidateName: name,
        examNumber,
        amountDue: live.amountDue,
        paid1: live.paid1,
        paid2: live.paid2,
        paid3: live.paid3,
      });
      setMsg(res.error ?? "Saved");
      setTimeout(() => setMsg(""), 2500);
    });

  const remove = () => {
    if (!confirm(`Remove ${name.trim() || r.candidateName} from this list?`)) return;
    start(async () => {
      const res = await deleteExamRegistration(r.id);
      if (res.error) {
        setMsg(res.error);
        return;
      }
      setMsg("Candidate removed");
    });
  };

  const num = "h-8 w-16 px-1 text-right text-xs sm:h-9 sm:w-24 sm:px-2 sm:text-sm";
  return (
    <tr className="border-b align-middle">
      <td className="py-2 pr-3">
        <Input
          className="h-9 w-48 px-2 font-medium"
          value={name}
          onChange={(e) => setName(e.target.value.toUpperCase())}
          placeholder="Candidate name"
        />
        <div className="mt-1 text-xs text-muted-foreground">{r.className ?? ""}</div>
      </td>
      <td className="py-1 pr-1">
        <Input className="h-9 w-28 px-2" value={examNumber} onChange={(e) => setExamNumber(e.target.value)} placeholder="Exam no." />
      </td>
      <td className="py-2 pr-2">
        {(exam === "WAEC" || exam === "NECO") ? ( <div className="flex h-8 w-16 items-center justify-end rounded-md border bg-muted px-1 text-[10px] font-semibold sm:h-9 sm:w-24 sm:px-2 sm:text-sm">{formatCurrency(WAEC_NECO_TOTAL_FEE)}</div> ) : ( <Input className={num} inputMode="decimal" value={due} onChange={(e) => setDue(e.target.value)} placeholder="0" /> )}
        {(exam === "WAEC" || exam === "NECO") && (
          <div className="mt-1 min-w-36 text-[10px] leading-4 text-muted-foreground">
            Exam: {formatCurrency(breakdown.examFeeDue)} · Logistics: {formatCurrency(breakdown.logisticsDue)}
          </div>
        )}
      </td>
      <td className="py-2 pr-2">
        <Input className={num} inputMode="decimal" value={p1} onChange={(e) => setP1(e.target.value)} placeholder="0" />
      </td>
      <td className="py-2 pr-2">
        <Input className={num} inputMode="decimal" value={p2} onChange={(e) => setP2(e.target.value)} placeholder="0" />
      </td>
      <td className="py-2 pr-2">
        <Input className={num} inputMode="decimal" value={p3} onChange={(e) => setP3(e.target.value)} placeholder="0" />
      </td>
      <td className="whitespace-nowrap py-1 pr-1 text-right text-[10px] sm:py-2 sm:pr-3 sm:text-sm">{formatCurrency(paid)}</td>
      <td className="py-2 pr-3 text-right">{formatCurrency(balance)}</td>
      <td className="py-2 pr-3">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[st]}`}>{STATUS_LABEL[st]}</span>
      </td>
      <td className="py-1 print:hidden">
        <div className="flex items-center gap-1 sm:gap-2">
          <Button size="sm" onClick={save} disabled={pending}>
            {pending ? "…" : "Save"}
          </Button>
          <button type="button" onClick={remove} className="text-xs text-red-600 underline" disabled={pending}>
            Remove
          </button>
          {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
        </div>
      </td>
    </tr>
  );
}

export function ExamPaymentsClient({
  exam,
  examLabel,
  year,
  rows,
  students,
  classes,
}: {
  exam: string;
  examLabel: string;
  year: string;
  rows: ExamRegRow[];
  students: StudentOpt[];
  classes: { id: string; name: string }[];
}) {
  const isWaecNeco = exam === "WAEC" || exam === "NECO";
  const [query, setQuery] = useState("");
  const [studentId, setStudentId] = useState<string | null>(null);
  const [manualName, setManualName] = useState("");
  const [fee, setFee] = useState(isWaecNeco ? String(WAEC_NECO_TOTAL_FEE) : "");
  const [classId, setClassId] = useState("");
  const [classFee, setClassFee] = useState(isWaecNeco ? String(WAEC_NECO_TOTAL_FEE) : "");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const registered = useMemo(() => new Set(rows.map((r) => r.studentId).filter(Boolean)), [rows]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return students
      .filter((s) => !registered.has(s.id) && (s.name.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [query, students, registered]);
  const picked = students.find((s) => s.id === studentId);

  const totals = rows.reduce(
    (t, r) => {
      const paid = totalPaid(r);
      const breakdown = examPaymentBreakdown(exam, r.amountDue, paid);
      return {
        due: t.due + r.amountDue,
        paid: t.paid + paid,
        examFeeDue: t.examFeeDue + breakdown.examFeeDue,
        examFeePaid: t.examFeePaid + breakdown.examFeePaid,
        logisticsDue: t.logisticsDue + breakdown.logisticsDue,
        logisticsPaid: t.logisticsPaid + breakdown.logisticsPaid,
      };
    },
    { due: 0, paid: 0, examFeeDue: 0, examFeePaid: 0, logisticsDue: 0, logisticsPaid: 0 }
  );
  const fully = rows.filter((r) => regStatus(r) === "PAID").length;
  const partially = rows.filter((r) => regStatus(r) === "PART").length;
  const unpaid = rows.filter((r) => regStatus(r) === "UNPAID").length;
  const fullyPaidPct = rows.length > 0 ? (fully / rows.length) * 100 : 0;
  const examFeePct = totals.examFeeDue > 0
    ? Math.min(100, (totals.examFeePaid / totals.examFeeDue) * 100)
    : 0;

  const flash = (m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(""), 4000);
  };

  const addOne = () =>
    start(async () => {
      const res = await addExamRegistration({
        exam,
        year,
        studentId,
        candidateName: studentId ? undefined : manualName,
        amountDue: isWaecNeco ? WAEC_NECO_TOTAL_FEE : Number(fee) || 0,
      });
      if (res.error) return flash(res.error);
      setStudentId(null);
      setQuery("");
      setManualName("");
      flash("Candidate added");
    });

  const addWholeClass = () =>
    start(async () => {
      if (!classId) return flash("Pick a class first");
      const res = await addExamClass({ exam, year, classId, amountDue: isWaecNeco ? WAEC_NECO_TOTAL_FEE : Number(classFee) || 0 });
      flash(res.error ?? `${res.added} candidate(s) added`);
    });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {[
          { label: "Total candidates", value: String(rows.length), detail: "Registered for this examination", tone: "text-foreground" },
          { label: "Fully paid", value: String(fully), detail: `${fullyPaidPct.toFixed(1)}% of candidates · no balance`, tone: "text-emerald-700" },
          { label: "Partially paid", value: String(partially), detail: "Payment received · balance remains", tone: "text-amber-700" },
          { label: "Not paid", value: String(unpaid), detail: "No instalment recorded", tone: "text-red-700" },
          { label: "Total collected", value: formatCurrency(totals.paid), detail: "All recorded instalments", tone: "text-emerald-700" },
          { label: "Total outstanding", value: formatCurrency(Math.max(totals.due - totals.paid, 0)), detail: "Amount still to be collected", tone: "text-amber-700" },
        ].map(({ label, value, detail, tone }) => (
          <Card key={label}>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className={`mt-1 text-xl font-bold tabular-nums ${tone}`}>{value}</div>
              <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {isWaecNeco && (
        <Card className="overflow-hidden border-blue-200">
          <CardHeader className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-900 text-white">
            <CardTitle className="text-base">Fee composition and collection analysis</CardTitle>
            <p className="text-sm text-blue-100">
              The collection percentage below is calculated against the examination fee only. Logistics is tracked separately.
            </p>
          </CardHeader>
          <CardContent className="grid gap-5 p-4 sm:grid-cols-2">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">School examination fee</p>
                  <p className="mt-1 text-xl font-bold">{formatCurrency(totals.examFeeDue)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Collected</p>
                  <p className="font-bold text-emerald-700">{formatCurrency(totals.examFeePaid)}</p>
                </div>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${examFeePct}%` }} />
              </div>
              <p className="mt-2 text-sm font-semibold">{examFeePct.toFixed(1)}% of school examination fees collected</p>
              <p className="text-xs text-muted-foreground">Outstanding exam fee: {formatCurrency(Math.max(totals.examFeeDue - totals.examFeePaid, 0))}</p>
            </div>
            <div className="rounded-xl bg-amber-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Logistics — tracked separately</p>
              <p className="mt-1 text-xl font-bold text-amber-950">{formatCurrency(totals.logisticsDue)}</p>
              <p className="mt-1 text-sm text-amber-900">Collected: {formatCurrency(totals.logisticsPaid)}</p>
              <p className="text-xs text-amber-800">Outstanding logistics: {formatCurrency(Math.max(totals.logisticsDue - totals.logisticsPaid, 0))}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 print:hidden">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add a candidate to {examLabel} {year}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {picked ? (
              <div className="flex items-center justify-between rounded-md border p-2 text-sm">
                <span>
                  {picked.name.toUpperCase()} <span className="text-muted-foreground">({picked.className})</span>
                </span>
                <button type="button" className="text-xs underline" onClick={() => setStudentId(null)}>
                  change
                </button>
              </div>
            ) : (
              <>
                <Input placeholder="Search student name or admission no." value={query} onChange={(e) => setQuery(e.target.value)} />
                {matches.length > 0 && (
                  <div className="rounded-md border">
                    {matches.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className="block w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted"
                        onClick={() => {
                          setStudentId(s.id);
                          setQuery("");
                        }}
                      >
                        {s.name.toUpperCase()} <span className="text-muted-foreground">· {s.className}</span>
                      </button>
                    ))}
                  </div>
                )}
                <Input placeholder="…or type a name (not in the app)" value={manualName} onChange={(e) => setManualName(e.target.value.toUpperCase())} />
              </>
            )}
            {isWaecNeco ? (
              <div className="rounded-md border bg-muted/40 p-3 text-sm"><div className="flex justify-between"><span>Examination fee</span><strong>{formatCurrency(60000)}</strong></div><div className="flex justify-between"><span>Logistics</span><strong>{formatCurrency(20000)}</strong></div><div className="mt-2 flex justify-between border-t pt-2 text-base"><span>Total payable (fixed)</span><strong>{formatCurrency(WAEC_NECO_TOTAL_FEE)}</strong></div></div>
            ) : (
              <Input inputMode="decimal" placeholder="Total amount due (₦)" value={fee} onChange={(e) => setFee(e.target.value)} />
            )}
            
            <Button onClick={addOne} disabled={pending || (!studentId && !manualName.trim())}>
              Add candidate
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add a whole class at once</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
            >
              <option value="">Select class…</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {isWaecNeco ? (
              <div className="rounded-md border bg-muted/40 p-3 text-sm"><div className="flex justify-between"><span>Examination fee per candidate</span><strong>{formatCurrency(60000)}</strong></div><div className="flex justify-between"><span>Logistics per candidate</span><strong>{formatCurrency(20000)}</strong></div><div className="mt-2 flex justify-between border-t pt-2 text-base"><span>Total per candidate (fixed)</span><strong>{formatCurrency(WAEC_NECO_TOTAL_FEE)}</strong></div></div>
            ) : (
              <Input inputMode="decimal" placeholder="Total amount due per candidate (₦)" value={classFee} onChange={(e) => setClassFee(e.target.value)} />
            )}
            
            <Button onClick={addWholeClass} disabled={pending}>
              Add all students in class
            </Button>
          </CardContent>
        </Card>
      </div>

      {msg && <p className="text-sm font-medium">{msg}</p>}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">
            {examLabel} {year} — candidates and payments
          </CardTitle>
          <Button variant="outline" size="sm" className="print:hidden" onClick={() => window.print()}>
            Print list
          </Button>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No candidates yet. Add one above.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-[10px] sm:text-sm">
                <thead>
                  <tr className="border-b text-left text-[10px] text-muted-foreground sm:text-sm">
                    <th className="whitespace-nowrap py-1 pr-1 font-medium sm:py-2 sm:pr-3">Name</th>
                    <th className="whitespace-nowrap py-1 pr-1 font-medium sm:py-2 sm:pr-2">Exam no.</th>
                    <th className="py-2 pr-2 font-medium">Total due</th>
                    <th className="py-2 pr-2 font-medium">1st</th>
                    <th className="py-2 pr-2 font-medium">2nd</th>
                    <th className="py-2 pr-2 font-medium">3rd</th>
                    <th className="whitespace-nowrap py-1 pr-1 text-right font-medium sm:py-2 sm:pr-3">Paid</th>
                    <th className="py-2 pr-3 text-right font-medium">Balance</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 print:hidden" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Row key={`${r.id}|${r.candidateName}|${r.examNumber}|${r.paid1}|${r.paid2}|${r.paid3}|${r.amountDue}`} r={r} exam={exam} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

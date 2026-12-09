"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  getClassResultsGrid,
  saveClassScores,
} from "@/server/actions/exams";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PrintButton } from "@/components/print/print-button";
import { BookOpenCheck, ClipboardList, GraduationCap, Save, Search, Trophy, BarChart3 } from "lucide-react";
import { analyseBySubject, type ScoreAnalysis, type SubjectAnalysis } from "@/lib/result-analysis";

interface ExamOption {
  id: string;
  name: string;
  term: string | null;
  year: string | null;
  primaryExamId: string | null;
  secondaryExamId: string | null;
  lowerExamId: string | null;
  resultCount: number;
}

interface Grid {
  exam: { id: string; name: string };
  className: string;
  students: { id: string; name: string; admissionNo: string }[];
  subjects: { id: string; name: string }[];
  scores: Record<string, number>;
}

export function ClassResultsClient({
  exams,
  classes,
}: {
  exams: ExamOption[];
  classes: { id: string; name: string }[];
}) {
  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [savedValues, setSavedValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleLoad() {
    setMessage("");
    startTransition(async () => {
      try {
        const selectedExam = exams.find((exam) => exam.id === examId);
        const selectedClass = classes.find((klass) => klass.id === classId);
        if (!selectedExam || !selectedClass) throw new Error("Choose an examination session and class.");
        const className = selectedClass.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        const isPrimary = /^(primary|pry|basic)/.test(className);
        const isSecondary = /^(jss|js|sss|ss)/.test(className);
        const classExamId = isPrimary
          ? selectedExam.primaryExamId
          : isSecondary
            ? selectedExam.secondaryExamId
            : selectedExam.lowerExamId;
        if (!classExamId) throw new Error(`No examination register is configured for ${selectedClass.name} in this session.`);
        const data = await getClassResultsGrid(classExamId, classId);
        const initial: Record<string, string> = {};
        for (const [key, score] of Object.entries(data.scores)) initial[key] = String(score);
        setGrid(data);
        setValues(initial);
        setSavedValues(initial);
      } catch (err: any) {
        setGrid(null);
        setMessage(err?.message || "Could not load this class.");
      }
    });
  }

  function handleSave() {
    if (!grid) return;
    setMessage("");
    const entries: { studentId: string; subjectId: string; score: number }[] = [];
    for (const [key, raw] of Object.entries(values)) {
      if (raw.trim() === "") continue;
      const [studentId, subjectId] = key.split(":");
      entries.push({ studentId, subjectId, score: Number(raw) });
    }
    if (entries.length === 0) {
      setMessage("Type at least one score before saving.");
      return;
    }
    startTransition(async () => {
      try {
        const res = await saveClassScores({ examId: grid.exam.id, entries });
        setSavedValues((previous) => {
          const next = { ...values };
          // The save action intentionally skips blank cells; keep the previous
          // saved value as the comparison baseline if an existing mark was cleared.
          for (const [key, saved] of Object.entries(previous)) {
            if ((values[key] ?? "").trim() === "" && saved.trim() !== "") next[key] = saved;
          }
          return next;
        });
        setMessage(`Saved ${res.saved} scores.`);
      } catch (err: any) {
        setMessage(err?.message || "Could not save. Please try again.");
      }
    });
  }

  const summary = useMemo(() => {
    if (!grid) return {} as Record<string, { total: number; count: number; avg: number; position: number }>;
    const rows = grid.students.map((s) => {
      let total = 0;
      let count = 0;
      for (const sub of grid.subjects) {
        const raw = values[`${s.id}:${sub.id}`];
        if (raw !== undefined && raw.trim() !== "" && Number.isFinite(Number(raw))) {
          total += Number(raw);
          count += 1;
        }
      }
      return { id: s.id, total, count, avg: count ? total / count : 0 };
    });
    const ranked = [...rows].sort((a, b) => b.total - a.total);
    const out: Record<string, { total: number; count: number; avg: number; position: number }> = {};
    ranked.forEach((r, i) => {
      const prev = ranked[i - 1];
      const position = i > 0 && prev && prev.total === r.total ? out[prev.id].position : i + 1;
      out[r.id] = { total: r.total, count: r.count, avg: r.avg, position };
    });
    return out;
  }, [grid, values]);

  const hasUnsavedChanges = useMemo(
    () => Object.keys(values).some((key) => values[key] !== savedValues[key]),
    [values, savedValues]
  );

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeave);
    return () => window.removeEventListener("beforeunload", warnBeforeLeave);
  }, [hasUnsavedChanges]);

  const enteredCount = useMemo(() => Object.values(values).filter((v) => v.trim() !== "").length, [values]);
  const possibleCount = grid ? grid.students.length * grid.subjects.length : 0;
  const visibleStudents = useMemo(() => {
    if (!grid) return [];
    const query = studentQuery.trim().toLowerCase();
    if (!query) return grid.students;
    return grid.students.filter((student) =>
      student.name.toLowerCase().includes(query) ||
      student.admissionNo.toLowerCase().includes(query)
    );
  }, [grid, studentQuery]);
  const completion = possibleCount ? Math.round((enteredCount / possibleCount) * 100) : 0;
  const topStudent = grid ? [...grid.students].sort((a, b) => (summary[b.id]?.total ?? 0) - (summary[a.id]?.total ?? 0))[0] : null;

  const performance = useMemo(() => {
    if (!grid) return null;
    return analyseBySubject(grid.subjects, grid.students, values);
  }, [grid, values]);

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[24px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-1/4 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-amber-200">
              <BookOpenCheck className="h-3.5 w-3.5" /> ACADEMIC PERFORMANCE
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Results Management</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/80">
              Enter, review and save class scores in one organised workspace. Student totals, averages and positions update as you work.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-4 py-3">
            <GraduationCap className="h-6 w-6 text-amber-200" />
            <div><p className="text-xs text-blue-100/70">Results workspace</p><p className="text-sm font-semibold">Glory Schools</p></div>
          </div>
        </div>
      </section>

      <Card className="overflow-hidden border-slate-200 shadow-sm print:hidden">
        <div className="border-b bg-slate-50/80 px-5 py-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900"><Search className="h-4 w-4 text-indigo-700" /> Select examination and class</div>
          <p className="mt-1 text-xs text-muted-foreground">Choose the examination and class whose scores you want to manage.</p>
        </div>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto] xl:items-end">
          <div className="space-y-1.5">
            <Label>Examination</Label>
            <select value={examId} onChange={(e) => setExamId(e.target.value)} className="flex h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100">
              <option value="">Choose an examination</option>
              {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}{ex.year ? ` · ${ex.year}` : ""} · ${ex.resultCount} saved scores</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Class</Label>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} className="flex h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100">
              <option value="">Choose a class</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <Button onClick={handleLoad} disabled={!examId || !classId || isPending} className="h-11 min-w-36 bg-indigo-700 hover:bg-indigo-800">
            {isPending ? "Loading class..." : "Open results"}
          </Button>
        </CardContent>
      </Card>

      {exams.length === 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 print:hidden">There is no examination yet. Create one on the Exams page first.</p>}
      {message && <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 print:hidden">{message}</p>}

      {grid && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Active score sheet</p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">{grid.className}</h2>
              <p className="text-sm text-muted-foreground">{grid.exam.name} · Scores are entered out of 100</p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button onClick={handleSave} disabled={isPending} className="bg-emerald-700 hover:bg-emerald-800"><Save className="mr-2 h-4 w-4" />{isPending ? "Saving..." : "Save scores"}</Button>
              <PrintButton />
            </div>
          </div>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="border-slate-200 shadow-sm"><CardContent className="flex items-center gap-3 p-4"><div className="rounded-xl bg-indigo-50 p-3 text-indigo-700"><GraduationCap className="h-5 w-5" /></div><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Students</p><p className="text-2xl font-bold text-slate-900">{grid.students.length}</p></div></CardContent></Card>
            <Card className="border-slate-200 shadow-sm"><CardContent className="flex items-center gap-3 p-4"><div className="rounded-xl bg-sky-50 p-3 text-sky-700"><BookOpenCheck className="h-5 w-5" /></div><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Subjects</p><p className="text-2xl font-bold text-slate-900">{grid.subjects.length}</p></div></CardContent></Card>
            <Card className="border-slate-200 shadow-sm"><CardContent className="flex items-center gap-3 p-4"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><ClipboardList className="h-5 w-5" /></div><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Scores entered</p><p className="text-2xl font-bold text-slate-900">{enteredCount}<span className="ml-1 text-sm font-medium text-muted-foreground">/ {possibleCount}</span></p></div></CardContent></Card>
            <Card className="border-slate-200 shadow-sm"><CardContent className="p-4"><div className="flex items-center justify-between"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Entry progress</p><span className="text-lg font-bold text-indigo-700">{completion}%</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${completion}%` }} /></div><p className="mt-2 text-xs text-muted-foreground">Based on student-subject score cells</p></CardContent></Card>
          </section>

          {topStudent && grid.students.length > 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
              <div className="rounded-full bg-amber-100 p-2 text-amber-800"><Trophy className="h-5 w-5" /></div>
              <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Current highest total</p><p className="truncate text-sm font-semibold text-slate-900">{topStudent.name}</p></div>
              <div className="ml-auto text-right"><p className="text-lg font-bold tabular-nums text-amber-900">{summary[topStudent.id]?.total ?? 0}</p><p className="text-[11px] text-amber-800">Total marks</p></div>
            </div>
          )}

          {performance && performance.overall.entered > 0 && (
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-700">
                    <BarChart3 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Performance analysis</h3>
                    <p className="text-xs text-muted-foreground">
                      Updates live as you enter scores. Bands: F9 ({'<40'}) · Pass (40–49) · Credit (50–59) · B3 (60–79) · B2 (80–89) · A1 (90–100).
                    </p>
                  </div>
                </div>
                {performance.overall.average !== null && (
                  <div className="text-right">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Class average</p>
                    <p className="text-2xl font-bold tabular-nums text-slate-900">{performance.overall.average}</p>
                  </div>
                )}
              </div>

              <OverallSnapshot analysis={performance.overall} />

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">By subject</p>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {performance.bySubject.map((sub) => (
                    <SubjectPerformanceCard key={sub.subjectId} subject={sub} />
                  ))}
                </div>
              </div>
            </section>
          )}

          <Card className="overflow-hidden border-slate-200 shadow-sm">
            <div className="flex flex-col gap-1 border-b bg-slate-50/80 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div><h3 className="font-semibold text-slate-900">Class score register</h3><p className="text-xs text-muted-foreground">Enter a score from 0 to 100. Leave a cell empty if the student did not write that subject.</p></div>
              <span className="text-xs font-medium text-slate-500">{grid.students.length} student{grid.students.length === 1 ? "" : "s"} · {grid.subjects.length} subject{grid.subjects.length === 1 ? "" : "s"}</span>
            </div>
            {grid.students.length === 0 ? <p className="p-6 text-sm text-muted-foreground">There are no active students in this class.</p> : (
              <>
              <div className="border-b bg-white p-3">
                <label className="relative block max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} placeholder="Find a student by name or admission number" aria-label="Find a student by name or admission number" className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
                </label>
                <p className="mt-1.5 text-xs text-muted-foreground">Showing {visibleStudents.length} of {grid.students.length} students. Search only filters the register; it does not change saved scores.</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-indigo-50/70 px-3 py-2 text-[11px] text-indigo-900">
                <span className="font-semibold">Compact result grid · student names stay fixed while subjects glide sideways</span>
                <span className="text-indigo-700">Swipe horizontally to see more subjects</span>
              </div>
              <div className="max-h-[72vh] overflow-auto overscroll-contain print:max-h-none print:overflow-visible">
                <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
                  <thead><tr className="text-left text-[10px] font-bold uppercase tracking-wide text-slate-600"><th className="sticky left-0 top-0 z-40 w-8 min-w-8 border-b border-slate-200 bg-slate-100 px-1.5 py-2 text-center">#</th><th className="sticky left-8 top-0 z-40 w-40 min-w-40 border-b border-slate-200 bg-slate-100 px-2 py-2">Student</th>{grid.subjects.map((sub) => <th key={sub.id} title={sub.name} className="sticky top-0 z-30 w-16 min-w-16 max-w-16 border-b border-slate-200 bg-slate-100 px-1 py-2 text-center"><span className="block truncate">{sub.name}</span></th>)}<th className="sticky top-0 z-30 min-w-16 border-b border-slate-200 bg-slate-100 px-1 py-2 text-center">Total</th><th className="sticky top-0 z-30 min-w-16 border-b border-slate-200 bg-slate-100 px-1 py-2 text-center">Avg.</th><th className="sticky top-0 z-30 min-w-14 border-b border-slate-200 bg-slate-100 px-1 py-2 text-center">Pos.</th><th className="sticky top-0 z-30 border-b border-slate-200 bg-slate-100 px-2 py-2 print:hidden"></th></tr></thead>
                  <tbody>
                    {visibleStudents.map((s, i) => {
                      const sum = summary[s.id];
                      return <tr key={s.id} className="border-b border-slate-100 transition-colors hover:bg-indigo-50/30 last:border-0">
                        <td className="sticky left-0 z-20 w-8 min-w-8 border-b border-slate-100 bg-white px-1.5 py-1.5 text-center text-[10px] text-slate-500">{i + 1}</td>
                        <td className="sticky left-8 z-20 w-40 min-w-40 border-b border-slate-100 bg-white px-2 py-1.5"><p className="truncate font-semibold text-slate-900" title={s.name}>{s.name}</p><p className="truncate text-[10px] text-muted-foreground">{s.admissionNo}</p></td>
                        {grid.subjects.map((sub, subjectIndex) => {
                          const key = `${s.id}:${sub.id}`;
                          return <td key={sub.id} className="border-b border-slate-100 px-1 py-1 text-center"><input data-score-cell={`${i}:${subjectIndex}`} type="number" min={0} max={100} step="0.01" inputMode="decimal" value={values[key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); const nextRow = event.shiftKey ? i - 1 : i + 1; const next = event.currentTarget.closest("table")?.querySelector<HTMLInputElement>(`[data-score-cell="${nextRow}:${subjectIndex}"]`); next?.focus(); next?.select(); } }} aria-label={`${s.name} - ${sub.name} score`} className="h-8 w-14 rounded-md border border-slate-200 bg-white px-0.5 text-center text-xs tabular-nums outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 print:border-0" /></td>;
                        })}
                        <td className="px-2 py-2.5 text-center font-semibold tabular-nums text-slate-900">{sum && sum.count ? Math.round(sum.total * 100) / 100 : "—"}</td>
                        <td className="px-2 py-2.5 text-center tabular-nums text-slate-700">{sum && sum.count ? Math.round(sum.avg * 10) / 10 : "—"}</td>
                        <td className="px-2 py-2.5 text-center"><span className="inline-flex min-w-8 justify-center rounded-full bg-indigo-50 px-2 py-1 text-xs font-bold text-indigo-800">{sum && sum.count ? sum.position : "—"}</span></td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right print:hidden"><Link href={`/dashboard/exams/report-card?studentId=${s.id}&examId=${grid.exam.id}`} className="text-xs font-semibold text-indigo-700 hover:underline">Report card</Link></td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
              {visibleStudents.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No student matches that search.</p>}
              </>
            )}
            <div className="flex flex-col gap-2 border-t bg-slate-50/70 px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>{hasUnsavedChanges ? "Unsaved changes. Emptying a saved cell does not delete its stored mark." : "All changes saved."}</span>
              <span>Current entry: {enteredCount} of {possibleCount} score cells</span>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function OverallSnapshot({ analysis }: { analysis: ScoreAnalysis }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatPill
        label="Failure rate (F9)"
        value={`${analysis.failurePercent}%`}
        hint={`${analysis.bands.find((b) => b.id === "F9")?.count ?? 0} of ${analysis.entered}`}
        tone={analysis.failurePercent >= 40 ? "danger" : analysis.failurePercent >= 20 ? "warn" : "ok"}
      />
      <StatPill
        label="Pass and above (≥40)"
        value={`${analysis.passAndAbovePercent}%`}
        hint="Students who scored 40+"
        tone={analysis.passAndAbovePercent >= 70 ? "ok" : analysis.passAndAbovePercent >= 50 ? "warn" : "danger"}
      />
      <StatPill
        label="Credit and above (≥50)"
        value={`${analysis.creditAndAbovePercent}%`}
        hint="Stronger pass band"
        tone={analysis.creditAndAbovePercent >= 50 ? "ok" : "neutral"}
      />
      <StatPill
        label="B3 and above (≥60)"
        value={`${analysis.b3AndAbovePercent}%`}
        hint="Good to excellent"
        tone={analysis.b3AndAbovePercent >= 40 ? "ok" : "neutral"}
      />
      <div className="sm:col-span-2 lg:col-span-4">
        <BandStrip analysis={analysis} />
      </div>
    </div>
  );
}

function SubjectPerformanceCard({ subject }: { subject: SubjectAnalysis }) {
  if (subject.entered === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4">
        <p className="font-semibold text-slate-900">{subject.subjectName}</p>
        <p className="mt-1 text-xs text-muted-foreground">No scores entered yet</p>
      </div>
    );
  }
  const failTone =
    subject.failurePercent >= 40 ? "text-red-700" : subject.failurePercent >= 20 ? "text-orange-700" : "text-emerald-700";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{subject.subjectName}</p>
          <p className="text-xs text-muted-foreground">
            {subject.entered} score{subject.entered === 1 ? "" : "s"}
            {subject.average !== null ? ` · avg ${subject.average}` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className={`text-lg font-bold tabular-nums ${failTone}`}>{subject.failurePercent}%</p>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">F9</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <MiniChip label="≥40" value={`${subject.passAndAbovePercent}%`} className="bg-emerald-50 text-emerald-800 border-emerald-200" />
        <MiniChip label="≥50" value={`${subject.creditAndAbovePercent}%`} className="bg-sky-50 text-sky-800 border-sky-200" />
        <MiniChip label="≥60" value={`${subject.b3AndAbovePercent}%`} className="bg-indigo-50 text-indigo-800 border-indigo-200" />
      </div>
      <BandStrip analysis={subject} compact />
    </div>
  );
}

function BandStrip({ analysis, compact = false }: { analysis: ScoreAnalysis; compact?: boolean }) {
  if (!analysis.entered) return null;
  return (
    <div className={compact ? "mt-3 space-y-1.5" : "space-y-2"}>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        {analysis.bands.map((b) =>
          b.count > 0 ? (
            <div
              key={b.id}
              className={`${b.bar} transition-all`}
              style={{ width: `${b.percent}%` }}
              title={`${b.shortLabel}: ${b.count} (${b.percent}%)`}
            />
          ) : null
        )}
      </div>
      <div className={`flex flex-wrap gap-x-3 gap-y-1 ${compact ? "text-[10px]" : "text-xs"}`}>
        {analysis.bands.map((b) => (
          <span key={b.id} className={`inline-flex items-center gap-1 ${b.count ? b.color : "text-slate-400"}`}>
            <span className={`inline-block h-2 w-2 rounded-full ${b.bar}`} />
            {b.shortLabel} {b.count} ({b.percent}%)
          </span>
        ))}
      </div>
    </div>
  );
}

function StatPill({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  tone: "ok" | "warn" | "danger" | "neutral";
}) {
  const tones = {
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    danger: "border-red-200 bg-red-50 text-red-900",
    neutral: "border-slate-200 bg-slate-50 text-slate-900",
  } as const;
  return (
    <div className={`rounded-xl border p-3 ${tones[tone]}`}>
      <p className="text-[11px] font-medium uppercase tracking-wide opacity-80">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      <p className="mt-0.5 text-[11px] opacity-70">{hint}</p>
    </div>
  );
}

function MiniChip({ label, value, className }: { label: string; value: string; className: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${className}`}>
      <span className="opacity-70">{label}</span>
      <span className="tabular-nums">{value}</span>
    </span>
  );
}

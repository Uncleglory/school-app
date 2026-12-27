"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { getClassResultsGrid, saveClassScores } from "@/server/actions/exams";
import { analyseBySubject } from "@/lib/result-analysis";
import { BookOpenCheck, Save, Search, BarChart3, GraduationCap, Printer } from "lucide-react";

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
interface SchoolClass { id: string; name: string }
interface Grid {
  exam: { id: string; name: string };
  className: string;
  students: { id: string; name: string; admissionNo: string }[];
  subjects: { id: string; name: string }[];
  scores: Record<string, number>;
}
interface ClassEntry {
  classId: string;
  className: string;
  grid: Grid | null;
  values: Record<string, string>;
  savedValues: Record<string, string>;
  error?: string;
}
const sectionOrder = (name: string) => {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/^(ss|sss|senior)/.test(n)) return 0;
  if (/^(jss|js|junior)/.test(n)) return 1;
  if (/^(primary|pry|basic)/.test(n)) return 2;
  return 3;
};
const classNumber = (name: string) => Number(name.match(/\d+/)?.[0] ?? 0);
const lowerOrder = (name: string) => {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (n.includes("creche")) return 0;
  if (n.startsWith("kg")) return 1 + classNumber(name);
  if (n.startsWith("nursery") || n.startsWith("nusery")) return 3 + classNumber(name);
  return 20 + classNumber(name);
};
function examForClass(exam: ExamOption, name: string) {
  const section = sectionOrder(name);
  return section === 0 || section === 1
    ? exam.secondaryExamId
    : section === 2
      ? exam.primaryExamId
      : exam.lowerExamId;
}
function classSort(a: SchoolClass, b: SchoolClass) {
  const sa = sectionOrder(a.name), sb = sectionOrder(b.name);
  if (sa !== sb) return sa - sb;
  if (sa === 3) return lowerOrder(a.name) - lowerOrder(b.name) || a.name.localeCompare(b.name);
  return classNumber(a.name) - classNumber(b.name) || a.name.localeCompare(b.name);
}
function scoreSummary(grid: Grid, values: Record<string, string>) {
  const rows = grid.students.map((student) => {
    const marks = grid.subjects.flatMap((subject) => {
      const raw = values[`${student.id}:${subject.id}`];
      return raw !== undefined && raw.trim() !== "" && Number.isFinite(Number(raw)) ? [Number(raw)] : [];
    });
    return { student, total: marks.reduce((sum, value) => sum + value, 0), count: marks.length, average: marks.length ? marks.reduce((sum, value) => sum + value, 0) / marks.length : 0 };
  });
  const ranked = [...rows].sort((a, b) => b.total - a.total);
  const positions: Record<string, number> = {};
  ranked.forEach((row, index) => { positions[row.student.id] = index > 0 && ranked[index - 1].total === row.total ? positions[ranked[index - 1].student.id] : index + 1; });
  return { rows, positions };
}

export function AutomaticClassResultsClient({ exams, classes }: { exams: ExamOption[]; classes: SchoolClass[] }) {
  const [sessionId, setSessionId] = useState((exams.find((item) => item.resultCount > 0) ?? exams[0])?.id ?? "");
  const activeExam = exams.find((item) => item.id === sessionId) ?? null;
  const orderedClasses = useMemo(() => [...classes].sort(classSort), [classes]);
  const [entries, setEntries] = useState<ClassEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [printTarget, setPrintTarget] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!printTarget) return;
    const finishPrint = () => setPrintTarget(null);
    window.addEventListener("afterprint", finishPrint);
    const timer = window.setTimeout(() => window.print(), 250);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", finishPrint);
    };
  }, [printTarget]);

  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      setLoading(true);
      setMessage("");
      if (!activeExam) {
        setEntries([]);
        setLoading(false);
        return;
      }
      const loaded = await Promise.all(orderedClasses.map(async (klass): Promise<ClassEntry> => {
        const registerId = examForClass(activeExam, klass.name);
        if (!registerId) return { classId: klass.id, className: klass.name, grid: null, values: {}, savedValues: {}, error: "No examination register is configured for this class in the current session." };
        try {
          const grid = await getClassResultsGrid(registerId, klass.id);
          const values: Record<string, string> = {};
          for (const [key, score] of Object.entries(grid.scores)) values[key] = String(score);
          return { classId: klass.id, className: klass.name, grid, values, savedValues: values };
        } catch (error) {
          return { classId: klass.id, className: klass.name, grid: null, values: {}, savedValues: {}, error: error instanceof Error ? error.message : "Could not load this class." };
        }
      }));
      if (!cancelled) {
        setEntries(loaded);
        setLoading(false);
      }
    }
    void loadAll();
    return () => { cancelled = true; };
  }, [activeExam?.id, orderedClasses]);

  const hasUnsavedChanges = useMemo(() => entries.some((entry) =>
    Object.keys(entry.values).some((key) => entry.values[key] !== entry.savedValues[key])
  ), [entries]);
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);

  const updateScore = useCallback((classId: string, key: string, value: string) => {
    setEntries((current) => current.map((entry) => entry.classId === classId ? { ...entry, values: { ...entry.values, [key]: value } } : entry));
  }, []);

  function saveEntry(classId: string) {
    const entry = entries.find((item) => item.classId === classId);
    if (!entry?.grid) return;
    const changed = Object.entries(entry.values).filter(([key, value]) => value.trim() !== "" && value !== entry.savedValues[key]);
    if (!changed.length) {
      setMessage(`${entry.className}: there are no new non-empty scores to save.`);
      return;
    }
    const entriesToSave = changed.map(([key, raw]) => {
      const [studentId, subjectId] = key.split(":");
      return { studentId, subjectId, score: Number(raw) };
    });
    startTransition(async () => {
      try {
        const result = await saveClassScores({ examId: entry.grid!.exam.id, entries: entriesToSave });
        setEntries((current) => current.map((item) => {
          if (item.classId !== classId) return item;
          // Only acknowledge the exact values sent in this request. If the user
          // edits a cell while saving, its newer value remains visibly unsaved.
          const savedValues = { ...item.savedValues };
          for (const [key, raw] of changed) savedValues[key] = raw;
          return { ...item, savedValues };
        }));
        setMessage(`${entry.className}: saved ${result.saved} score(s).`);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : `Could not save ${entry.className}.`);
      }
    });
  }

  const visibleEntries = useMemo(() => {
    const term = printTarget ? "" : query.trim().toLowerCase();
    const filtered = !term ? entries : entries.map((entry) => entry.grid ? {
      ...entry,
      grid: { ...entry.grid, students: entry.grid.students.filter((student) => student.name.toLowerCase().includes(term) || student.admissionNo.toLowerCase().includes(term)) },
    } : entry);
    return printTarget && printTarget !== "all"
      ? filtered.filter((entry) => entry.classId === printTarget)
      : filtered;
  }, [entries, query, printTarget]);

  const analysis = useMemo(() => entries.filter((entry) => entry.grid && (!printTarget || printTarget === "all" || entry.classId === printTarget)).map((entry) => ({
    className: entry.className,
    result: analyseBySubject(entry.grid!.subjects, entry.grid!.students, entry.values),
  })), [entries, printTarget]);

  return (
    <div className="space-y-6 automatic-results-print-root" data-print-target={printTarget ?? "all"}>
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7 print:hidden">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[24px] border-white/5" />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1 text-xs font-semibold text-amber-200"><BookOpenCheck className="h-3.5 w-3.5" /> AUTOMATIC SCHOOL RESULT REGISTER</div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Academic Results</h1>
            <p className="mt-2 text-sm text-blue-100/80">All classes in one continuous register. Enter marks class by class; analysis follows after the final class.</p>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3">
            <p className="text-xs text-blue-100/70">Term shown</p>
            {activeExam ? <select aria-label="Result term" value={sessionId} className="mt-1 rounded-md bg-white px-2 py-1.5 text-sm font-semibold text-slate-900" onChange={(event) => {
              if (hasUnsavedChanges && !window.confirm("You have unsaved scores. Change term and lose them?")) return;
              setEntries([]); setLoading(true); setSessionId(event.target.value);
            }}>{exams.map((item) => <option key={item.id} value={item.id}>{`${item.year ?? ""} ${item.term ?? item.name}${item.resultCount ? "" : " (no marks yet)"}`}</option>)}</select> : <p className="font-semibold">No examination session</p>}
          </div>
        </div>
      </section>

      {!activeExam && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">There is no examination session yet. Create the current examination first.</p>}
      {activeExam && <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><GraduationCap className="h-5 w-5 text-indigo-700" /> {orderedClasses.length} classes · Senior → Junior → Primary → Lower</div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row"><label className="relative block w-full sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a student across all classes" className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-indigo-500" /></label><button type="button" onClick={() => setPrintTarget("all")} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-800"><Printer className="h-4 w-4" /> Print all classes</button></div>
      </div>}
      {activeExam && !loading && <div className="hidden print:block print:mb-4 print:text-center"><h1 className="text-xl font-extrabold tracking-wide text-slate-950">GLORY SCHOOLS</h1><p className="mt-1 text-xs font-semibold tracking-wider text-slate-700">ACADEMIC RESULTS REGISTER</p><p className="mt-1 text-[10px] text-slate-600">Oba Olaosebikan Street, Okuku, Osun State, Nigeria</p><p className="mt-1 text-xs text-slate-600">{activeExam.year ?? ""}{activeExam.year && activeExam.term ? " · " : ""}{activeExam.term ?? activeExam.name}</p></div>}
      {loading && <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 print:hidden">Loading every class register for the current examination session…</div>}
      {message && <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 print:hidden">{message}</p>}

      {!loading && entries.length > 0 && (
        <>
          <div className="space-y-8">
            {[
              { title: "SENIOR SECONDARY", rank: 0 },
              { title: "JUNIOR SECONDARY", rank: 1 },
              { title: "PRIMARY", rank: 2 },
              { title: "LOWER CLASSES", rank: 3 },
            ].map((section) => {
              const sectionEntries = visibleEntries.filter((entry) => sectionOrder(entry.className) === section.rank);
              if (!sectionEntries.length) return null;
              return <section key={section.rank} className="space-y-4">
                <div className="flex items-center gap-3 border-b-2 border-indigo-200 pb-2"><span className="h-2 w-2 rounded-full bg-indigo-600" /><h2 className="text-sm font-extrabold tracking-wider text-indigo-950">{section.title}</h2><span className="text-xs text-slate-500">{sectionEntries.length} classes</span></div>
                <div className="space-y-5">
                  {sectionEntries.map((entry) => {
                    const source = entries.find((item) => item.classId === entry.classId)!;
                    const grid = source.grid;
                    if (!grid) return <div key={entry.classId} className="rounded-xl border border-amber-200 bg-amber-50 p-4"><h3 className="font-bold text-amber-950">{entry.className}</h3><p className="mt-1 text-sm text-amber-800">{entry.error}</p></div>;
                    const values = source.values;
                    const summary = scoreSummary(grid, values);
                    const studentRows = entry.grid!.students;
                    return <section key={entry.classId} id={`class-${entry.classId}`} className="automatic-result-class overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:overflow-visible print:rounded-none print:shadow-none">
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-3 text-white print:bg-white print:text-slate-950 print:border-b print:border-slate-500">
                        <div><h3 className="font-bold">{grid.className}</h3><p className="text-[11px] text-slate-300">{grid.students.length} students · {grid.subjects.length} subjects · {grid.exam.name}</p></div>
                        <div className="flex gap-2 print:hidden"><button type="button" onClick={() => setPrintTarget(entry.classId)} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"><Printer className="h-3.5 w-3.5" /> Print {grid.className}</button><button onClick={() => saveEntry(entry.classId)} disabled={isPending || !Object.keys(values).some((key) => values[key].trim() !== "" && values[key] !== source.savedValues[key])} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><Save className="h-3.5 w-3.5"/>{isPending ? "Saving…" : "Save class scores"}</button></div>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-b bg-indigo-50/70 px-3 py-2 text-[11px] text-indigo-900 print:hidden"><span className="font-semibold">Extra-compact score grid · names stay fixed</span><span>Swipe sideways to see subjects</span></div>
                      {grid.students.length === 0 ? <p className="p-5 text-sm text-slate-500">No active students in this class.</p> : <div className="max-h-[68vh] overflow-auto overscroll-contain">
                        <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
                          <thead><tr className="text-[10px] font-bold uppercase tracking-wide text-slate-600"><th className="sticky left-0 top-0 z-40 w-6 min-w-6 border-b bg-slate-100 px-1 py-1.5 text-center">#</th><th className="sticky left-8 top-0 z-40 w-32 min-w-32 border-b bg-slate-100 px-1.5 py-1.5 text-left">Student</th>{grid.subjects.map((subject) => <th key={subject.id} title={subject.name} className="sticky top-0 z-30 w-12 min-w-12 max-w-12 border-b bg-slate-100 px-0.5 py-1.5 text-center"><span className="block truncate">{subject.name}</span></th>)}<th className="sticky top-0 z-30 min-w-12 border-b bg-slate-100 px-0.5 py-1.5 text-center">Total</th><th className="sticky top-0 z-30 min-w-16 border-b bg-slate-100 px-1 py-2 text-center">Avg.</th><th className="sticky top-0 z-30 min-w-10 border-b bg-slate-100 px-0.5 py-1.5 text-center">Pos.</th><th className="sticky top-0 z-30 border-b bg-slate-100 px-2 py-2 print:hidden"></th></tr></thead>
                          <tbody>{studentRows.map((student, index) => { const row = summary.rows.find((item) => item.student.id === student.id); return <tr key={student.id} className="border-b border-slate-100 hover:bg-indigo-50/30"><td className="sticky left-0 z-20 w-6 min-w-6 border-b bg-white px-1 py-1 text-center text-[10px] text-slate-500">{index + 1}</td><td className="sticky left-6 z-20 w-32 min-w-32 border-b bg-white px-1.5 py-1"><p title={student.name} className="truncate text-[11px] font-semibold leading-tight text-slate-900">{student.name}</p><p title={student.admissionNo} className="truncate text-[9px] leading-tight text-slate-500">{student.admissionNo}</p></td>{grid.subjects.map((subject, subjectIndex) => { const key = `${student.id}:${subject.id}`; return <td key={subject.id} className="border-b px-0.5 py-0.5 text-center"><input data-score-cell={`${index}:${subjectIndex}`} type="number" min={0} max={100} step="0.01" inputMode="decimal" value={values[key] ?? ""} onChange={(event) => updateScore(entry.classId, key, event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); const nextRow = event.shiftKey ? index - 1 : index + 1; const next = event.currentTarget.closest("table")?.querySelector<HTMLInputElement>(`[data-score-cell="${nextRow}:${subjectIndex}"]`); next?.focus(); next?.select(); } }} aria-label={`${student.name} - ${subject.name} score`} className="h-7 w-10 rounded border border-slate-200 px-0 text-center text-[11px] tabular-nums outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"/></td>; })}<td className="px-2 py-2 text-center font-semibold tabular-nums">{row?.count ? Math.round(row.total * 100) / 100 : "—"}</td><td className="px-2 py-2 text-center tabular-nums">{row?.count ? Math.round(row.average * 10) / 10 : "—"}</td><td className="px-2 py-2 text-center"><span className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-bold text-indigo-800">{row?.count ? summary.positions[student.id] : "—"}</span></td><td className="whitespace-nowrap px-3 py-2 text-right print:hidden"><Link href={`/dashboard/exams/report-card?studentId=${student.id}&examId=${grid.exam.id}`} className="text-xs font-semibold text-indigo-700 hover:underline">Report card</Link></td></tr>; })}</tbody>
                        </table>
                      </div>}
                      <div className="flex flex-wrap justify-between gap-2 border-t bg-slate-50 px-4 py-2 text-[11px] text-slate-600 print:hidden"><span>{Object.values(values).filter((value) => value.trim() !== "").length} of {grid.students.length * grid.subjects.length} score cells entered</span><span>{Object.keys(values).some((key) => values[key] !== source.savedValues[key]) ? "Unsaved changes" : "All changes saved"}</span></div>
                    </section>;
                  })}
                </div>
              </section>;
            })}
          </div>

          <section className="space-y-4 border-t-4 border-amber-300 pt-6" id="academic-analysis">
            <div className="flex items-center gap-3 print:hidden"><BarChart3 className="h-6 w-6 text-indigo-700"/><div><h2 className="text-xl font-bold text-slate-950">Academic Analysis</h2><p className="text-sm text-slate-500">School-wide and class-by-class analysis appears after all student score registers.</p></div></div>
            {analysis.map(({ className, result }) => <div key={className} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="mb-3 font-bold text-slate-900">{className}</h3>
              <div className="mb-3 grid gap-2 sm:grid-cols-3"><div className="rounded-lg bg-indigo-50 p-3"><p className="text-[10px] uppercase text-indigo-700">Scores entered</p><p className="text-xl font-bold text-indigo-950">{result.overall.entered}</p></div><div className="rounded-lg bg-sky-50 p-3"><p className="text-[10px] uppercase text-sky-700">Class average</p><p className="text-xl font-bold text-sky-950">{result.overall.average ?? "—"}</p></div><div className="rounded-lg bg-emerald-50 p-3"><p className="text-[10px] uppercase text-emerald-700">Pass and above</p><p className="text-xl font-bold text-emerald-950">{result.overall.passAndAbovePercent}%</p></div></div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{result.bySubject.map((subject) => <div key={subject.subjectId} className="rounded-lg border border-slate-100 p-3"><p className="font-semibold text-slate-800">{subject.subjectName}</p><p className="mt-1 text-xs text-slate-500">Average: {subject.average ?? "—"} · Pass: {subject.passAndAbovePercent}% · F9: {subject.failurePercent}%</p></div>)}</div>
            </div>)}
          </section>
        </>
      )}
      {!loading && !entries.length && orderedClasses.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No classes are available for your account.</p>}
    </div>
  );
}

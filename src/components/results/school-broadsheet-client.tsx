"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { getSchoolBroadsheet } from "@/server/actions/broadsheet";
import { BarChart3, FileSpreadsheet, Printer, Search, Users, BookOpen, Trophy, RefreshCw } from "lucide-react";

type Score = { score: number; maxScore: number };
type Subject = { id: string; name: string };
type Student = { id: string; name: string; admissionNo: string };
type ClassRow = { id: string; name: string; students: Student[]; subjects: Subject[]; scores: Record<string, Score> };
type BandKey = "SENIOR" | "JUNIOR" | "PRIMARY";
type Data = Awaited<ReturnType<typeof getSchoolBroadsheet>>;

const tabs: { id: BandKey; label: string; short: string }[] = [
  { id: "SENIOR", label: "Senior Secondary", short: "SSS" },
  { id: "JUNIOR", label: "Junior Secondary", short: "JSS" },
  { id: "PRIMARY", label: "Primary & Early Years", short: "PRIMARY + LOWER" },
];

function isPrimaryClassName(name: string) {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return /^(?:primary|pry|basic)[1-5]/.test(value);
}

function subjectsForClasses(classes: ClassRow[]) {
  const subjects = new Map<string, Subject>();
  for (const klass of classes) for (const subject of klass.subjects) subjects.set(subject.id, subject);
  return Array.from(subjects.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function rank(values: { id: string; value: number }[]) {
  const sorted = [...values].sort((a, b) => b.value - a.value);
  const out: Record<string, number> = {};
  sorted.forEach((item, index) => {
    out[item.id] = index > 0 && sorted[index - 1].value === item.value
      ? out[sorted[index - 1].id]
      : index + 1;
  });
  return out;
}

function gradeForPercent(value: number) {
  if (value >= 90) return "A1";
  if (value >= 80) return "B2";
  if (value >= 60) return "B3";
  if (value >= 50) return "Credit";
  if (value >= 40) return "Pass";
  return "F9";
}

function fmt(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function SchoolBroadsheetClient({
  sessions,
  initialData,
}: {
  sessions: { key: string; academicYearId: string; termId: string | null; label: string; resultCount: number; examCount: number }[];
  initialData: Data | null;
}) {
  const [data, setData] = useState<Data | null>(initialData);
  const [sessionKey, setSessionKey] = useState(initialData?.exam.sessionKey ?? sessions[0]?.key ?? "");
  const [activeBand, setActiveBand] = useState<BandKey>("SENIOR");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  function load() {
    if (!sessionKey) return;
    setMessage("");
    startTransition(async () => {
      try {
        const [academicYearId, rawTermId] = sessionKey.split("::");
        const next = await getSchoolBroadsheet(academicYearId, rawTermId === "none" ? null : rawTermId);
        setData(next);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not load the school broadsheet.");
      }
    });
  }

  const band = data?.bands[activeBand];
  const visibleClasses = useMemo(() => {
    if (!band) return [];
    const term = query.trim().toLowerCase();
    if (!term) return band.classes;
    return band.classes.map((klass) => ({
      ...klass,
      students: klass.students.filter((student) =>
        student.name.toLowerCase().includes(term) ||
        student.admissionNo.toLowerCase().includes(term)
      ),
    })).filter((klass) => klass.students.length > 0);
  }, [band, query]);

  const primaryClasses = visibleClasses.filter((klass) => isPrimaryClassName(klass.name));
  const earlyYearsClasses = visibleClasses.filter((klass) => !isPrimaryClassName(klass.name));
  const primarySubjects = band ? subjectsForClasses(band.classes.filter((klass) => isPrimaryClassName(klass.name))) : [];
  const earlyYearsSubjects = band ? subjectsForClasses(band.classes.filter((klass) => !isPrimaryClassName(klass.name))) : [];

  const totals = useMemo(() => {
    const classes = band?.classes ?? [];
    return {
      students: classes.reduce((sum, klass) => sum + klass.students.length, 0),
      subjects: band?.subjects.length ?? 0,
      entered: classes.reduce((sum, klass) => sum + Object.keys(klass.scores).length, 0),
    };
  }, [band]);

  function exportCsv() {
    if (!band || !data) return;
    const headers = ["Class", "Admission No.", "Student", ...band.subjects.flatMap((s) => [s.name, s.name + " Position"]), "Total", "Average %", "Grade", "Overall Position"];
    const rows: (string | number)[][] = [headers];
    for (const klass of band.classes) {
      const metrics = klass.students.map((student) => {
        const values = klass.subjects.flatMap((subject) => {
          const score = klass.scores[`${student.id}:${subject.id}`];
          return score ? [{ subjectId: subject.id, score: score.score, maxScore: score.maxScore, value: score.maxScore > 0 ? score.score / score.maxScore * 100 : 0 }] : [];
        });
        const total = values.reduce((sum, v) => sum + v.score, 0);
        const maxTotal = values.reduce((sum, v) => sum + v.maxScore, 0);
        const average = maxTotal ? total / maxTotal * 100 : null;
        return { student, values, average, total };
      });
      const overallRanks = rank(metrics.filter((m) => m.average !== null).map((m) => ({ id: m.student.id, value: m.average! })));
      const subjectRanks: Record<string, Record<string, number>> = {};
      for (const subject of klass.subjects) {
        subjectRanks[subject.id] = rank(metrics.flatMap((m) => {
          const score = klass.scores[`${m.student.id}:${subject.id}`];
          return score ? [{ id: m.student.id, value: score.score / score.maxScore * 100 }] : [];
        }));
      }
      for (const m of metrics) {
        const row: (string | number)[] = [klass.name, m.student.admissionNo, m.student.name];
        for (const subject of band.subjects) {
          const score = klass.scores[`${m.student.id}:${subject.id}`];
          row.push(score ? fmt(score.score) : "", score && subjectRanks[subject.id]?.[m.student.id] ? subjectRanks[subject.id][m.student.id] : "");
        }
        row.push(m.values.length ? fmt(m.total) : "", m.average === null ? "" : fmt(m.average), m.average === null ? "" : gradeForPercent(m.average), m.average === null ? "" : overallRanks[m.student.id] ?? "");
        rows.push(row);
      }
    }
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `glory-schools-${activeBand.toLowerCase()}-broadsheet.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-xl sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[24px] border-white/5" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold tracking-[0.18em] text-amber-300">GLORY SCHOOLS · ACADEMIC INTELLIGENCE</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Comprehensive Academic Broadsheet</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100/80">One examination, every class, every registered subject and every available student score.</p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3">
            <Trophy className="h-5 w-5 text-amber-200" />
            <div><p className="text-[11px] text-blue-100/70">School-wide view</p><p className="text-sm font-semibold">Live from Academic Results</p></div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-600">Examination session</label>
          <select value={sessionKey} onChange={(e) => setSessionKey(e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100">
            {sessions.map((item) => <option key={item.key} value={item.key}>{item.label} · {item.examCount} register{item.examCount === 1 ? "" : "s"} · {item.resultCount} scores</option>)}
          </select>
        </div>
        <button onClick={load} disabled={!sessionKey || isPending} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-700 px-5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-800 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${isPending ? "animate-spin" : ""}`} /> {isPending ? "Refreshing…" : "Load results"}
        </button>
      </section>

      {message && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{message}</p>}

      {data && band && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric icon={<Users className="h-5 w-5" />} label="Students" value={totals.students} />
            <Metric icon={<BookOpen className="h-5 w-5" />} label="Subjects in this section" value={totals.subjects} />
            <Metric icon={<BarChart3 className="h-5 w-5" />} label="Scores recorded" value={totals.entered} />
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="School sections">
            {tabs.map((tab) => (
              <button key={tab.id} role="tab" aria-selected={activeBand === tab.id} onClick={() => { setActiveBand(tab.id); setQuery(""); }} className={`rounded-xl border px-4 py-3 text-left transition ${activeBand === tab.id ? "border-indigo-700 bg-indigo-700 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:bg-indigo-50"}`}>
                <span className="block text-[10px] font-bold tracking-wider opacity-75">{tab.short}</span>
                <span className="text-sm font-semibold">{tab.label}</span>
              </button>
            ))}
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/80 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div><h2 className="text-lg font-bold text-slate-900">{band.label}</h2><p className="text-xs text-slate-500">{data.exam.name} · {data.exam.academicYear} · {data.exam.examCount} exam registers combined · {band.classes.length} classes · {band.subjects.length} subjects</p></div>
              <div className="flex flex-wrap gap-2 print:hidden">
                <label className="relative min-w-56 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search student or admission no." className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-indigo-500" />
                </label>
                <button onClick={exportCsv} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"><FileSpreadsheet className="h-4 w-4" /> Export CSV</button>
                <button onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"><Printer className="h-4 w-4" /> Print</button>
              </div>
            </div>

            <div className="space-y-6 p-2 sm:p-5">
              {activeBand === "PRIMARY" ? (
                <div className="space-y-8">
                  {primaryClasses.length > 0 && (
                    <section className="space-y-4">
                      <div className="border-b border-slate-200 pb-2">
                        <h3 className="text-base font-bold text-slate-900">Primary 1–5</h3>
                        <p className="text-xs text-slate-500">Primary-school subjects and scores</p>
                      </div>
                      <div className="space-y-6">{primaryClasses.map((klass) => <ClassBroadsheet key={klass.id} klass={klass} groupSubjects={primarySubjects} query={query} />)}</div>
                    </section>
                  )}
                  {earlyYearsClasses.length > 0 && (
                    <section className="space-y-4">
                      <div className="border-b border-slate-200 pb-2">
                        <h3 className="text-base font-bold text-slate-900">Early Years</h3>
                        <p className="text-xs text-slate-500">Nursery 2 · Nursery 1 · KG2 · KG1 · Creche</p>
                      </div>
                      <div className="space-y-6">{earlyYearsClasses.map((klass) => <ClassBroadsheet key={klass.id} klass={klass} groupSubjects={earlyYearsSubjects} query={query} />)}</div>
                    </section>
                  )}
                </div>
              ) : visibleClasses.map((klass) => <ClassBroadsheet key={klass.id} klass={klass} groupSubjects={band.subjects} query={query} />)}
              {visibleClasses.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">No class or student matches this search.</p>}
            </div>
          </section>
          <p className="text-xs leading-5 text-slate-500 print:hidden">Blank cells mean no score has been recorded, or the subject is not offered by that class. Positions are calculated within each class. Tied scores share the same position. This view reads saved examination records and does not edit them.</p>
        </>
      )}
      {!data && sessions.length === 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No examination session exists yet. Create an examination before opening the broadsheet.</p>}
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><span className="rounded-xl bg-indigo-50 p-3 text-indigo-700">{icon}</span><div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p><p className="text-2xl font-bold tabular-nums text-slate-900">{value.toLocaleString()}</p></div></div>;
}

function ClassBroadsheet({ klass, groupSubjects, query }: { klass: ClassRow; groupSubjects: Subject[]; query: string }) {
  const subjects = groupSubjects;
  const studentMetrics = klass.students.map((student) => {
    const subjectScores = klass.subjects.flatMap((subject) => {
      const result = klass.scores[`${student.id}:${subject.id}`];
      return result ? [{ subjectId: subject.id, score: result.score, maxScore: result.maxScore }] : [];
    });
    const total = subjectScores.reduce((sum, row) => sum + row.score, 0);
    const max = subjectScores.reduce((sum, row) => sum + row.maxScore, 0);
    const average = max ? total / max * 100 : null;
    return { student, total, average, subjectScores };
  });
  const overallPositions = rank(studentMetrics.filter((row) => row.average !== null).map((row) => ({ id: row.student.id, value: row.average! })));
  const subjectAnalysis = klass.subjects.map((subject) => {
    const scores = studentMetrics.flatMap((row) => {
      const result = klass.scores[`${row.student.id}:${subject.id}`];
      return result && result.maxScore > 0 ? [result.score / result.maxScore * 100] : [];
    });
    return {
      subject,
      average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
      highest: scores.length ? Math.max(...scores) : null,
      lowest: scores.length ? Math.min(...scores) : null,
      passRate: scores.length ? scores.filter((score) => score >= 40).length / scores.length * 100 : null,
    };
  });
  const visible = studentMetrics.filter((row) =>
    !query.trim() || row.student.name.toLowerCase().includes(query.toLowerCase()) || row.student.admissionNo.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-4 py-3 text-white">
        <div><h3 className="font-bold">{klass.name}</h3><p className="text-[11px] text-slate-300">{klass.students.length} students · {klass.subjects.length} subjects offered</p></div>
        <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold">CLASS BROADSHEET</span>
      </div>
      {klass.students.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            <span><b className="text-slate-900">{visible.length}</b> students displayed</span>
            <span><b className="text-slate-900">{klass.subjects.length}</b> subjects</span>
            <span>Position is ranked within this class</span>
            <span className="ml-auto">Swipe the table sideways and up/down; names and headings stay in view</span>
          </div>
          <div className="max-h-[72vh] max-w-full overflow-auto overscroll-contain print:max-h-none print:overflow-visible">
            <table className="w-full min-w-max border-collapse text-[11px] leading-tight max-md:text-[10px]">
              <thead className="sticky top-0 z-30">
                <tr className="bg-indigo-900 text-white">
                  <th rowSpan={2} className="sticky left-0 z-40 hidden w-9 min-w-9 border-b border-r border-indigo-700 bg-indigo-900 px-1 py-2 text-center sm:table-cell">No.</th>
                  <th rowSpan={2} className="sticky left-0 z-40 w-[6.5rem] min-w-[6.5rem] border-b border-r border-indigo-700 bg-indigo-900 px-1.5 py-2 text-left sm:left-9 sm:min-w-40 sm:px-2">Student name</th>
                  {subjects.map((subject) => <th key={subject.id} rowSpan={2} title={subject.name} className="w-9 min-w-9 border-b border-r border-indigo-700 px-0.5 py-2 text-center md:w-12 md:min-w-12 md:max-w-12 md:px-1"><span className="block whitespace-nowrap text-[10px] font-semibold leading-tight max-md:mx-auto max-md:h-24 max-md:rotate-180 max-md:[writing-mode:vertical-rl] md:max-w-14 md:whitespace-normal md:break-words md:text-[9px]">{subject.name}</span></th>)}
                  <th colSpan={4} className="border-b border-indigo-700 px-2 py-2 text-center">OVERALL</th>
                </tr>
                <tr className="bg-indigo-50 text-[9px] font-bold uppercase tracking-wide text-slate-600">
                  <th className="min-w-12 border-b border-r border-slate-200 px-1 py-2">Total</th>
                  <th className="min-w-14 border-b border-r border-slate-200 px-1 py-2">Average</th>
                  <th className="min-w-12 border-b border-r border-slate-200 px-1 py-2">Grade</th>
                  <th className="sticky right-0 z-40 min-w-12 border-b border-slate-200 bg-amber-100 px-1 py-2 text-amber-950">Position</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => (
                  <tr key={row.student.id} className="border-b border-slate-100 odd:bg-white even:bg-slate-50 hover:bg-blue-50">
                    <td className="sticky left-0 z-20 hidden border-r border-slate-200 bg-inherit px-1 py-2 text-center tabular-nums text-slate-500 sm:table-cell">{index + 1}</td>
                    <td className="sticky left-0 z-20 w-[6.5rem] min-w-[6.5rem] border-r border-slate-200 bg-inherit px-1.5 py-1.5 sm:left-9 sm:min-w-40 sm:px-2 sm:py-2"><span className="block whitespace-normal break-words font-semibold leading-tight text-slate-900 sm:min-w-36 sm:whitespace-nowrap"><span className="text-slate-400 sm:hidden">{index + 1}. </span>{row.student.name}</span><span className="hidden text-[9px] text-slate-500 sm:block">{row.student.admissionNo}</span></td>
                    {subjects.map((subject) => {
                      const score = klass.scores[`${row.student.id}:${subject.id}`];
                      return <td key={subject.id} title={score ? `${subject.name}: ${fmt(score.score)} / ${fmt(score.maxScore)}` : `${subject.name}: no score`} className="w-9 min-w-9 border-r border-slate-100 px-0.5 py-1.5 text-center tabular-nums md:w-12 md:min-w-12 md:px-1 md:py-2">{score ? fmt(score.score) : "—"}</td>;
                    })}
                    <td className="border-r border-slate-100 px-1 py-2 text-center font-semibold tabular-nums">{row.subjectScores.length ? fmt(row.total) : "—"}</td>
                    <td className="border-r border-slate-100 px-1 py-2 text-center tabular-nums">{row.average === null ? "—" : fmt(row.average) + "%"}</td>
                    <td className="border-r border-slate-100 px-1 py-2 text-center font-semibold">{row.average === null ? "—" : gradeForPercent(row.average)}</td>
                    <td className="sticky right-0 z-20 bg-amber-50 px-1 py-2 text-center font-bold text-amber-950">{row.average === null ? "—" : overallPositions[row.student.id] ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="border-t border-slate-200 bg-slate-50">
            <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-50">Subject analysis and class performance (open when needed)</summary>
            <div className="grid gap-2 border-t border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-3">
              {subjectAnalysis.map((item) => (
                <div key={item.subject.id} className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs font-bold text-slate-800">{item.subject.name}</p>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-slate-500">
                    <span>Class average</span><b className="text-right text-slate-800">{item.average === null ? "—" : fmt(item.average) + "%"}</b>
                    <span>Highest</span><b className="text-right text-slate-800">{item.highest === null ? "—" : fmt(item.highest) + "%"}</b>
                    <span>Lowest</span><b className="text-right text-slate-800">{item.lowest === null ? "—" : fmt(item.lowest) + "%"}</b>
                    <span>Pass rate</span><b className="text-right text-slate-800">{item.passRate === null ? "—" : fmt(item.passRate) + "%"}</b>
                  </div>
                </div>
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { getManualMarkingGrid, saveManualScriptMarks } from "@/server/actions/manual-script-marks";
import { CA_MAX, EXAM_MAX, checkExamSplit, otherMax, round2 } from "@/lib/ca-exam";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BookOpenCheck, Calculator, ClipboardCheck, Save, Search } from "lucide-react";

type ExamOption = { id: string; name: string; term: string | null; year: string | null };
type Grid = Awaited<ReturnType<typeof getManualMarkingGrid>>;
type Mode = "SPLIT" | "FINAL";
type TextMap = Record<string, string>;

const asText = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));
const blank = (value: string | undefined) => (value ?? "").trim() === "";

export function ManualScriptMarkingClient({ exams, classes }: {
  exams: ExamOption[];
  classes: { id: string; name: string }[];
}) {
  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [mode, setMode] = useState<Mode>("SPLIT");
  const [finalScores, setFinalScores] = useState<TextMap>({});
  const [caScores, setCaScores] = useState<TextMap>({});
  const [objectiveScores, setObjectiveScores] = useState<TextMap>({});
  const [theoryScores, setTheoryScores] = useState<TextMap>({});
  const [maxObj, setMaxObj] = useState("30");
  const [maxTheory, setMaxTheory] = useState("40");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const objMax = Number(maxObj);
  const theoryMax = Number(maxTheory);
  const splitProblem = checkExamSplit(objMax, theoryMax);

  function loadValues(result: Grid) {
    setFinalScores(Object.fromEntries(Object.entries(result.saved).map(([key, score]) => [key, String(score)])));
    const ca: TextMap = {};
    const objective: TextMap = {};
    const theory: TextMap = {};
    for (const [key, part] of Object.entries(result.parts)) {
      ca[key] = asText(part.ca);
      objective[key] = asText(part.objective);
      theory[key] = asText(part.theory);
    }
    setCaScores(ca);
    setObjectiveScores(objective);
    setTheoryScores(theory);
    if (result.setup) {
      setMaxObj(String(result.setup.objectiveMax));
      setMaxTheory(String(result.setup.theoryMax));
    }
  }

  function openRegister() {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await getManualMarkingGrid(examId, classId);
        setGrid(result);
        loadValues(result);
      } catch (error) {
        setGrid(null);
        setMessage({ text: error instanceof Error ? error.message : "Could not open this class.", ok: false });
      }
    });
  }

  const visibleStudents = useMemo(() => {
    if (!grid) return [];
    const term = query.trim().toLowerCase();
    if (!term) return grid.students;
    return grid.students.filter((student) =>
      student.name.toLowerCase().includes(term) || student.admissionNo.toLowerCase().includes(term)
    );
  }, [grid, query]);

  // A row is ready to save when something typed differs from what is already saved.
  function splitRowChanged(key: string) {
    if (!grid) return false;
    const saved = grid.parts[key];
    const now = { ca: caScores[key], objective: objectiveScores[key], theory: theoryScores[key] };
    if (blank(now.ca) && blank(now.objective) && blank(now.theory)) return false;
    return (
      (!blank(now.ca) && Number(now.ca) !== (saved?.ca ?? null)) ||
      (!blank(now.objective) && Number(now.objective) !== (saved?.objective ?? null)) ||
      (!blank(now.theory) && Number(now.theory) !== (saved?.theory ?? null))
    );
  }

  function finalRowChanged(key: string) {
    if (!grid) return false;
    const raw = finalScores[key] ?? "";
    return raw.trim() !== "" && (grid.saved[key] === undefined || Number(raw) !== grid.saved[key]);
  }

  const enteredCount = grid
    ? grid.students.reduce((count, student) => count + grid.subjects.filter((subject) => {
        const key = student.id + ":" + subject.id;
        return mode === "SPLIT" ? splitRowChanged(key) : finalRowChanged(key);
      }).length, 0)
    : 0;

  function save() {
    if (!grid) return;
    if (mode === "SPLIT" && splitProblem) {
      setMessage({ text: splitProblem, ok: false });
      return;
    }
    const entries: {
      studentId: string;
      subjectId: string;
      finalScore?: number;
      caScore?: number;
      objectiveScore?: number;
      theoryScore?: number;
    }[] = [];

    for (const student of grid.students) {
      for (const subject of grid.subjects) {
        const key = student.id + ":" + subject.id;
        if (mode === "FINAL") {
          if (finalRowChanged(key)) entries.push({ studentId: student.id, subjectId: subject.id, finalScore: Number(finalScores[key]) });
        } else if (splitRowChanged(key)) {
          entries.push({
            studentId: student.id,
            subjectId: subject.id,
            ...(blank(caScores[key]) ? {} : { caScore: Number(caScores[key]) }),
            ...(blank(objectiveScores[key]) ? {} : { objectiveScore: Number(objectiveScores[key]) }),
            ...(blank(theoryScores[key]) ? {} : { theoryScore: Number(theoryScores[key]) }),
          });
        }
      }
    }

    if (entries.length === 0) {
      setMessage({ text: "Enter or change at least one student's score before saving.", ok: false });
      return;
    }

    setMessage(null);
    startTransition(async () => {
      try {
        const result = await saveManualScriptMarks({
          examId: grid.exam.id,
          classId,
          mode,
          ...(mode === "SPLIT" ? { maxObjective: objMax, maxTheory: theoryMax } : {}),
          entries,
        });
        setMessage({ text: "Successfully saved " + result.saved + " subject scores. The result register and report cards have been updated.", ok: true });
        const refreshed = await getManualMarkingGrid(examId, classId);
        setGrid(refreshed);
        loadValues(refreshed);
      } catch (error) {
        setMessage({ text: error instanceof Error ? error.message : "Could not save the scores.", ok: false });
      }
    });
  }

  const cellInput = "h-9 w-16 px-1 text-center tabular-nums";
  const over = (text: string | undefined, max: number) => !blank(text) && Number(text) > max;

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-14 h-52 w-52 rounded-full border-[26px] border-white/5" />
        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-200/30 bg-white/10 px-3 py-1 text-xs font-semibold text-amber-100">
            <ClipboardCheck className="h-3.5 w-3.5" /> PHYSICAL SCRIPT WORKFLOW
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Manual Script Marking</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100/85">
            Mark paper scripts with a pen, then enter the marks here. Each subject has a CA ({CA_MAX}%) and an exam ({EXAM_MAX}%) split into objective and theory. The total out of 100 is worked out for you and flows into Results and report cards.
          </p>
        </div>
      </section>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
          <div className="space-y-1.5">
            <Label>Examination</Label>
            <select value={examId} onChange={(event) => setExamId(event.target.value)} className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
              <option value="">Choose an examination</option>
              {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.name}{exam.term ? " · " + exam.term : ""}{exam.year ? " · " + exam.year : ""}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Class</Label>
            <select value={classId} onChange={(event) => setClassId(event.target.value)} className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
              <option value="">Choose a class</option>
              {classes.map((klass) => <option key={klass.id} value={klass.id}>{klass.name}</option>)}
            </select>
          </div>
          <Button onClick={openRegister} disabled={!examId || !classId || pending} className="h-11">
            {pending ? "Opening register..." : "Open class register"}
          </Button>
        </CardContent>
      </Card>

      {message && <p className={"rounded-lg border px-4 py-3 text-sm " + (message.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800")}>{message.text}</p>}

      {grid && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Active mark register</p>
              <h2 className="mt-1 text-xl font-bold">{grid.className}</h2>
              <p className="text-sm text-muted-foreground">{grid.exam.name} · {grid.students.length} students · {grid.subjects.length} subjects</p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">
              <BookOpenCheck className="h-4 w-4 text-indigo-700" />
              <span>{enteredCount} score entries ready</span>
            </div>
          </div>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div>
                <Label>How do you want to enter the marks?</Label>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <button type="button" onClick={() => setMode("SPLIT")} className={"rounded-xl border p-3 text-left transition " + (mode === "SPLIT" ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100" : "hover:bg-muted/40")}>
                    <span className="block font-semibold">CA + Exam (30% + 70%)</span>
                    <span className="mt-1 block text-xs text-muted-foreground">Enter CA, then objective and theory. The total out of 100 is added up automatically.</span>
                  </button>
                  <button type="button" onClick={() => setMode("FINAL")} className={"rounded-xl border p-3 text-left transition " + (mode === "FINAL" ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100" : "hover:bg-muted/40")}>
                    <span className="block font-semibold">Direct final score</span>
                    <span className="mt-1 block text-xs text-muted-foreground">Enter one final mark out of 100 for each subject. This replaces any CA and exam breakdown.</span>
                  </button>
                </div>
              </div>

              {mode === "SPLIT" && (
                <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                  <div className="flex items-start gap-2">
                    <Calculator className="mt-0.5 h-4 w-4 shrink-0" />
                    CA is always out of {CA_MAX} and the exam is always out of {EXAM_MAX}. Set how many of the {EXAM_MAX} exam marks are for objective and for theory; typing one fills in the other. You can enter CA now and the exam later.
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">CA is out of</Label>
                      <Input value={CA_MAX} readOnly className="w-20 bg-slate-100 text-center tabular-nums" aria-label="CA maximum (fixed)" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Objective is out of</Label>
                      <Input type="number" min={0} max={EXAM_MAX} step="0.01" value={maxObj} onChange={(event) => { setMaxObj(event.target.value); setMaxTheory(String(otherMax(Number(event.target.value)))); }} className="w-24 bg-white text-center tabular-nums" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Theory is out of</Label>
                      <Input type="number" min={0} max={EXAM_MAX} step="0.01" value={maxTheory} onChange={(event) => { setMaxTheory(event.target.value); setMaxObj(String(otherMax(Number(event.target.value)))); }} className="w-24 bg-white text-center tabular-nums" />
                    </div>
                    <p className="pb-2 font-semibold">Exam: {round2((Number(maxObj) || 0) + (Number(maxTheory) || 0))} · Overall: {CA_MAX + EXAM_MAX}</p>
                  </div>
                  {splitProblem && <p className="font-semibold text-rose-700">{splitProblem}</p>}
                  <p>Changing these only applies to rows you save from now on. Marks saved earlier keep the maximums they were saved with until you change and save them again.</p>
                </div>
              )}

              <label className="relative block max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search student name or admission number" className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" />
              </label>

              {grid.students.length === 0 || grid.subjects.length === 0 ? (
                <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">This class has no active students or assigned subjects to mark.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border">
                  {mode === "SPLIT" ? (
                    <table className="w-full border-collapse text-sm" style={{ minWidth: 240 + grid.subjects.length * 300 }}>
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                        <tr>
                          <th rowSpan={3} className="sticky left-0 z-10 min-w-48 border-b border-r bg-slate-50 px-3 py-3 text-left align-bottom">Student</th>
                          {grid.subjects.map((subject) => (
                            <th key={subject.id} colSpan={4} className="border-b border-l bg-slate-100 px-3 py-2 text-center text-sm font-bold text-slate-800">
                              {subject.name}
                            </th>
                          ))}
                        </tr>
                        <tr>
                          {grid.subjects.map((subject) => [
                            <th key={subject.id + "-ca"} rowSpan={2} className="border-b border-l px-2 py-2 text-center align-middle">
                              CA<span className="block normal-case text-[10px] font-normal">{CA_MAX}% · out of {CA_MAX}</span>
                            </th>,
                            <th key={subject.id + "-exam"} colSpan={2} className="border-b border-l bg-indigo-50 px-2 py-2 text-center text-indigo-800">
                              Exam<span className="ml-1 normal-case text-[10px] font-normal">{EXAM_MAX}% · out of {EXAM_MAX}</span>
                            </th>,
                            <th key={subject.id + "-total"} rowSpan={2} className="border-b border-l px-2 py-2 text-center align-middle">
                              Total<span className="block normal-case text-[10px] font-normal">100%</span>
                            </th>,
                          ])}
                        </tr>
                        <tr>
                          {grid.subjects.map((subject) => [
                            <th key={subject.id + "-obj"} className="border-b border-l bg-indigo-50/60 px-2 py-1.5 text-center">
                              Objective<span className="block normal-case text-[10px] font-normal">/{round2(objMax || 0)}</span>
                            </th>,
                            <th key={subject.id + "-th"} className="border-b bg-indigo-50/60 px-2 py-1.5 text-center">
                              Theory<span className="block normal-case text-[10px] font-normal">/{round2(theoryMax || 0)}</span>
                            </th>,
                          ])}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleStudents.map((student) => (
                          <tr key={student.id} className="border-t hover:bg-muted/20">
                            <td className="sticky left-0 border-r bg-card px-3 py-2.5">
                              <p className="whitespace-nowrap font-semibold">{student.name}</p>
                              <p className="text-xs text-muted-foreground">{student.admissionNo}</p>
                            </td>
                            {grid.subjects.map((subject) => {
                              const key = student.id + ":" + subject.id;
                              const anyTyped = !blank(caScores[key]) || !blank(objectiveScores[key]) || !blank(theoryScores[key]);
                              const typedTotal = round2((Number(caScores[key]) || 0) + (Number(objectiveScores[key]) || 0) + (Number(theoryScores[key]) || 0));
                              const legacy = grid.saved[key];
                              const name = student.name + " " + subject.name;
                              return [
                                <td key={key + "-ca"} className="border-l px-1.5 py-2 text-center">
                                  <Input type="number" min={0} max={CA_MAX} step="0.01" inputMode="decimal" value={caScores[key] ?? ""} onChange={(event) => setCaScores((current) => ({ ...current, [key]: event.target.value }))} aria-label={name + " CA score"} placeholder={"/" + CA_MAX} className={cellInput + (over(caScores[key], CA_MAX) ? " border-rose-500 bg-rose-50" : "")} />
                                </td>,
                                <td key={key + "-obj"} className="border-l px-1.5 py-2 text-center">
                                  <Input type="number" min={0} max={objMax} step="0.01" inputMode="decimal" disabled={!(objMax > 0)} value={objectiveScores[key] ?? ""} onChange={(event) => setObjectiveScores((current) => ({ ...current, [key]: event.target.value }))} aria-label={name + " objective score"} placeholder={"/" + round2(objMax || 0)} className={cellInput + (over(objectiveScores[key], objMax) ? " border-rose-500 bg-rose-50" : "")} />
                                </td>,
                                <td key={key + "-th"} className="px-1.5 py-2 text-center">
                                  <Input type="number" min={0} max={theoryMax} step="0.01" inputMode="decimal" disabled={!(theoryMax > 0)} value={theoryScores[key] ?? ""} onChange={(event) => setTheoryScores((current) => ({ ...current, [key]: event.target.value }))} aria-label={name + " theory score"} placeholder={"/" + round2(theoryMax || 0)} className={cellInput + (over(theoryScores[key], theoryMax) ? " border-rose-500 bg-rose-50" : "")} />
                                </td>,
                                <td key={key + "-total"} className="border-l bg-slate-50/70 px-2 py-2 text-center font-semibold tabular-nums text-indigo-800">
                                  {anyTyped ? typedTotal : legacy !== undefined ? <span className="text-slate-500" title="Entered as a single final score">{legacy}</span> : "—"}
                                </td>,
                              ];
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full min-w-[760px] text-sm">
                      <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="sticky left-0 z-10 bg-slate-50 px-3 py-3">Student</th>
                          {grid.subjects.map((subject) => (
                            <th key={subject.id} className="min-w-28 px-3 py-3 text-center">{subject.name}<span className="mt-1 block normal-case text-[10px] font-normal">out of 100</span></th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleStudents.map((student) => (
                          <tr key={student.id} className="border-t hover:bg-muted/20">
                            <td className="sticky left-0 bg-card px-3 py-2.5">
                              <p className="whitespace-nowrap font-semibold">{student.name}</p>
                              <p className="text-xs text-muted-foreground">{student.admissionNo}</p>
                            </td>
                            {grid.subjects.map((subject) => {
                              const key = student.id + ":" + subject.id;
                              return (
                                <td key={subject.id} className="px-2 py-2 text-center">
                                  <Input type="number" min={0} max={100} step="0.01" inputMode="decimal" value={finalScores[key] ?? ""} onChange={(event) => setFinalScores((current) => ({ ...current, [key]: event.target.value }))} aria-label={student.name + " " + subject.name + " final score"} placeholder="/100" className="mx-auto w-24 text-center tabular-nums" />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {visibleStudents.length === 0 && <p className="p-5 text-center text-sm text-muted-foreground">No student matches that search.</p>}
                </div>
              )}
              <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">Only rows you changed are submitted. Existing marks stay untouched unless you change them.</p>
                <Button onClick={save} disabled={pending || enteredCount === 0} className="min-w-40">
                  <Save className="mr-2 h-4 w-4" /> {pending ? "Saving marks..." : "Save marks"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

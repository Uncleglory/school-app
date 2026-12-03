"use client";

import { useMemo, useState, useTransition } from "react";
import { getManualMarkingGrid, saveManualScriptMarks } from "@/server/actions/manual-script-marks";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BookOpenCheck, Calculator, ClipboardCheck, Save, Search } from "lucide-react";

type ExamOption = { id: string; name: string; term: string | null; year: string | null };
type Grid = Awaited<ReturnType<typeof getManualMarkingGrid>>;
type Mode = "FINAL" | "SPLIT";

export function ManualScriptMarkingClient({ exams, classes }: {
  exams: ExamOption[];
  classes: { id: string; name: string }[];
}) {
  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [mode, setMode] = useState<Mode>("FINAL");
  const [finalScores, setFinalScores] = useState<Record<string, string>>({});
  const [objectiveScores, setObjectiveScores] = useState<Record<string, string>>({});
  const [theoryScores, setTheoryScores] = useState<Record<string, string>>({});
  const [maxObj, setMaxObj] = useState("30");
  const [maxTheory, setMaxTheory] = useState("70");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  function openRegister() {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await getManualMarkingGrid(examId, classId);
        setGrid(result);
        setFinalScores(Object.fromEntries(Object.entries(result.saved).map(([key, score]) => [key, String(score)])));
        setObjectiveScores({});
        setTheoryScores({});
        setMode("FINAL");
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

  const splitAvailable = !!grid;
  const splitMax = { objective: Number(maxObj) || 0, theory: Number(maxTheory) || 0 };

  function save() {
    if (!grid) return;
    const entries: {
      studentId: string;
      subjectId: string;
      finalScore?: number;
      objectiveScore?: number;
      theoryScore?: number;
    }[] = [];

    for (const student of grid.students) {
      for (const subject of grid.subjects) {
        const key = student.id + ":" + subject.id;
        if (mode === "FINAL") {
          const raw = finalScores[key] ?? "";
          const savedScore = grid.saved[key];
          if (raw.trim() !== "" && (savedScore === undefined || Number(raw) !== savedScore)) {
            entries.push({ studentId: student.id, subjectId: subject.id, finalScore: Number(raw) });
          }
        } else {
          const objective = objectiveScores[key] ?? "";
          const theory = theoryScores[key] ?? "";
          if (objective.trim() !== "" || theory.trim() !== "") {
            const maximum = splitMax;
            entries.push({
              studentId: student.id,
              subjectId: subject.id,
              ...(maximum.objective === 0
                ? { objectiveScore: 0 }
                : objective.trim() !== "" ? { objectiveScore: Number(objective) } : {}),
              ...(maximum.theory === 0
                ? { theoryScore: 0 }
                : theory.trim() !== "" ? { theoryScore: Number(theory) } : {}),
            });
          }
        }
      }
    }

    if (entries.length === 0) {
      setMessage({ text: "Enter at least one student's score before saving.", ok: false });
      return;
    }

    setMessage(null);
    startTransition(async () => {
      try {
        const result = await saveManualScriptMarks({
          examId: grid.exam.id,
          classId,
          mode,
          ...(mode === "SPLIT" ? { maxObjective: splitMax.objective, maxTheory: splitMax.theory } : {}),
          entries,
        });
        setMessage({ text: "Successfully saved " + result.saved + " subject scores. The result register and report cards have been updated.", ok: true });
        const refreshed = await getManualMarkingGrid(examId, classId);
        setGrid(refreshed);
        if (mode === "FINAL") {
          setFinalScores(Object.fromEntries(Object.entries(refreshed.saved).map(([key, score]) => [key, String(score)])));
        } else {
          setObjectiveScores({});
          setTheoryScores({});
        }
      } catch (error) {
        setMessage({ text: error instanceof Error ? error.message : "Could not save the scores.", ok: false });
      }
    });
  }

  const enteredCount = mode === "FINAL"
    ? grid
      ? Object.entries(finalScores).filter(([key, value]) =>
          value.trim() !== "" && (grid.saved[key] === undefined || Number(value) !== grid.saved[key])
        ).length
      : 0
    : grid
      ? grid.students.reduce((count, student) => count + grid.subjects.filter((subject) => {
          const key = student.id + ":" + subject.id;
          return (objectiveScores[key] ?? "").trim() !== "" || (theoryScores[key] ?? "").trim() !== "";
        }).length, 0)
      : 0;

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
            Mark paper scripts with a pen, then enter the marks here. Choose a final score or enter objective and theory marks separately. Saved totals flow into Results and report cards.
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
                  <button type="button" onClick={() => setMode("FINAL")} className={"rounded-xl border p-3 text-left transition " + (mode === "FINAL" ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100" : "hover:bg-muted/40")}>
                    <span className="block font-semibold">Direct final score</span>
                    <span className="mt-1 block text-xs text-muted-foreground">Enter one final mark out of 100 for each subject.</span>
                  </button>
                  <button type="button" disabled={!splitAvailable} onClick={() => setMode("SPLIT")} className={"rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40 " + (mode === "SPLIT" ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100" : "hover:bg-muted/40")}>
                    <span className="block font-semibold">Objective + theory</span>
                    <span className="mt-1 block text-xs text-muted-foreground">Enter both hand-marked sections; the app calculates the percentage out of 100.</span>
                  </button>
                </div>
              </div>

              {mode === "SPLIT" && (
                <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                  <div className="flex items-start gap-2">
                    <Calculator className="mt-0.5 h-4 w-4 shrink-0" />
                    Set the maximum marks once, then type the objective and theory marks for each student. The total is added up automatically and saved as the result for Results, analysis and report cards.
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Objective is out of</Label>
                      <Input type="number" min={0} step="0.01" value={maxObj} onChange={(event) => setMaxObj(event.target.value)} className="w-24 bg-white text-center tabular-nums" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Theory is out of</Label>
                      <Input type="number" min={0} step="0.01" value={maxTheory} onChange={(event) => setMaxTheory(event.target.value)} className="w-24 bg-white text-center tabular-nums" />
                    </div>
                    <p className="pb-2 font-semibold">Total: {splitMax.objective + splitMax.theory}</p>
                  </div>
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
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="sticky left-0 z-10 bg-slate-50 px-3 py-3">Student</th>
                        {grid.subjects.map((subject) => (
                          <th key={subject.id} className="min-w-36 px-3 py-3 text-center">
                            {subject.name}
                            {mode === "SPLIT" && <span className="mt-1 block normal-case text-[10px] font-normal">{splitMax.objective} obj + {splitMax.theory} theory</span>}
                          </th>
                        ))}
                        <th className="min-w-24 px-3 py-3 text-center">Saved result</th>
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
                            const maximum = splitMax;
                            const objText = objectiveScores[key] ?? "";
                            const theoryText = theoryScores[key] ?? "";
                            const rowTotal = Number(objText) + Number(theoryText);
                            const maxTotal = maximum.objective + maximum.theory;
                            return (
                              <td key={subject.id} className="px-2 py-2 text-center">
                                {mode === "FINAL" ? (
                                  <Input type="number" min={0} max={100} step="0.01" inputMode="decimal" value={finalScores[key] ?? ""} onChange={(event) => setFinalScores((current) => ({ ...current, [key]: event.target.value }))} aria-label={student.name + " " + subject.name + " final score"} placeholder="/100" className="mx-auto w-24 text-center tabular-nums" />
                                ) : (
                                  <div className="min-w-36"><div className="flex items-center justify-center gap-1">
                                    <Input type="number" min={0} max={maximum.objective} step="0.01" inputMode="decimal" disabled={maximum.objective === 0} value={objectiveScores[key] ?? ""} onChange={(event) => setObjectiveScores((current) => ({ ...current, [key]: event.target.value }))} aria-label={student.name + " " + subject.name + " objective score"} placeholder={"/" + maximum.objective} className="w-16 px-1 text-center tabular-nums" />
                                    <span className="text-muted-foreground">+</span>
                                    <Input type="number" min={0} max={maximum.theory} step="0.01" inputMode="decimal" disabled={maximum.theory === 0} value={theoryScores[key] ?? ""} onChange={(event) => setTheoryScores((current) => ({ ...current, [key]: event.target.value }))} aria-label={student.name + " " + subject.name + " theory score"} placeholder={"/" + maximum.theory} className="w-16 px-1 text-center tabular-nums" />
                                  </div>
                                  {(objText.trim() !== "" || theoryText.trim() !== "") && (
                                    <p className="mt-1 text-[11px] font-semibold tabular-nums text-indigo-700">
                                      = {Math.round(rowTotal * 100) / 100} / {maxTotal}{maxTotal > 0 ? " (" + Math.round((rowTotal / maxTotal) * 10000) / 100 + "%)" : ""}
                                    </p>
                                  )}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-center font-semibold tabular-nums">
                            {grid.subjects.some((subject) => grid.saved[student.id + ":" + subject.id] !== undefined)
                              ? grid.subjects.filter((subject) => grid.saved[student.id + ":" + subject.id] !== undefined).map((subject) => subject.name + ": " + grid.saved[student.id + ":" + subject.id] + "%").join(" · ")
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {visibleStudents.length === 0 && <p className="p-5 text-center text-sm text-muted-foreground">No student matches that search.</p>}
                </div>
              )}
              <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">Only changed final scores and entered split scores are submitted. Existing marks remain untouched unless you change them.</p>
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

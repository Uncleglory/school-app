"use client";

import { useMemo, useState, useTransition } from "react";
import { getQuickMarkSheet, getQuickMarkSubjects, saveQuickMarks } from "@/server/actions/quick-mark";
import { checkRow, parseAnswers } from "@/lib/quick-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ExamOption = { id: string; name: string; term: string | null; year: string | null };
type Subject = { id: string; name: string; objectiveCount: number };
type Sheet = Awaited<ReturnType<typeof getQuickMarkSheet>>;

// How many theory questions a pupil normally answers. The teacher can change it on the page.
function defaultTheoryToAnswer(className: string, available: number) {
  const n = className.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (n.startsWith("jss") || n.startsWith("sss") || n.startsWith("ss")) return Math.min(3, available);
  if (n.includes("primary")) return Math.min(2, available);
  return available;
}

export function QuickMarkClient({ exams, classes }: { exams: ExamOption[]; classes: { id: string; name: string }[] }) {
  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [subjectId, setSubjectId] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [theory, setTheory] = useState<Record<string, string>>({});
  const [theoryToAnswer, setTheoryToAnswer] = useState("0");
  const [marksEach, setMarksEach] = useState("0");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [isPending, startTransition] = useTransition();

  function fail(err: unknown, fallback: string) {
    setMessage({ text: err instanceof Error && err.message ? err.message : fallback, ok: false });
  }

  function loadSubjects(nextExam: string, nextClass: string) {
    setSubjects(null);
    setSubjectId("");
    setSheet(null);
    setMessage(null);
    if (!nextExam || !nextClass) return;
    startTransition(async () => {
      try {
        const list = await getQuickMarkSubjects(nextExam, nextClass);
        setSubjects(list);
        if (list.length === 0) setMessage({ text: "No subject with an answer key was found for this class and exam.", ok: false });
      } catch (err) {
        fail(err, "Could not load subjects.");
      }
    });
  }

  function openSheet() {
    setMessage(null);
    startTransition(async () => {
      try {
        const data = await getQuickMarkSheet(examId, classId, subjectId);
        setSheet(data);
        setAnswers({});
        setTheory({});
        setTheoryToAnswer(String(defaultTheoryToAnswer(data.className, data.theoryCount)));
        setMarksEach(data.theoryMarksEach !== null ? String(data.theoryMarksEach) : "");
      } catch (err) {
        setSheet(null);
        fail(err, "Could not open this paper.");
      }
    });
  }

  const n = Number(theoryToAnswer);
  const m = Number(marksEach);
  const settingsOk =
    !!sheet && Number.isInteger(n) && n >= 0 && n <= sheet.theoryCount && marksEach.trim() !== "" && Number.isFinite(m) && m >= 0 && m <= 100;
  const theoryMax = settingsOk ? n * m : 0;
  const possible = sheet && settingsOk ? sheet.objectiveTotal + theoryMax : 0;

  // Each row is checked here only for the live preview; the server works the scores out again when you press Save.
  const rows = useMemo(() => {
    if (!sheet) return [];
    return sheet.students.map((s) => {
      const a = answers[s.id] ?? "";
      const t = theory[s.id] ?? "";
      const typedAnything = a.trim() !== "" || t.trim() !== "";
      const parsed = parseAnswers(a, sheet.objectiveCount);
      const tooMany = parsed.tooMany;
      const t0 = t.trim() === "" ? null : Number(t);
      let error = "";
      if (tooMany) error = `${parsed.typed} letters typed, paper has ${sheet.objectiveCount}.`;
      else if (t0 !== null && (!Number.isFinite(t0) || t0 < 0)) error = "Theory must be a number, zero or more.";
      else if (t0 !== null && settingsOk && t0 > theoryMax) error = `Theory is more than ${theoryMax}.`;
      return { s, a, t, typedAnything, answered: parsed.letters.filter(Boolean).length, error };
    });
  }, [sheet, answers, theory, settingsOk, theoryMax]);

  const typedCount = rows.filter((r) => r.typedAnything).length;
  const errorCount = rows.filter((r) => r.error).length;

  function handleSave() {
    if (!sheet) return;
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await saveQuickMarks({
          examId,
          classId,
          subjectId,
          theoryAnswerCount: n,
          theoryMarksEach: m,
          rows: sheet.students.map((s) => ({ studentId: s.id, answers: answers[s.id] ?? "", theory: theory[s.id] ?? "" })),
        });
        setMessage({ text: `Saved ${res.saved} pupils' scores for ${sheet.subjectName}.`, ok: true });
        const fresh = await getQuickMarkSheet(examId, classId, subjectId);
        setSheet(fresh);
        setAnswers({});
        setTheory({});
      } catch (err) {
        fail(err, "Could not save. Please try again.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full border-[28px] border-white/5" />
        <div className="relative max-w-2xl space-y-2">
          <span className="inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">Examination workspace</span>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Quick Mark</h2>
          <p className="text-sm leading-relaxed text-blue-100/85">Select an examination, class and subject, enter pupils’ answer strings and theory marks, then review the scores before saving them to Results.</p>
        </div>
      </section>
      <Card className="border-border/70 shadow-sm">
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label>Examination</Label>
            <select
              value={examId}
              onChange={(e) => {
                setExamId(e.target.value);
                loadSubjects(e.target.value, classId);
              }}
              className="flex h-11 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-ring"
            >
              <option value="">Choose an exam</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                  {ex.term ? ` · ${ex.term}` : ""}
                  {ex.year ? ` · ${ex.year}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Target class</Label>
            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                loadSubjects(examId, e.target.value);
              }}
              className="flex h-11 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-ring"
            >
              <option value="">Choose a class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Subject paper</Label>
            <select
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setSheet(null);
              }}
              disabled={!subjects || subjects.length === 0}
              className="flex h-11 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-ring disabled:opacity-50"
            >
              <option value="">{subjects ? "Choose a subject" : "Choose exam and class first"}</option>
              {(subjects ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.objectiveCount} objective)
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <Button onClick={openSheet} disabled={!examId || !classId || !subjectId || isPending} className="w-full">
              {isPending ? "Loading..." : "Open paper"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {message && (
        <p className={`rounded-md border px-3 py-2 text-sm ${message.ok ? "border-green-300 bg-green-50 text-green-800" : "border-red-300 bg-red-50 text-red-800"}`}>
          {message.text}
        </p>
      )}

      {sheet && (
        <>
          <Card>
            <CardContent className="space-y-4 pt-6">
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  {sheet.className} · {sheet.subjectName}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {sheet.examName} · {sheet.objectiveCount} objective questions ({sheet.objectiveTotal} marks) · {sheet.theoryCount} theory questions on the paper
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Theory questions each pupil answers</Label>
                  <Input type="number" min={0} max={sheet.theoryCount} value={theoryToAnswer} onChange={(e) => setTheoryToAnswer(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Marks for each theory question</Label>
                  <Input type="number" min={0} max={100} step="0.5" value={marksEach} onChange={(e) => setMarksEach(e.target.value)} />
                </div>
                <div className="flex min-h-11 flex-col justify-center rounded-xl border bg-muted/40 px-4 py-3 text-sm">
                  {settingsOk ? (
                    <>
                      Paper total: <strong>{possible}</strong> marks ({sheet.objectiveTotal} objective + {theoryMax} theory).
                      <br />
                      Saved in Results as a score out of 100.
                    </>
                  ) : (
                    <span className="text-red-700">Fill in both theory boxes to continue.</span>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Check the paper total matches the printed paper before you save. Use a dash (-) for a question the pupil left blank.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full min-w-[900px] text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="py-2 pr-3">Pupil</th>
                      <th className="py-2 pr-3">Answers ({sheet.objectiveCount})</th>
                      <th className="py-2 pr-3">Theory</th>
                      <th className="py-2 pr-3">Objective</th>
                      <th className="py-2 pr-3">Result /100</th>
                      <th className="py-2">Saved now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ s, a, t, typedAnything, answered, error }) => {
                      const r =
                        typedAnything && !error && settingsOk
                          ? checkRow({
                              answers: a,
                              theory: t.trim() === "" ? null : Number(t),
                              key: sheet.key,
                              theoryMax,
                              possible,
                            })
                          : null;
                      const check = r && r.ok ? r : null;
                      return (
                        <tr key={s.id} className="border-b align-top transition-colors hover:bg-muted/30">
                          <td className="py-2 pr-3">
                            <div className="font-medium">{s.name}</div>
                            <div className="text-xs text-muted-foreground">{s.admissionNo}</div>
                          </td>
                          <td className="py-2 pr-3">
                            <Input
                              value={a}
                              onChange={(e) => setAnswers((prev) => ({ ...prev, [s.id]: e.target.value.toUpperCase() }))}
                              autoCapitalize="characters"
                              autoComplete="off"
                              spellCheck={false}
                              className="min-w-[14rem] font-mono tracking-wider"
                              placeholder="ABCD..."
                            />
                            {typedAnything && (
                              <div className="mt-1 text-xs text-muted-foreground">
                                {answered} of {sheet.objectiveCount} answered
                              </div>
                            )}
                            {error && <div className="mt-1 text-xs text-red-700">{error}</div>}
                          </td>
                          <td className="py-2 pr-3">
                            <Input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              step="0.5"
                              value={t}
                              onChange={(e) => setTheory((prev) => ({ ...prev, [s.id]: e.target.value }))}
                              className="w-20"
                              placeholder="0"
                            />
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            {check ? (
                              <>
                                {check.objective.score} / {sheet.objectiveTotal}
                                <div className="text-xs text-muted-foreground">
                                  {check.objective.correct} right · {check.objective.wrong} wrong · {check.objective.blank} blank
                                </div>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap font-semibold">{check ? check.outOf100.toFixed(2) : "—"}</td>
                          <td className="py-2 whitespace-nowrap text-muted-foreground">
                            {sheet.saved[s.id] !== undefined ? sheet.saved[s.id] : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-3 sm:p-4">
                <Button onClick={handleSave} disabled={isPending || !settingsOk || typedCount === 0 || errorCount > 0}>
                  {isPending ? "Saving..." : `Save ${typedCount} pupil${typedCount === 1 ? "" : "s"}`}
                </Button>
                <span className="text-xs text-muted-foreground">
                  Saving replaces any score already saved for that pupil and subject. Pupils you leave empty are not touched.
                </span>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

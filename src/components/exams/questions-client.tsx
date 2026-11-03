"use client";

import { useMemo, useState, useTransition } from "react";
import {
  deleteQuestion,
  getClassSubjects,
  getQuestionCounts,
  getQuestionSet,
  saveQuestions,
} from "@/server/actions/exam-questions";
import { parseQuestions } from "@/lib/exam-question-parse";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { illustrate } from "@/lib/exam-pictures";
import { OptionLabel, QuestionPicture } from "@/components/exams/question-picture";

interface Question {
  id: string;
  section: string;
  number: number;
  questionText: string;
  optionA: string | null;
  optionB: string | null;
  optionC: string | null;
  optionD: string | null;
  correctAnswer: string | null;
  markingGuide: string | null;
  marks: number;
}

const SELECT = "flex h-12 w-full rounded-lg border-2 border-gold/40 bg-white px-4 text-base font-semibold text-navy shadow-sm focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30";

export function QuestionsClient({
  exams,
  classes,
  canEdit,
}: {
  exams: { id: string; name: string; term: string | null; year: string | null }[];
  classes: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [counts, setCounts] = useState<Record<string, { objective: number; theory: number }>>({});
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [pasted, setPasted] = useState("");
  const [objectiveMarks, setObjectiveMarks] = useState("1");
  const [theoryMarks, setTheoryMarks] = useState("15");
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const parsed = useMemo(() => parseQuestions(pasted), [pasted]);
  const parsedObjective = parsed.filter((q) => q.section === "OBJECTIVE").length;
  const parsedTheory = parsed.length - parsedObjective;

  function fail(err: unknown, fallback: string) {
    setMessage(err instanceof Error && err.message ? err.message : fallback);
  }

  function refreshCounts(nextExam: string, nextClass: string) {
    if (!nextExam || !nextClass) return;
    getQuestionCounts(nextExam, nextClass).then(setCounts).catch(() => setCounts({}));
  }

  function chooseClass(nextClass: string) {
    setClassId(nextClass);
    setSubjectId("");
    setQuestions(null);
    setSubjects([]);
    setMessage("");
    if (!nextClass) return;
    startTransition(async () => {
      try {
        setSubjects(await getClassSubjects(nextClass));
        refreshCounts(examId, nextClass);
      } catch (err) {
        fail(err, "Could not load the subjects for this class.");
      }
    });
  }

  function chooseExam(nextExam: string) {
    setExamId(nextExam);
    setQuestions(null);
    setMessage("");
    refreshCounts(nextExam, classId);
  }

  function load(nextSubject: string) {
    setSubjectId(nextSubject);
    setQuestions(null);
    setMessage("");
    if (!examId || !classId || !nextSubject) return;
    startTransition(async () => {
      try {
        setQuestions(await getQuestionSet(examId, classId, nextSubject));
      } catch (err) {
        fail(err, "Could not load the questions.");
      }
    });
  }

  function handleSave() {
    setMessage("");
    const objMarks = Number(objectiveMarks);
    const thMarks = Number(theoryMarks);
    startTransition(async () => {
      try {
        const res = await saveQuestions({
          examId,
          classId,
          subjectId,
          objectiveMarks: objMarks,
          theoryMarks: thMarks,
          replace,
          questions: parsed,
        });
        setPasted("");
        setReplace(false);
        setMessage(`Saved ${res.saved} questions.`);
        setQuestions(await getQuestionSet(examId, classId, subjectId));
        refreshCounts(examId, classId);
      } catch (err) {
        fail(err, "Could not save the questions. Please try again.");
      }
    });
  }

  function handleDelete(id: string) {
    if (!window.confirm("Delete this question?")) return;
    startTransition(async () => {
      try {
        await deleteQuestion(id);
        setQuestions((prev) => (prev ? prev.filter((q) => q.id !== id) : prev));
        refreshCounts(examId, classId);
      } catch (err) {
        fail(err, "Could not delete the question.");
      }
    });
  }

  const ready = !!examId && !!classId && !!subjectId;
  const objective = (questions ?? []).filter((q) => q.section === "OBJECTIVE");
  const theory = (questions ?? []).filter((q) => q.section === "THEORY");
  const className = classes.find((c) => c.id === classId)?.name ?? "";

  return (
    <div className="space-y-4">
      <Card className="gold-card border-gold/25 shadow-sm">
        <CardContent className="grid gap-5 pt-6 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-base font-bold text-navy">Exam</Label>
            <select value={examId} onChange={(e) => chooseExam(e.target.value)} className={SELECT}>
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
            <Label className="text-base font-bold text-navy">Class</Label>
            <select value={classId} onChange={(e) => chooseClass(e.target.value)} className={SELECT}>
              <option value="">Choose a class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-base font-bold text-navy">Subject</Label>
            <select
              value={subjectId}
              onChange={(e) => load(e.target.value)}
              disabled={!classId}
              className={SELECT}
            >
              <option value="">Choose a subject</option>
              {subjects.map((s) => {
                const c = counts[s.id];
                return (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {c ? ` (${c.objective} obj, ${c.theory} theory)` : ""}
                  </option>
                );
              })}
            </select>
          </div>
        </CardContent>
      </Card>

      {exams.length === 0 && (
        <p className="text-sm text-muted-foreground">
          There is no exam yet. Create one on the Exams page first.
        </p>
      )}

      {message && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{message}</p>}

      {ready && (
        <>
          {canEdit ? (
          <Card>
            <CardContent className="space-y-3 pt-6">
              <div>
                <h2 className="text-lg font-semibold">Paste questions</h2>
                <p className="text-xs text-muted-foreground">
                  Leave a blank line between questions. A question with options A, B, C and D (and
                  a line like &quot;Answer: B&quot;) is objective; anything else is theory.
                </p>
              </div>
              <textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={10}
                placeholder={"1. What is 2 + 2?\nA. 3\nB. 4\nC. 5\nD. 6\nAnswer: B\n\n2. Explain photosynthesis."}
                className="w-full rounded-md border px-3 py-2 text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Marks per objective</Label>
                  <Input
                    type="number"
                    min={1}
                    value={objectiveMarks}
                    onChange={(e) => setObjectiveMarks(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Marks per theory</Label>
                  <Input
                    type="number"
                    min={1}
                    value={theoryMarks}
                    onChange={(e) => setTheoryMarks(e.target.value)}
                  />
                </div>
                <label className="flex items-end gap-2 pb-2 text-sm">
                  <input
                    type="checkbox"
                    checked={replace}
                    onChange={(e) => setReplace(e.target.checked)}
                  />
                  Replace existing questions
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={handleSave} disabled={isPending || parsed.length === 0}>
                  {isPending ? "Saving…" : "Save questions"}
                </Button>
                <span className="text-sm text-muted-foreground">
                  {parsed.length === 0
                    ? "Nothing to save yet"
                    : `${parsedObjective} objective, ${parsedTheory} theory found`}
                </span>
              </div>
            </CardContent>
          </Card>
          ) : (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm print:hidden">
              Read only. Only the administrator or the school manager can add, edit, delete, print or download exam questions.
            </p>
          )}

          <Card className={canEdit ? "" : "print:hidden select-none"}>
            <CardContent className="space-y-4 pt-6">
              <h2 className="text-lg font-semibold">
                Saved questions
                {questions ? ` (${objective.length} objective, ${theory.length} theory)` : ""}
              </h2>
              {questions === null && <p className="text-sm text-muted-foreground">Loading…</p>}
              {questions && questions.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No questions saved for this exam, class and subject yet.
                </p>
              )}
              {objective.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase text-muted-foreground">Objective</h3>
                  {objective.map((q) => {
                    const v = illustrate({
                      className,
                      text: q.questionText,
                      options: [q.optionA, q.optionB, q.optionC, q.optionD],
                      correct: q.correctAnswer,
                      guide: q.markingGuide,
                      withAnswers: true,
                    });
                    return (
                    <div key={q.id} className="rounded-md border p-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-medium">
                          {q.number}. {v.text}
                        </p>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDelete(q.id)}
                            disabled={isPending}
                            className="text-xs text-red-600 underline"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                      {v.picture && (
                        <div className="mt-2">
                          <QuestionPicture picture={v.picture} scale={0.9} />
                        </div>
                      )}
                      <ul className="mt-1 space-y-0.5">
                        {(["A", "B", "C", "D"] as const).map((letter) => (
                          <li
                            key={letter}
                            className={q.correctAnswer === letter ? "font-semibold" : ""}
                          >
                            {letter}. <OptionLabel text={q[`option${letter}` as "optionA"] ?? ""} lower={v.lower} />
                            {q.correctAnswer === letter ? "  ✓" : ""}
                          </li>
                        ))}
                      </ul>
                      {v.answerPicture && (
                        <div className="mt-2 rounded border border-green-300 bg-green-50 p-2">
                          <p className="mb-1 text-xs font-semibold text-green-800">Answer picture (teacher only)</p>
                          <QuestionPicture picture={v.answerPicture} scale={0.8} />
                        </div>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">{q.marks} mark(s)</p>
                    </div>
                    );
                  })}
                </div>
              )}
              {theory.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase text-muted-foreground">Theory</h3>
                  {theory.map((q) => {
                    const v = illustrate({
                      className,
                      text: q.questionText,
                      guide: q.markingGuide,
                      withAnswers: true,
                    });
                    return (
                    <div key={q.id} className="rounded-md border p-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <p className="whitespace-pre-line font-medium">
                          {q.number}. {v.text}
                        </p>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDelete(q.id)}
                            disabled={isPending}
                            className="text-xs text-red-600 underline"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                      {v.picture && (
                        <div className="mt-2">
                          <QuestionPicture picture={v.picture} scale={0.9} />
                        </div>
                      )}
                      {q.markingGuide && <p className="mt-2 whitespace-pre-line rounded bg-muted/40 p-2 text-xs"><strong>Teacher marking guide:</strong> {q.markingGuide}</p>}
                      {v.answerPicture && (
                        <div className="mt-2 rounded border border-green-300 bg-green-50 p-2">
                          <p className="mb-1 text-xs font-semibold text-green-800">Answer picture (teacher only)</p>
                          <QuestionPicture picture={v.answerPicture} scale={0.8} />
                        </div>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">{q.marks} mark(s)</p>
                    </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

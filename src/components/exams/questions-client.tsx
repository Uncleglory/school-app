"use client";

import { useMemo, useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import {
  deleteQuestion,
  getClassSubjects,
  getQuestionCounts,
  getQuestionSet,
  saveQuestions,
  saveQuestionImageUrl,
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
  questionImageUrl: string | null;
}

const SELECT = "flex h-12 w-full rounded-lg border-2 border-gold/40 bg-white px-4 text-base font-semibold text-navy shadow-sm focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30";

function termKey(term: string | null, year: string | null) {
  return term && year ? `${term}::${year}` : "";
}

// Preserve the separate legacy sessions, but route to the correct one after class selection.
function resolveExam(
  exams: { id: string; name: string; term: string | null; year: string | null }[],
  selectedTermKey: string,
  className: string,
) {
  if (!selectedTermKey || !className) return null;
  const [term, year] = selectedTermKey.split("::");
  const candidates = exams.filter((exam) => exam.term === term && exam.year === year);
  const klass = className.toLowerCase().replace(/[^a-z0-9]/g, "");

  if (term === "First Term") {
    if (/^(creche|kg[12]|nursery[123])$/.test(klass)) return candidates.find((e) => e.name.toLowerCase().includes("lower")) ?? null;
    if (/^primary[1-6]$/.test(klass)) return candidates.find((e) => e.name.toLowerCase().includes("primary")) ?? null;
    return candidates.find((e) => !e.name.toLowerCase().includes("lower") && !e.name.toLowerCase().includes("primary")) ?? null;
  }
  if (term === "Second Term") {
    if (/^(creche|kg[12]|nursery[123])$/.test(klass)) return null;
    // The consolidated session contains the latest verified SS2/SS3 sets too.
    return candidates.find((e) => e.name.toLowerCase() === "second term examination 2026/2027")
      ?? candidates.find((e) => !e.name.toLowerCase().includes("— ss2") && !e.name.toLowerCase().includes("— ss3"))
      ?? null;
  }
  return candidates[0] ?? null;
}

function classSortRank(name: string) {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (value === "creche") return 0;
  const match = value.match(/^(kg([12])|nursery([123])|primary([1-6])|jss([1-3])|sss([1-3]))$/);
  if (!match) return 999;
  if (match[2]) return 1 + Number(match[2]);
  if (match[3]) return 3 + Number(match[3]);
  if (match[4]) return 6 + Number(match[4]);
  if (match[5]) return 12 + Number(match[5]);
  return 15 + Number(match[6]);
}

export function QuestionsClient({
  exams,
  classes,
  canEdit,
}: {
  exams: { id: string; name: string; term: string | null; year: string | null }[];
  classes: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const [selectedTermKey, setSelectedTermKey] = useState("");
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
  const [countStatus, setCountStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [isPending, startTransition] = useTransition();

  const parsed = useMemo(() => parseQuestions(pasted), [pasted]);
  const parsedObjective = parsed.filter((q) => q.section === "OBJECTIVE").length;
  const parsedTheory = parsed.length - parsedObjective;

  function fail(err: unknown, fallback: string) {
    setMessage(err instanceof Error && err.message ? err.message : fallback);
  }

  async function refreshCounts(nextExam: string, nextClass: string) {
    if (!nextExam || !nextClass) {
      setCounts({});
      setCountStatus("idle");
      return;
    }
    setCountStatus("loading");
    try {
      const result = await getQuestionCounts(nextExam, nextClass);
      setCounts(result);
      setCountStatus("ready");
    } catch (err) {
      setCounts({});
      setCountStatus("error");
      fail(err, "Question totals could not be loaded. Your saved questions have not been changed.");
    }
  }

  function chooseClass(nextClass: string) {
    setClassId(nextClass);
    setSubjectId("");
    setQuestions(null);
    setSubjects([]);
    setMessage("");
    setCounts({});
    setCountStatus("idle");
    if (!nextClass) return;
    startTransition(async () => {
      try {
        setSubjects(await getClassSubjects(nextClass));
        const nextClassName = classes.find((item) => item.id === nextClass)?.name ?? "";
        refreshCounts(resolveExam(exams, selectedTermKey, nextClassName)?.id ?? "", nextClass);
      } catch (err) {
        fail(err, "Could not load the subjects for this class.");
      }
    });
  }

  function chooseExam(nextExam: string) {
    setSelectedTermKey(nextExam);
    setSubjectId("");
    setQuestions(null);
    setMessage("");
    setCounts({});
    refreshCounts(resolveExam(exams, nextExam, selectedClassName)?.id ?? "", classId);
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

  function handleQuestionImageUpload(questionId: string, file: File) {
    if (!file.type.startsWith("image/")) {
      setMessage("Please choose an image file.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setMessage("Please choose an image smaller than 8 MB.");
      return;
    }
    setMessage("");
    startTransition(async () => {
      try {
        const classSlug = selectedClassName.toLowerCase().replace(/[^a-z0-9]/g, "");
        const subjectSlug = selectedSubjectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const blob = await upload(`exam-questions/${classSlug}-${subjectSlug}/${questionId}-${file.name}`, file, {
          access: "public",
          handleUploadUrl: "/api/upload",
          multipart: false,
        });
        await saveQuestionImageUrl(questionId, blob.url);
        setQuestions((prev) =>
          prev ? prev.map((q) => q.id === questionId ? { ...q, questionImageUrl: blob.url } : q) : prev
        );
        setMessage("Question picture uploaded and attached successfully.");
      } catch (err) {
        fail(err, "Could not upload or attach the question picture.");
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

  const selectedClassName = classes.find((item) => item.id === classId)?.name ?? "";
  const selectedExam = resolveExam(exams, selectedTermKey, selectedClassName);
  const examId = selectedExam?.id ?? "";
  const ready = !!examId && !!classId && !!subjectId;
  const selectedSubjectName = subjects.find((item) => item.id === subjectId)?.name ?? "";
  const showLowerClassImages = /^(creche|kg\s*1|kg\s*2|nursery\s*1|nursery\s*2|nursery\s*3)$/i.test(selectedClassName.trim());
  const termOptionMap = new Map<string, { key: string; term: string; year: string }>();
  for (const exam of exams) {
    if (!exam.term || !exam.year) continue;
    const key = termKey(exam.term, exam.year);
    termOptionMap.set(key, { key, term: exam.term, year: exam.year });
  }
  const termOptions = Array.from(termOptionMap.values()).sort((a, b) => {
    const rank = (term: string) => term.toLowerCase().includes("first") ? 0 : term.toLowerCase().includes("second") ? 1 : 2;
    return rank(a.term) - rank(b.term) || b.year.localeCompare(a.year);
  });
  const orderedClasses = [...classes].sort((a, b) => classSortRank(a.name) - classSortRank(b.name) || a.name.localeCompare(b.name));
  const objective = (questions ?? []).filter((q) => q.section === "OBJECTIVE");
  const theory = (questions ?? []).filter((q) => q.section === "THEORY");
  const totalMarks = (questions ?? []).reduce((sum, q) => sum + Number(q.marks || 0), 0);
  const className = classes.find((c) => c.id === classId)?.name ?? "";

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 pb-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#071b3a] via-[#102f59] to-[#17456b] p-5 text-white shadow-xl ring-1 ring-white/10 sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full border-[24px] border-white/5" />
        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">Glory Schools · Assessment Centre</p>
            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Question Management</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100">Build and review examination papers by exam, class and subject. Existing question records and answer keys remain under your control.</p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:min-w-[330px]">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur sm:p-4">
              <p className="text-[11px] font-medium text-blue-100 sm:text-xs">Objective</p>
              <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{questions ? objective.length : "—"}</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur sm:p-4">
              <p className="text-[11px] font-medium text-blue-100 sm:text-xs">Theory</p>
              <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{questions ? theory.length : "—"}</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur sm:p-4">
              <p className="text-[11px] font-medium text-blue-100 sm:text-xs">Total marks</p>
              <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{questions ? totalMarks : "—"}</p>
            </div>
          </div>
        </div>
      </section>
      <Card className="overflow-hidden rounded-3xl border-slate-200 bg-white shadow-sm ring-1 ring-slate-900/[0.03]">
        <div className="border-b border-slate-100 bg-slate-50/80 px-5 py-4 sm:px-6">
          <p className="text-sm font-bold text-slate-900">Choose examination paper</p>
          <p className="mt-1 text-xs text-slate-500">Select the examination, class and subject in that order.</p>
        </div>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
          <div className="space-y-1.5">
            <Label className="text-base font-bold text-navy">Exam</Label>
            <select value={selectedTermKey} onChange={(e) => chooseExam(e.target.value)} className={SELECT}>
              <option value="">Choose a term</option>
              {termOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.term} Examination · {option.year}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-500">One choice per term. The correct class paper is selected automatically.</p>
          </div>
          <div className="space-y-1.5">
            <Label className="text-base font-bold text-navy">Class</Label>
            <select value={classId} onChange={(e) => chooseClass(e.target.value)} className={SELECT}>
              <option value="">Choose a class</option>
              {orderedClasses.map((c) => (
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

      {selectedTermKey && classId && !selectedExam && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          A question bank has not yet been loaded for {selectedClassName} in {selectedTermKey.split("::")[0]}. The existing term and class records have been left unchanged.
        </p>
      )}

      {ready && (
        <section className="grid gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-blue-700">Current selection</p>
            <p className="mt-1 truncate text-base font-bold text-slate-900">{selectedExam?.term || selectedExam?.name} <span className="text-slate-400">/</span> {selectedClassName} <span className="text-slate-400">/</span> {selectedSubjectName}</p>
            <p className="mt-1 text-xs text-slate-600">{selectedExam?.year || "Academic year not specified"} · {showLowerClassImages ? "Picture-supported lower-class paper" : "Examination paper"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-full border border-blue-200 bg-white px-3 py-1.5 text-blue-800">{countStatus === "loading" ? "Refreshing totals…" : `${counts[subjectId]?.objective ?? objective.length} objective`}</span>
            <span className="rounded-full border border-blue-200 bg-white px-3 py-1.5 text-blue-800">{countStatus === "loading" ? " " : `${counts[subjectId]?.theory ?? theory.length} theory`}</span>
          </div>
        </section>
      )}

      {exams.length === 0 && (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          No examination sessions were supplied to this page. Please check the Exams page or your account access.
        </p>
      )}
      {classes.length === 0 && (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          No classes are available for this account. If you are a teacher, confirm that classes have been assigned to your account.
        </p>
      )}
      {countStatus === "loading" && <p role="status" className="text-xs text-muted-foreground">Checking saved question totals…</p>}
      {countStatus === "error" && <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">Question totals could not be retrieved. You can still select a subject and try loading its saved questions.</p>}

      {message && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{message}</p>}

      {ready && (
        <>
          {canEdit ? (
          <Card className="overflow-hidden rounded-3xl border-slate-200 shadow-sm">
            <CardContent className="space-y-5 p-5 sm:p-6">
              <div>
                <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-lg font-black text-amber-900">01</span><div><h2 className="text-lg font-bold text-navy">Add questions to this paper</h2><p className="text-xs text-muted-foreground">Paste a prepared set and review the detected question types before saving.</p></div></div>
                <p className="text-xs text-muted-foreground">
                  Leave a blank line between questions. A question with options A, B, C and D (and
                  a line like &quot;Answer: B&quot;) is objective; anything else is theory.
                </p>
              </div>
              <textarea
                aria-label="Paste examination questions"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={10}
                placeholder={"1. What is 2 + 2?\nA. 3\nB. 4\nC. 5\nD. 6\nAnswer: B\n\n2. Explain photosynthesis."}
                className="min-h-56 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 shadow-inner outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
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
              Read only. Only the administrator can add, edit, delete, print or download exam questions.
            </p>
          )}

          <Card className={`overflow-hidden rounded-3xl border-slate-200 shadow-sm ${canEdit ? "" : "print:hidden select-none"}`}>
            <CardContent className="space-y-5 p-5 sm:p-6">
              <h2 className="text-lg font-bold text-navy">
                Saved questions
                {questions ? ` (${objective.length} objective, ${theory.length} theory)` : ""}
              </h2>
              {questions === null && <p className="text-sm text-muted-foreground">Select a subject to load its saved questions.</p>}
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
                    <div key={q.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm transition hover:border-blue-200 hover:shadow-md">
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
                      {showLowerClassImages && canEdit && (
                        <div className="mt-3 rounded-lg border border-dashed border-amber-400 bg-amber-50 p-3">
                          <Label className="mb-2 block text-xs font-bold text-amber-950">
                            Question picture
                          </Label>
                          {q.questionImageUrl && (
                            <img src={q.questionImageUrl} alt={`Illustration for question ${q.number}`} className="mb-2 max-h-44 rounded-md border bg-white object-contain" />
                          )}
                          <Input
                            type="file"
                            accept="image/*"
                            disabled={isPending}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleQuestionImageUpload(q.id, file);
                              e.currentTarget.value = "";
                            }}
                          />
                          <p className="mt-1 text-xs text-amber-900">Upload one clear picture for this question. Maximum 8 MB.</p>
                        </div>
                      )}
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
                    <div key={q.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm transition hover:border-blue-200 hover:shadow-md">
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
                      {showLowerClassImages && canEdit && (
                        <div className="mt-3 rounded-lg border border-dashed border-amber-400 bg-amber-50 p-3">
                          <Label className="mb-2 block text-xs font-bold text-amber-950">Theory question picture</Label>
                          {q.questionImageUrl && (
                            <img src={q.questionImageUrl} alt={`Illustration for theory question ${q.number}`} className="mb-2 max-h-44 rounded-md border bg-white object-contain" />
                          )}
                          <Input
                            type="file"
                            accept="image/*"
                            disabled={isPending}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleQuestionImageUpload(q.id, file);
                              e.currentTarget.value = "";
                            }}
                          />
                          <p className="mt-1 text-xs text-amber-900">Upload one clear picture for this theory question. Maximum 8 MB.</p>
                        </div>
                      )}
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

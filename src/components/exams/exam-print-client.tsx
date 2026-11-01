"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  getExamSummaryForClass,
  getPrintablePaper,
} from "@/server/actions/exam-print";
import { printElement } from "@/components/print/print-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Printer } from "lucide-react";

type Summary = Awaited<ReturnType<typeof getExamSummaryForClass>>;
type Paper = Awaited<ReturnType<typeof getPrintablePaper>>;

const SELECT = "flex h-9 w-full rounded-md border px-3 text-sm";

export function ExamPrintClient({
  classes,
  initialClassId = "",
  initialExamId = "",
  initialSubjectId = "",
}: {
  classes: { id: string; name: string }[];
  initialClassId?: string;
  initialExamId?: string;
  initialSubjectId?: string;
}) {
  const [classId, setClassId] = useState(initialClassId);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const printRef = useRef<HTMLDivElement>(null);

  function loadSummary(nextClass: string) {
    setClassId(nextClass);
    setSummary(null);
    setPaper(null);
    setMessage("");
    if (!nextClass) return;
    startTransition(async () => {
      try {
        const data = await getExamSummaryForClass(nextClass);
        setSummary(data);
        if (data.exams.length === 0) {
          setMessage("No exam papers are ready for this class yet.");
        }
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Could not load papers.");
      }
    });
  }

  function loadPaper(examId: string, subjectId: string) {
    if (!classId || !examId || !subjectId) return;
    setPaper(null);
    setMessage("");
    startTransition(async () => {
      try {
        const data = await getPrintablePaper(examId, classId, subjectId);
        setPaper(data);
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Could not load paper.");
      }
    });
  }

  useEffect(() => {
    if (initialClassId) loadSummary(initialClassId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (summary && initialExamId && initialSubjectId) {
      loadPaper(initialExamId, initialSubjectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  function handlePrint() {
    if (!paper || !printRef.current) return;
    const title = `${paper.subject.name} — ${paper.className} — ${paper.exam.name}`;
    printElement(printRef.current, title);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Class</Label>
            <select
              value={classId}
              onChange={(e) => loadSummary(e.target.value)}
              className={SELECT}
            >
              <option value="">Choose a class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <p className="self-end text-sm text-muted-foreground">
            Only papers already loaded in the app are shown. Marking guides and
            answers are never included on the printed sheet.
          </p>
        </CardContent>
      </Card>

      {message && (
        <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{message}</p>
      )}

      {isPending && !paper && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}

      {summary && summary.exams.length > 0 && !paper && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">
            Ready papers for {summary.className}
          </h2>
          {summary.exams.map((exam) => (
            <Card key={exam.examId}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {exam.examName}
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {exam.year}
                    {exam.term ? ` · ${exam.term}` : ""}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {exam.papers.map((p) => (
                  <div
                    key={p.subjectId}
                    className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0"
                  >
                    <div>
                      <span className="font-medium">{p.subjectName}</span>
                      <span className="ml-2 text-sm text-muted-foreground">
                        {p.objective} obj · {p.theory} theory · {p.totalMarks} marks
                      </span>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => loadPaper(exam.examId, p.subjectId)}
                      disabled={isPending}
                    >
                      <Printer className="mr-1.5 h-4 w-4" />
                      Prepare print
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {paper && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <Button variant="outline" size="sm" onClick={() => setPaper(null)}>
              ← Back to list
            </Button>
            <Button size="sm" onClick={handlePrint}>
              <Printer className="mr-1.5 h-4 w-4" />
              Print this paper
            </Button>
          </div>

          <div
            ref={printRef}
            className="rounded-md border bg-white p-6 text-black shadow-sm"
          >
            <div className="mb-6 border-b pb-4 text-center">
              <h1 className="text-xl font-bold tracking-tight">
                Glory Schools, Okuku
              </h1>
              <p className="mt-1 text-sm">
                {paper.exam.name}
                {paper.exam.term ? ` · ${paper.exam.term}` : ""} · {" "}
                {paper.exam.year}
              </p>
              <p className="mt-2 text-base font-semibold">
                {paper.subject.name}
                {paper.subject.code ? ` (${paper.subject.code})` : ""} —{" "}
                {paper.className}
              </p>
              <p className="mt-1 text-xs text-gray-600">
                {paper.questionCount} questions · Total marks: {paper.totalMarks}
              </p>
              <p className="mt-3 text-left text-xs">
                Name: _______________________________ &nbsp;&nbsp; Admission No:
                ______________ &nbsp;&nbsp; Date: ____________
              </p>
            </div>

            {paper.objective.length > 0 && (
              <section className="mb-6">
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wide">
                  Section A — Objective
                </h2>
                <ol className="space-y-4">
                  {paper.objective.map((q) => (
                    <li key={`obj-${q.number}`} className="text-sm">
                      <p className="font-medium">
                        {q.number}. {q.questionText}{" "}
                        <span className="text-xs font-normal text-gray-500">
                          ({q.marks} mark{q.marks === 1 ? "" : "s"})
                        </span>
                      </p>
                      <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 pl-4 text-sm">
                        {q.optionA && <span>A. {q.optionA}</span>}
                        {q.optionB && <span>B. {q.optionB}</span>}
                        {q.optionC && <span>C. {q.optionC}</span>}
                        {q.optionD && <span>D. {q.optionD}</span>}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {paper.theory.length > 0 && (
              <section>
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wide">
                  Section B — Theory
                </h2>
                <ol className="space-y-5">
                  {paper.theory.map((q) => (
                    <li key={`th-${q.number}`} className="text-sm">
                      <p className="font-medium">
                        {q.number}. {q.questionText}{" "}
                        <span className="text-xs font-normal text-gray-500">
                          ({q.marks} mark{q.marks === 1 ? "" : "s"})
                        </span>
                      </p>
                      <div className="mt-2 h-16 border-b border-dashed border-gray-300" />
                      <div className="mt-1 h-16 border-b border-dashed border-gray-300" />
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <p className="mt-8 text-center text-xs text-gray-500">
              End of paper — printed from Glory Schools 360
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

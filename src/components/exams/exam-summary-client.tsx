"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { getExamSummaryForClass } from "@/server/actions/exam-print";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Printer, FileText, BookOpen, Loader2 } from "lucide-react";

type Summary = Awaited<ReturnType<typeof getExamSummaryForClass>>;

const SELECT =
  "flex h-12 w-full rounded-lg border-2 border-gold/40 bg-white px-4 text-base font-semibold text-navy shadow-sm focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30";

export function ExamSummaryClient({
  classes,
  canPrint,
}: {
  classes: { id: string; name: string }[];
  canPrint: boolean;
}) {
  const [classId, setClassId] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  function load(nextClass: string) {
    setClassId(nextClass);
    setSummary(null);
    setMessage("");
    if (!nextClass) return;
    startTransition(async () => {
      try {
        const data = await getExamSummaryForClass(nextClass);
        setSummary(data);
        if (data.exams.length === 0) {
          setMessage("No exam papers have been loaded for this class yet.");
        }
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Could not load summary.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="gold-card rounded-xl border border-gold/25 bg-white p-6 shadow-sm">
        <div className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-2">
            <Label className="text-base font-bold text-navy">Choose class</Label>
            <select
              value={classId}
              onChange={(e) => load(e.target.value)}
              className={SELECT}
            >
              <option value="">Select a class…</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {canPrint && (
            <Link href="/dashboard/exams/print">
              <Button className="h-12 bg-gold px-5 text-base font-bold text-navy hover:bg-gold/90">
                <Printer className="mr-2 h-5 w-5" />
                Print Exam
              </Button>
            </Link>
          )}
        </div>
      </div>

      {message && (
        <p className="rounded-lg border border-gold/30 bg-secondary px-4 py-3 text-base font-medium text-navy">
          {message}
        </p>
      )}

      {isPending && (
        <p className="flex items-center gap-2 text-base font-medium text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-gold" />
          Loading papers…
        </p>
      )}

      {summary && summary.exams.length > 0 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <BookOpen className="h-6 w-6 text-gold" />
            <h2 className="font-display text-2xl font-bold text-navy">
              Papers for {summary.className}
            </h2>
            <span className="rounded-full bg-gold/20 px-3 py-1 text-sm font-bold text-navy">
              {summary.exams.reduce((n, e) => n + e.papers.length, 0)} papers
            </span>
          </div>

          {summary.exams.map((exam) => (
            <div
              key={exam.examId}
              className="gold-card overflow-hidden rounded-xl border border-gold/20 bg-white shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/20 bg-navy px-5 py-4 text-ivory">
                <div>
                  <h3 className="text-lg font-bold tracking-tight">{exam.examName}</h3>
                  <p className="mt-0.5 text-sm font-medium text-gold-soft">
                    {exam.year}
                    {exam.term ? ` · ${exam.term}` : ""}
                    {" · "}
                    {exam.examType.replace(/_/g, " ")}
                    {exam.isPublished ? " · Published" : " · Draft"}
                  </p>
                </div>
                <span className="rounded-md bg-gold px-3 py-1 text-sm font-bold text-navy">
                  {exam.papers.length} subject{exam.papers.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-base">
                  <thead>
                    <tr className="border-b border-gold/20 bg-secondary/60 text-left text-navy">
                      <th className="px-5 py-3 font-bold">Subject</th>
                      <th className="px-3 py-3 font-bold">Objective</th>
                      <th className="px-3 py-3 font-bold">Theory</th>
                      <th className="px-3 py-3 font-bold">Marks</th>
                      <th className="px-5 py-3 text-right font-bold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exam.papers.map((p) => (
                      <tr
                        key={p.subjectId}
                        className="border-b border-gold/10 last:border-0 hover:bg-secondary/40"
                      >
                        <td className="px-5 py-4 font-bold text-navy">
                          {p.subjectName}
                          {p.subjectCode ? (
                            <span className="ml-2 text-sm font-semibold text-muted-foreground">
                              ({p.subjectCode})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-4 font-semibold">{p.objective}</td>
                        <td className="px-3 py-4 font-semibold">{p.theory}</td>
                        <td className="px-3 py-4 font-semibold">{p.totalMarks}</td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Link
                              href={`/dashboard/exams/questions?exam=${exam.examId}&class=${classId}&subject=${p.subjectId}`}
                              className="inline-flex h-10 items-center gap-1.5 rounded-lg border-2 border-navy/15 px-3 text-sm font-bold text-navy hover:bg-secondary"
                            >
                              <FileText className="h-4 w-4 text-gold" />
                              View
                            </Link>
                            <Link
                              href={`/dashboard/exams/print?class=${classId}&exam=${exam.examId}&subject=${p.subjectId}`}
                              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-gold px-3 text-sm font-bold text-navy hover:bg-gold/90"
                            >
                              <Printer className="h-4 w-4" />
                              Print
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

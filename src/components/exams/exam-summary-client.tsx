"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { getExamSummaryForClass } from "@/server/actions/exam-print";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Printer, FileText } from "lucide-react";

type Summary = Awaited<ReturnType<typeof getExamSummaryForClass>>;

const SELECT = "flex h-9 w-full rounded-md border px-3 text-sm";

export function ExamSummaryClient({
  classes,
}: {
  classes: { id: string; name: string }[];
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
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Class</Label>
            <select
              value={classId}
              onChange={(e) => load(e.target.value)}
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
          <div className="flex items-end">
            <Link href="/dashboard/exams/print">
              <Button variant="outline" size="sm">
                <Printer className="mr-1.5 h-4 w-4" />
                Go to Print Exam
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      {message && (
        <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{message}</p>
      )}

      {isPending && (
        <p className="text-sm text-muted-foreground">Loading papers…</p>
      )}

      {summary && summary.exams.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">
            Papers for {summary.className}
          </h2>
          {summary.exams.map((exam) => (
            <Card key={exam.examId}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {exam.examName}
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {exam.year}
                    {exam.term ? ` · ${exam.term}` : ""}
                    {" · "}
                    {exam.examType.replace(/_/g, " ")}
                    {exam.isPublished ? " · Published" : " · Draft"}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="pb-2 font-medium">Subject</th>
                      <th className="pb-2 font-medium">Objective</th>
                      <th className="pb-2 font-medium">Theory</th>
                      <th className="pb-2 font-medium">Total marks</th>
                      <th className="pb-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exam.papers.map((p) => (
                      <tr key={p.subjectId} className="border-b last:border-0">
                        <td className="py-2.5 font-medium">
                          {p.subjectName}
                          {p.subjectCode ? (
                            <span className="ml-1 text-xs text-muted-foreground">
                              ({p.subjectCode})
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5">{p.objective}</td>
                        <td className="py-2.5">{p.theory}</td>
                        <td className="py-2.5">{p.totalMarks}</td>
                        <td className="py-2.5 text-right space-x-2">
                          <Link
                            href={`/dashboard/exams/questions?exam=${exam.examId}&class=${classId}&subject=${p.subjectId}`}
                            className="inline-flex items-center text-sm underline"
                          >
                            <FileText className="mr-1 h-3.5 w-3.5" />
                            View
                          </Link>
                          <Link
                            href={`/dashboard/exams/print?class=${classId}&exam=${exam.examId}&subject=${p.subjectId}`}
                            className="inline-flex items-center text-sm underline"
                          >
                            <Printer className="mr-1 h-3.5 w-3.5" />
                            Print
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

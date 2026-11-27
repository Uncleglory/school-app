"use client";

import { useState, useTransition } from "react";
import { createExam, enterResult, publishExam, getResultsForExam } from "@/server/actions/exams";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Plus, BookOpen, Eye, CalendarDays, ClipboardList, CheckCircle2, FileText, X } from "lucide-react";

type Exam = {
  id: string;
  name: string;
  type: string;
  isPublished: boolean;
  startDate: string;
  endDate: string;
  academicYear: { name: string };
  term: { name: string } | null;
  _count: { results: number };
};

interface Props {
  exams: Exam[];
  years: { id: string; name: string }[];
  terms: { id: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  classes: { id: string; name: string }[];
  students: { id: string; firstName: string; lastName: string; admissionNo: string; class: { name: string } | null }[];
  userRole: string;
}

const fieldClass = "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export function ExamsClient({ exams, years, terms, subjects, students, userRole }: Props) {
  const [isPending, startTransition] = useTransition();
  const [showCreate, setShowCreate] = useState(false);
  const [enterMode, setEnterMode] = useState(false);
  const [selectedExam, setSelectedExam] = useState<string>("");
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<any[]>([]);

  const canManage = ["ADMIN", "MANAGER", "TEACHER"].includes(userRole);
  const publishedCount = exams.filter((exam) => exam.isPublished).length;
  const draftCount = exams.length - publishedCount;
  const resultCount = exams.reduce((sum, exam) => sum + exam._count.results, 0);

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await createExam({
          name: fd.get("name") as string,
          type: fd.get("type") as any,
          academicYearId: fd.get("academicYearId") as string,
          termId: (fd.get("termId") as string) || undefined,
          startDate: fd.get("startDate") as string,
          endDate: fd.get("endDate") as string,
        });
        setShowCreate(false);
        setMessage("Exam created");
      } catch (err: any) {
        setMessage(err.message);
      }
    });
  }

  function handleEnterMark(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await enterResult({
          examId: fd.get("examId") as string,
          studentId: fd.get("studentId") as string,
          subjectId: fd.get("subjectId") as string,
          score: Number(fd.get("score")),
          maxScore: Number(fd.get("maxScore") || 100),
          remark: (fd.get("remark") as string) || undefined,
        });
        setMessage("Mark saved");
        (e.target as HTMLFormElement).reset();
      } catch (err: any) {
        setMessage(err.message);
      }
    });
  }

  function handleViewResults(examId: string) {
    startTransition(async () => {
      const data = await getResultsForExam(examId);
      setResults(JSON.parse(JSON.stringify(data)));
      setSelectedExam(examId);
    });
  }

  function handlePublish(examId: string) {
    startTransition(async () => {
      await publishExam(examId);
      setMessage("Results published");
    });
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[28px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-24 h-52 w-52 rounded-full bg-blue-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100">
              <ClipboardList className="h-3.5 w-3.5" /> ACADEMIC MANAGEMENT
            </div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Examination centre</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/85 sm:text-base">
              Organise examination periods, record student marks and review results from one workspace.
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button className="h-11 rounded-xl bg-white px-4 font-semibold text-blue-950 hover:bg-blue-50" onClick={() => { setShowCreate(!showCreate); setEnterMode(false); }}>
                <Plus className="mr-2 h-4 w-4" /> New examination
              </Button>
              <Button variant="outline" className="h-11 rounded-xl border-white/30 bg-white/10 px-4 text-white hover:bg-white/20 hover:text-white" onClick={() => { setEnterMode(!enterMode); setShowCreate(false); }}>
                <BookOpen className="mr-2 h-4 w-4" /> Enter marks
              </Button>
            </div>
          )}
        </div>
      </section>

      {message && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900" role="status">
          <span>{message}</span>
          <button className="rounded-md p-1 hover:bg-blue-100" aria-label="Dismiss message" onClick={() => setMessage("")}><X className="h-4 w-4" /></button>
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Examinations", value: exams.length, hint: "All examination periods", icon: CalendarDays, tone: "bg-blue-50 text-blue-700" },
          { label: "Published", value: publishedCount, hint: "Visible as published", icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
          { label: "Drafts", value: draftCount, hint: "Not yet published", icon: FileText, tone: "bg-amber-50 text-amber-700" },
          { label: "Results recorded", value: resultCount, hint: "Across all examinations", icon: ClipboardList, tone: "bg-violet-50 text-violet-700" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="rounded-2xl border-slate-200 shadow-sm">
              <CardContent className="flex items-center gap-3 p-4 sm:p-5">
                <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", item.tone)}><Icon className="h-5 w-5" /></div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">{item.label}</p>
                  <p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">{item.value.toLocaleString()}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{item.hint}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {showCreate && canManage && (
        <Card className="rounded-2xl border-blue-100 shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="flex items-center gap-2 text-base"><Plus className="h-4 w-4 text-blue-700" /> Create examination</CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5"><Label>Name</Label><Input name="name" placeholder="First Term Examination" required className="h-11 rounded-xl" /></div>
              <div className="space-y-1.5"><Label>Type</Label><select name="type" className={fieldClass}><option value="CONTINUOUS_ASSESSMENT">Continuous Assessment</option><option value="MID_TERM">Mid-Term</option><option value="FINAL">Final</option><option value="MOCK">Mock</option><option value="OTHER">Other</option></select></div>
              <div className="space-y-1.5"><Label>Academic Year</Label><select name="academicYearId" required className={fieldClass}>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Term</Label><select name="termId" className={fieldClass}><option value="">— Select term —</option>{terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Start date</Label><Input name="startDate" type="date" required className="h-11 rounded-xl" /></div>
              <div className="space-y-1.5"><Label>End date</Label><Input name="endDate" type="date" required className="h-11 rounded-xl" /></div>
              <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
                <Button type="submit" disabled={isPending} className="rounded-xl">{isPending ? "Creating..." : "Create examination"}</Button>
                <Button type="button" variant="outline" className="rounded-xl" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {enterMode && canManage && (
        <Card className="rounded-2xl border-blue-100 shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-4"><CardTitle className="flex items-center gap-2 text-base"><BookOpen className="h-4 w-4 text-blue-700" /> Enter student marks</CardTitle></CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleEnterMark} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5"><Label>Examination</Label><select name="examId" required className={fieldClass}>{exams.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Student</Label><select name="studentId" required className={fieldClass}>{students.map((s) => <option key={s.id} value={s.id}>{s.lastName} {s.firstName} ({s.class?.name})</option>)}</select></div>
              <div className="space-y-1.5"><Label>Subject</Label><select name="subjectId" required className={fieldClass}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Score</Label><Input name="score" type="number" min="0" step="0.01" required className="h-11 rounded-xl" /></div>
              <div className="space-y-1.5"><Label>Maximum score</Label><Input name="maxScore" type="number" defaultValue={100} min="1" className="h-11 rounded-xl" /></div>
              <div className="space-y-1.5"><Label>Remark</Label><Input name="remark" placeholder="Optional" className="h-11 rounded-xl" /></div>
              <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" disabled={isPending} className="rounded-xl">{isPending ? "Saving..." : "Save mark"}</Button></div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-6">
          <div><CardTitle className="text-base">All examinations</CardTitle><p className="mt-1 text-xs text-slate-500">Review examination periods and open their recorded results</p></div>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{exams.length} total</span>
        </CardHeader>
        <CardContent className="p-0">
          {exams.length === 0 ? (
            <div className="px-6 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500"><CalendarDays className="h-6 w-6" /></div><p className="mt-3 font-semibold text-slate-800">No examinations yet</p><p className="mt-1 text-sm text-slate-500">Create an examination to begin managing assessment records.</p></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-5 py-3 font-semibold">Examination</th><th className="px-4 py-3 font-semibold">Type</th><th className="px-4 py-3 font-semibold">Year / Term</th><th className="px-4 py-3 font-semibold">Results</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-5 py-3 text-right font-semibold">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exams.map((e) => (
                    <tr key={e.id} className="transition hover:bg-blue-50/40">
                      <td className="px-5 py-4"><p className="font-semibold text-slate-900">{e.name}</p><p className="mt-1 text-xs text-slate-500">{e.startDate} – {e.endDate}</p></td>
                      <td className="px-4 py-4 text-slate-600">{e.type.replace(/_/g, " ")}</td>
                      <td className="px-4 py-4 text-slate-600">{e.academicYear.name}{e.term ? ` · ${e.term.name}` : ""}</td>
                      <td className="px-4 py-4"><span className="font-semibold text-slate-800">{e._count.results}</span><span className="ml-1 text-xs text-slate-500">records</span></td>
                      <td className="px-4 py-4"><span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", e.isPublished ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}><span className={cn("h-1.5 w-1.5 rounded-full", e.isPublished ? "bg-emerald-500" : "bg-amber-500")} />{e.isPublished ? "Published" : "Draft"}</span></td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <Button size="sm" variant="outline" className="h-9 rounded-lg" disabled={isPending} onClick={() => handleViewResults(e.id)}><Eye className="mr-1.5 h-3.5 w-3.5" /> View results</Button>
                        {["ADMIN", "MANAGER"].includes(userRole) && !e.isPublished && <Button size="sm" variant="outline" className="ml-2 h-9 rounded-lg border-emerald-200 text-emerald-700 hover:bg-emerald-50" disabled={isPending} onClick={() => handlePublish(e.id)}>Publish</Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {results.length > 0 && (
        <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-6"><CardTitle className="text-base">Results — {exams.find((e) => e.id === selectedExam)?.name}</CardTitle><p className="text-xs text-slate-500">Student-level marks and report card access</p></CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Student</th><th className="px-4 py-3 font-semibold">Subject</th><th className="px-4 py-3 font-semibold">Score</th><th className="px-4 py-3 font-semibold">Grade</th><th className="px-5 py-3 text-right font-semibold">Report card</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {results.map((r: any) => <tr key={r.id} className="hover:bg-slate-50"><td className="px-5 py-3 font-medium text-slate-800">{r.student.lastName} {r.student.firstName}</td><td className="px-4 py-3 text-slate-600">{r.subject.name}</td><td className="px-4 py-3 tabular-nums">{Number(r.score)} / {Number(r.maxScore)}</td><td className="px-4 py-3 font-semibold">{r.grade}</td><td className="px-5 py-3 text-right"><Button size="sm" variant="ghost" className="rounded-lg text-blue-700" asChild><a href={`/dashboard/exams/report-card?studentId=${r.studentId}&examId=${selectedExam}`} target="_blank" rel="noopener noreferrer">Open</a></Button></td></tr>)}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

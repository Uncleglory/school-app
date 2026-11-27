import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getExams } from "@/server/actions/exams";
import { getClasses } from "@/server/actions/attendance";
import { db } from "@/lib/db";
import { getTeacherAssignments } from "@/server/teacher-access";
import { QuestionsClient } from "@/components/exams/questions-client";
import { canBulkImportExamPapers, canManageExamQuestions } from "@/lib/exam-permissions";
import { BookOpen, ClipboardList, FileStack, GraduationCap, Printer, Upload } from "lucide-react";

export default async function ExamQuestionsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  // Teachers see every class they are assigned to (form class or subject teaching),
  // not just their own form class like the attendance list does.
  const exams = await getExams();
  const classes =
    session.user.role === "TEACHER"
      ? await db.class.findMany({
          where: { id: { in: (await getTeacherAssignments(session.user.id)).classIds } },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : await getClasses();

  const published = exams.filter((exam) => exam.isPublished).length;
  const drafts = exams.length - published;
  const canManage = canManageExamQuestions(session.user.role);

  const shortcuts = [
    { href: "/dashboard/exams/by-class", label: "Papers by class", detail: "Review subject coverage", icon: GraduationCap },
    { href: "/dashboard/exams/print", label: "Print examinations", detail: "Prepare paper copies", icon: Printer },
    ...(canBulkImportExamPapers(session.user.role)
      ? [{ href: "/dashboard/exams/bulk-import", label: "Bulk import", detail: "Load papers in batches", icon: Upload }]
      : []),
    ...(session.user.role === "ADMIN"
      ? [{ href: "/dashboard/exams/controlled-replacement", label: "Controlled replacement", detail: "Manage SS2 / SS3 corrections", icon: FileStack }]
      : []),
  ];

  return (
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-br from-[#101d3b] via-[#172b52] to-[#263b65] px-5 py-7 text-white shadow-lg sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border-[28px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-28 right-1/4 h-64 w-64 rounded-full bg-gold/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-white/5 px-3 py-1 text-xs font-bold uppercase tracking-[0.18em] text-gold">
              <BookOpen className="h-3.5 w-3.5" /> Glory Schools · Academic workspace
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">Examinations</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-white/75 sm:text-base">
              Manage examination papers, question banks, class coverage and printing from one organised workspace.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-[#17233f]">Question management</span>
              <Link href="/dashboard/exams/by-class" className="rounded-lg border border-white/25 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">Explore papers by class</Link>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 xl:min-w-[390px]">
            <div className="rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm sm:p-4">
              <ClipboardList className="mb-3 h-5 w-5 text-gold" />
              <p className="text-2xl font-bold tabular-nums sm:text-3xl">{exams.length}</p>
              <p className="mt-1 text-[11px] font-semibold text-white/65 sm:text-xs">Exam sessions</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm sm:p-4">
              <BookOpen className="mb-3 h-5 w-5 text-emerald-300" />
              <p className="text-2xl font-bold tabular-nums sm:text-3xl">{published}</p>
              <p className="mt-1 text-[11px] font-semibold text-white/65 sm:text-xs">Published</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm sm:p-4">
              <FileStack className="mb-3 h-5 w-5 text-amber-300" />
              <p className="text-2xl font-bold tabular-nums sm:text-3xl">{drafts}</p>
              <p className="mt-1 text-[11px] font-semibold text-white/65 sm:text-xs">Drafts</p>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {shortcuts.map(({ href, label, detail, icon: Icon }) => (
          <Link key={href} href={href} className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-gold/50 hover:shadow-md">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#172b52]/[0.07] text-[#172b52] transition group-hover:bg-gold/20"><Icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-slate-900">{label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{detail}</span>
            </span>
            <span className="text-lg text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-gold">→</span>
          </Link>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Question bank & paper workspace</h2>
            <p className="mt-1 text-sm text-slate-500">Select an examination, class and subject to manage or review its questions.</p>
          </div>
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600">{classes.length} accessible classes</span>
        </div>
        <QuestionsClient
          exams={exams.map((e) => ({
            id: e.id,
            name: e.name,
            term: e.term?.name ?? null,
            year: e.academicYear?.name ?? null,
          }))}
          classes={classes}
          canEdit={canManage}
        />
      </section>
    </div>
  );
}

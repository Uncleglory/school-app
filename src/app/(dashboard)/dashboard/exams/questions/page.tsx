import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getExams } from "@/server/actions/exams";
import { getClasses } from "@/server/actions/attendance";
import { db } from "@/lib/db";
import { getTeacherAssignments } from "@/server/teacher-access";
import { QuestionsClient } from "@/components/exams/questions-client";
import { canBulkImportExamPapers, canManageExamQuestions } from "@/lib/exam-permissions";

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

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-gold/25 bg-navy px-6 py-7 text-ivory shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-gold sm:text-4xl">
              Exam Questions
            </h1>
            <p className="mt-2 max-w-2xl text-base font-medium text-ivory/85">
              Choose an exam, class and subject, then view, paste or remove questions for that paper.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/dashboard/exams/by-class"
              className="inline-flex h-11 items-center rounded-lg border border-gold/60 px-4 text-sm font-bold text-ivory hover:bg-ivory/10"
            >
              Revised exam papers by class
            </Link>
            {canBulkImportExamPapers(session.user.role) && (
              <Link
                href="/dashboard/exams/bulk-import"
                className="inline-flex h-11 items-center rounded-lg bg-gold px-5 text-base font-bold text-navy hover:bg-gold/90"
              >
                Bulk import papers
              </Link>
            )}
            {session.user.role === "ADMIN" && (
              <Link
                href="/dashboard/exams/controlled-replacement"
                className="inline-flex h-11 items-center rounded-lg border border-gold/60 px-5 text-base font-bold text-ivory hover:bg-ivory/10"
              >
                Controlled SS2 / SS3 replacement
              </Link>
            )}
          </div>
        </div>
      </div>

      <QuestionsClient
        exams={exams.map((e) => ({
          id: e.id,
          name: e.name,
          term: e.term?.name ?? null,
          year: e.academicYear?.name ?? null,
        }))}
        classes={classes}
        canEdit={canManageExamQuestions(session.user.role)}
      />
    </div>
  );
}

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getClasses } from "@/server/actions/attendance";
import { ExamPrintClient } from "@/components/exams/exam-print-client";
import { canManageExamQuestions } from "@/lib/exam-permissions";

export default async function ExamPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ class?: string; exam?: string; subject?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!canManageExamQuestions(session.user.role)) redirect("/dashboard");

  const params = await searchParams;
  const classes = await getClasses();

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-gold/25 bg-navy px-6 py-7 text-ivory shadow-sm">
        <Link
          href="/dashboard/exams"
          className="text-sm font-semibold text-gold-soft underline-offset-2 hover:underline"
        >
          ← Back to Exams
        </Link>
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-gold sm:text-4xl">
          Print Exam
        </h1>
        <p className="mt-2 max-w-2xl text-base font-medium text-ivory/85">
          Print only what is loaded in the app. Marking guides and correct answers are never included.
        </p>
      </div>

      <ExamPrintClient
        classes={classes}
        initialClassId={params.class ?? ""}
        initialExamId={params.exam ?? ""}
        initialSubjectId={params.subject ?? ""}
      />
    </div>
  );
}

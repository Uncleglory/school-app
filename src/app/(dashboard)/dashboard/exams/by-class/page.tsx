import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getClasses } from "@/server/actions/attendance";
import { ExamSummaryClient } from "@/components/exams/exam-summary-client";
import { canManageExamQuestions } from "@/lib/exam-permissions";

export default async function ExamByClassPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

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
          Exams by Class
        </h1>
        <p className="mt-2 max-w-2xl text-base font-medium text-ivory/85">
          Pick a class to see every exam paper loaded for it.{canManageExamQuestions(session.user.role) ? " Open or print any paper from one place." : " You can read the papers you teach; printing and editing are for the administrator and the school manager."}
        </p>
      </div>

      <ExamSummaryClient classes={classes} canPrint={canManageExamQuestions(session.user.role)} />
    </div>
  );
}

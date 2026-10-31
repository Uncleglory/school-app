import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getExams } from "@/server/actions/exams";
import { getClasses } from "@/server/actions/attendance";
import { QuestionsClient } from "@/components/exams/questions-client";

export default async function ExamQuestionsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  const [exams, classes] = await Promise.all([getExams(), getClasses()]);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/exams" className="text-sm text-muted-foreground underline">
          ← Back to Exams
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Exam Questions</h1>
          {["ADMIN", "MANAGER"].includes(session.user.role) && (
            <Link href="/dashboard/exams/bulk-import" className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">Bulk import papers</Link>
          )}
        </div>
        <p className="text-muted-foreground">
          Choose an exam, class and subject, then view, paste in or remove the questions for that paper.
        </p>
      </div>

      <QuestionsClient
        exams={exams.map((e) => ({
          id: e.id,
          name: e.name,
          term: e.term?.name ?? null,
          year: e.academicYear?.name ?? null,
        }))}
        classes={classes}
      />
    </div>
  );
}

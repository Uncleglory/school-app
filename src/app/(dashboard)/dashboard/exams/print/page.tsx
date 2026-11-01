import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getClasses } from "@/server/actions/attendance";
import { ExamPrintClient } from "@/components/exams/exam-print-client";

export default async function ExamPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ class?: string; exam?: string; subject?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  const params = await searchParams;
  const classes = await getClasses();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/exams" className="text-sm text-muted-foreground underline">
          ← Back to Exams
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Print Exam</h1>
        <p className="text-muted-foreground">
          Choose a class, then print any paper that is already loaded in the app. Marking guides and
          correct answers are never included — only what students should see.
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

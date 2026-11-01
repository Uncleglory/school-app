import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getClasses } from "@/server/actions/attendance";
import { ExamSummaryClient } from "@/components/exams/exam-summary-client";

export default async function ExamByClassPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  const classes = await getClasses();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/exams" className="text-sm text-muted-foreground underline">
          ← Back to Exams
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Exams by Class</h1>
        <p className="text-muted-foreground">
          Pick a class to see every exam paper that has been loaded for it. Open or print any paper
          directly from here.
        </p>
      </div>

      <ExamSummaryClient classes={classes} />
    </div>
  );
}

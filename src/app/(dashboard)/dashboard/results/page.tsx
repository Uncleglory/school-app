import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getExams } from "@/server/actions/exams";
import { getClasses } from "@/server/actions/attendance";
import { ClassResultsClient } from "@/components/results/class-results-client";

export default async function ResultsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  const [exams, classes] = await Promise.all([getExams(), getClasses()]);

  // Group separate class-level exam registers into one selectable academic session.
  // Scores remain in their original exam registers; class selection routes to the
  // matching register so Primary marks are not looked up in the JSS/SSS register.
  const grouped = new Map<string, {
    id: string; name: string; term: string | null; year: string | null;
    primaryExamId: string | null; secondaryExamId: string | null; lowerExamId: string | null;
    resultCount: number;
  }>();
  for (const exam of exams) {
    const id = `${exam.academicYearId}::${exam.termId ?? "none"}`;
    const current = grouped.get(id) ?? {
      id, name: exam.term?.name ?? exam.name, term: exam.term?.name ?? null,
      year: exam.academicYear?.name ?? null, primaryExamId: null,
      secondaryExamId: null, lowerExamId: null, resultCount: 0,
    };
    const label = exam.name.toLowerCase();
    if (label.includes("primary")) current.primaryExamId = exam.id;
    else if (label.includes("lower") || label.includes("creche") || label.includes("nursery")) current.lowerExamId = exam.id;
    else current.secondaryExamId = exam.id;
    current.resultCount += exam._count.results;
    grouped.set(id, current);
  }
  const examSessions = Array.from(grouped.values());

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <h1 className="text-2xl font-bold tracking-tight">Class Results</h1>
        <p className="text-muted-foreground">
          Choose an exam and a class, type in each student&apos;s scores, then save.
          You can also print the class result sheet.
        </p>
      </div>

      <ClassResultsClient
        exams={examSessions}
        classes={classes}
      />
    </div>
  );
}

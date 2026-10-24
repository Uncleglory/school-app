import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getMyReportCards } from "@/server/actions/student-portal";
import { Card, CardContent } from "@/components/ui/card";
import { ParentReportCard } from "@/components/report-cards/parent-report-card";

export const dynamic = "force-dynamic";

export default async function MyResultsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "STUDENT") redirect("/dashboard");

  const { student, cards } = await getMyReportCards();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Report Card</h1>
        <p className="text-muted-foreground">
          {student ? `${student.name} · ${student.className} · ${student.admissionNo}` : "Your report cards appear here once the school releases them."}
        </p>
      </div>
      {cards.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-sm">
            No report card has been released for your class yet. Check again after the school publishes results.
          </CardContent>
        </Card>
      ) : (
        cards.map((r) => (
          <ParentReportCard key={r.title} card={r.card} exams={r.exams} data={r.data} nextTerm={r.nextTerm} title={r.title} />
        ))
      )}
    </div>
  );
}

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { getExamOverview } from "@/server/actions/exam-payments";
import { EXAM_GROUPS, type ExamGroup } from "@/lib/exam-payments";
import { formatCurrency } from "@/lib/utils";

export default async function ExamPaymentsHub() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const overview = await getExamOverview();
  const year = String(new Date().getFullYear());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Exam Payments</h1>
          <p className="text-muted-foreground">
            Candidates registered for external exams and what they have paid, in three installments.
          </p>
        </div>
        <Link
          href="/dashboard/exam-payments/summary"
          className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Payment summaries
        </Link>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {(Object.keys(EXAM_GROUPS) as ExamGroup[]).map((g) => {
          const grp = EXAM_GROUPS[g];
          return (
            <Link key={g} href={`/dashboard/exam-payments/${g}`}>
              <Card className="h-full transition hover:shadow-md">
                <CardHeader>
                  <CardTitle>{grp.title}</CardTitle>
                  <CardDescription>{grp.full}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {grp.exams.map((e) => {
                    const o = overview[`${e.key}|${year}`] ?? { candidates: 0, due: 0, paid: 0 };
                    return (
                      <div key={e.key} className="rounded-md border p-2">
                        <div className="font-medium">
                          {e.label} {year}
                        </div>
                        <div className="text-muted-foreground">
                          {o.candidates} candidate{o.candidates === 1 ? "" : "s"} · paid {formatCurrency(o.paid)} of{" "}
                          {formatCurrency(o.due)}
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

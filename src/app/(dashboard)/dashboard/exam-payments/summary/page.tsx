import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { getExamSummaryOverview } from "@/server/actions/exam-payment-summary";
import { SUMMARY_EXAMS } from "@/lib/exam-payment-summary";
import { formatCurrency } from "@/lib/utils";

export default async function ExamPaymentSummaryHub({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const year = /^\d{4}$/.test(sp.year ?? "") ? (sp.year as string) : String(thisYear);
  const years = [thisYear - 1, thisYear, thisYear + 1].map(String);

  const overview = await getExamSummaryOverview(year);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/exam-payments" className="text-sm text-muted-foreground">
          ← Exam Payments
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Exam payment summary</h1>
        <p className="text-muted-foreground">
          Tap an exam to see who has paid in full and who has made part payments.
        </p>
      </div>

      <div className="flex gap-1">
        {years.map((y) => (
          <Link
            key={y}
            href={`/dashboard/exam-payments/summary?year=${y}`}
            className={`inline-flex h-10 items-center rounded-md border px-3 text-sm ${
              y === year ? "bg-primary text-primary-foreground" : ""
            }`}
          >
            {y}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {SUMMARY_EXAMS.map((e) => {
          const o = overview[e.key] ?? { candidates: 0, full: 0, part: 0, unpaid: 0, paid: 0, due: 0 };
          return (
            <Link key={e.key} href={`/dashboard/exam-payments/summary/${e.key.toLowerCase()}?year=${year}`}>
              <Card className="h-full transition hover:shadow-md">
                <CardHeader>
                  <CardTitle>
                    {e.label} {year}
                  </CardTitle>
                  <CardDescription>{e.full}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-md bg-emerald-100 p-2 text-emerald-700">
                      <div className="text-lg font-semibold">{o.full}</div>
                      <div className="text-xs">Fully paid</div>
                    </div>
                    <div className="rounded-md bg-amber-100 p-2 text-amber-700">
                      <div className="text-lg font-semibold">{o.part}</div>
                      <div className="text-xs">Part paid</div>
                    </div>
                    <div className="rounded-md bg-red-100 p-2 text-red-700">
                      <div className="text-lg font-semibold">{o.unpaid}</div>
                      <div className="text-xs">Not paid</div>
                    </div>
                  </div>
                  <div className="text-muted-foreground">
                    {o.candidates} candidate{o.candidates === 1 ? "" : "s"} · collected {formatCurrency(o.paid)} of{" "}
                    {formatCurrency(o.due)}
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

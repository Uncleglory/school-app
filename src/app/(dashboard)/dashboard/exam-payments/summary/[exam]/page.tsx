import { auth } from "@/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getExamSummaryLists } from "@/server/actions/exam-payment-summary";
import { summaryExamBySlug } from "@/lib/exam-payment-summary";
import { totalPaid, type ExamRegRow } from "@/lib/exam-payments";
import { formatCurrency } from "@/lib/utils";
import { PrintButton } from "@/components/exam-payments/print-button";

function lastPaid(r: ExamRegRow) {
  const dates = [r.paid1At, r.paid2At, r.paid3At].filter(Boolean) as string[];
  if (!dates.length) return "";
  const latest = dates.reduce((a, b) => (a > b ? a : b));
  return new Date(latest).toLocaleDateString("en-GB");
}

export default async function ExamSummaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ exam: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const { exam } = await params;
  const meta = summaryExamBySlug(exam);
  if (!meta) notFound();
  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const year = /^\d{4}$/.test(sp.year ?? "") ? (sp.year as string) : String(thisYear);
  const years = [thisYear - 1, thisYear, thisYear + 1].map(String);

  const { full, part, unpaid } = await getExamSummaryLists(meta.key, year);

  const fullTotal = full.reduce((t, r) => t + totalPaid(r), 0);
  const partPaid = part.reduce((t, r) => t + totalPaid(r), 0);
  const partBalance = part.reduce((t, r) => t + Math.max(r.amountDue - totalPaid(r), 0), 0);

  return (
    <div className="space-y-5">
      <div>
        <Link href={`/dashboard/exam-payments/summary?year=${year}`} className="text-sm text-muted-foreground print:hidden">
          ← All summaries
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          {meta.label} {year} — payment summary
        </h1>
        <p className="text-muted-foreground">{meta.full}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex gap-1">
          {years.map((y) => (
            <Link
              key={y}
              href={`/dashboard/exam-payments/summary/${meta.key.toLowerCase()}?year=${y}`}
              className={`inline-flex h-10 items-center rounded-md border px-3 text-sm ${
                y === year ? "bg-primary text-primary-foreground" : ""
              }`}
            >
              {y}
            </Link>
          ))}
        </div>
        <div className="ml-auto">
          <PrintButton />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Fully paid", String(full.length)],
          ["Part paid", String(part.length)],
          ["Total collected", formatCurrency(fullTotal + partPaid)],
          ["Part-payment balance", formatCurrency(partBalance)],
        ].map(([label, value]) => (
          <Card key={label}>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="text-lg font-semibold">{value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Fully paid ({full.length}) — {formatCurrency(fullTotal)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {full.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody has paid in full yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Name</th>
                    <th className="py-2 pr-3 font-medium">Class</th>
                    <th className="py-2 pr-3 font-medium">Exam no.</th>
                    <th className="py-2 pr-3 text-right font-medium">Amount paid</th>
                    <th className="py-2 font-medium">Last payment</th>
                  </tr>
                </thead>
                <tbody>
                  {full.map((r, i) => (
                    <tr key={r.id} className="border-b">
                      <td className="py-2 pr-3">{i + 1}</td>
                      <td className="py-2 pr-3 font-medium">{r.candidateName}</td>
                      <td className="py-2 pr-3">{r.className ?? ""}</td>
                      <td className="py-2 pr-3">{r.examNumber ?? ""}</td>
                      <td className="py-2 pr-3 text-right">{formatCurrency(totalPaid(r))}</td>
                      <td className="py-2">{lastPaid(r)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-2 pr-3" colSpan={4}>
                      Total
                    </td>
                    <td className="py-2 pr-3 text-right">{formatCurrency(fullTotal)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Part payments ({part.length}) — paid {formatCurrency(partPaid)}, still owing {formatCurrency(partBalance)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {part.length === 0 ? (
            <p className="text-sm text-muted-foreground">No part payments.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Name</th>
                    <th className="py-2 pr-3 font-medium">Class</th>
                    <th className="py-2 pr-3 text-right font-medium">Amount due</th>
                    <th className="py-2 pr-3 text-right font-medium">1st</th>
                    <th className="py-2 pr-3 text-right font-medium">2nd</th>
                    <th className="py-2 pr-3 text-right font-medium">3rd</th>
                    <th className="py-2 pr-3 text-right font-medium">Paid</th>
                    <th className="py-2 pr-3 text-right font-medium">Balance</th>
                    <th className="py-2 font-medium">Last payment</th>
                  </tr>
                </thead>
                <tbody>
                  {part.map((r, i) => (
                    <tr key={r.id} className="border-b">
                      <td className="py-2 pr-3">{i + 1}</td>
                      <td className="py-2 pr-3 font-medium">{r.candidateName}</td>
                      <td className="py-2 pr-3">{r.className ?? ""}</td>
                      <td className="py-2 pr-3 text-right">{formatCurrency(r.amountDue)}</td>
                      <td className="py-2 pr-3 text-right">{r.paid1 ? formatCurrency(r.paid1) : "-"}</td>
                      <td className="py-2 pr-3 text-right">{r.paid2 ? formatCurrency(r.paid2) : "-"}</td>
                      <td className="py-2 pr-3 text-right">{r.paid3 ? formatCurrency(r.paid3) : "-"}</td>
                      <td className="py-2 pr-3 text-right">{formatCurrency(totalPaid(r))}</td>
                      <td className="py-2 pr-3 text-right">
                        {formatCurrency(Math.max(r.amountDue - totalPaid(r), 0))}
                      </td>
                      <td className="py-2">{lastPaid(r)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-2 pr-3" colSpan={7}>
                      Total
                    </td>
                    <td className="py-2 pr-3 text-right">{formatCurrency(partPaid)}</td>
                    <td className="py-2 pr-3 text-right">{formatCurrency(partBalance)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">
        {unpaid} registered candidate{unpaid === 1 ? "" : "s"} ha{unpaid === 1 ? "s" : "ve"} not paid anything yet.
      </p>
    </div>
  );
}

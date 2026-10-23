import { auth } from "@/auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMyChildren } from "@/server/actions/parent-portal";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ParentReportCard } from "@/components/report-cards/parent-report-card";

export const dynamic = "force-dynamic";

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
const dateText = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const STATUS: Record<string, string> = {
  PAID: "Paid",
  PARTIALLY_PAID: "Part paid",
  UNPAID: "Not paid",
  OVERDUE: "Overdue",
};

export default async function MyChildrenPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "PARENT") redirect("/dashboard");

  const { children, school } = await getMyChildren();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Children</h1>
        <p className="text-muted-foreground">
          Report cards, fees and attendance for your children at {school?.name || "Glory Schools"}.{" "}
          <Link href="/dashboard/notifications" className="underline">School notices</Link>
        </p>
      </div>

      {children.length === 0 && (
        <Card>
          <CardContent className="pt-6 text-sm">
            No child is linked to this login yet. Please contact the school{school?.phone ? ` on ${school.phone}` : ""}.
          </CardContent>
        </Card>
      )}

      {children.map((c) => (
        <Card key={c.id}>
          <CardHeader>
            <CardTitle className="flex items-center gap-3 text-lg">
              {c.photoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.photoUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
              )}
              <span>
                {c.name}
                <span className="block text-sm font-normal text-muted-foreground">
                  {c.className} · {c.admissionNo}
                </span>
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {c.reportCards.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold uppercase text-muted-foreground">Report cards</h3>
                {c.reportCards.map((r) => (
                  <ParentReportCard key={r.title} card={r.card} exams={r.exams} data={r.data} nextTerm={r.nextTerm} title={r.title} />
                ))}
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">Fees</h3>
              <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-md bg-muted p-2"><div className="text-xs text-muted-foreground">Billed</div><strong>{naira(c.fees.totalBilled)}</strong></div>
                <div className="rounded-md bg-muted p-2"><div className="text-xs text-muted-foreground">Paid</div><strong>{naira(c.fees.totalPaid)}</strong></div>
                <div className={`rounded-md p-2 ${c.fees.balance > 0 ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}>
                  <div className="text-xs">Balance</div><strong>{c.fees.balance > 0 ? naira(c.fees.balance) : "Fully paid"}</strong>
                </div>
              </div>
              {c.fees.invoices.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="pb-1 font-medium">Item</th>
                        <th className="pb-1 text-right font-medium">Amount</th>
                        <th className="pb-1 text-right font-medium">Paid</th>
                        <th className="pb-1 text-right font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.fees.invoices.map((i) => (
                        <tr key={i.number} className="border-b last:border-0">
                          <td className="py-1.5">{i.description}{i.term && <span className="block text-xs text-muted-foreground">{i.term}</span>}</td>
                          <td className="py-1.5 text-right">{naira(i.amount)}</td>
                          <td className="py-1.5 text-right">{naira(i.paid)}</td>
                          <td className="py-1.5 text-right">{STATUS[i.status] ?? i.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {c.fees.payments.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Recent payments: {c.fees.payments.map((p) => `${naira(p.amount)} on ${dateText(p.paidAt)} (${p.receiptNo})`).join(" · ")}
                </p>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">
                Attendance this term
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-md bg-emerald-50 p-2 text-emerald-900"><div className="text-xs">Present</div><strong>{c.attendance.present}</strong></div>
                <div className="rounded-md bg-red-50 p-2 text-red-900"><div className="text-xs">Absent</div><strong>{c.attendance.absent}</strong></div>
                <div className="rounded-md bg-amber-50 p-2 text-amber-900"><div className="text-xs">Late</div><strong>{c.attendance.late}</strong></div>
              </div>
              {c.attendance.recentAbsences.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Recent absences: {c.attendance.recentAbsences.map(dateText).join(", ")}
                </p>
              )}
            </section>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

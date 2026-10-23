import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getReportCardData } from "@/server/actions/report-cards";
import { ReportCardsClient } from "@/components/report-cards/report-cards-client";

export const dynamic = "force-dynamic";

export default async function ReportCardsPage({
  searchParams,
}: {
  searchParams: Promise<{ termId?: string; classId?: string; from?: string; to?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");

  const sp = await searchParams;
  const data = await getReportCardData({
    termId: sp.termId,
    classId: sp.classId,
    from: sp.from,
    to: sp.to,
  });

  return (
    <div className="space-y-6">
      <div className="rc-screen-only">
        <h1 className="text-2xl font-bold tracking-tight">Report Cards</h1>
        <p className="text-muted-foreground">
          Print termly report cards for a whole class, one page per student. Scores come from
          the Results page; choose what each exam counts for, then print.
        </p>
      </div>
      <ReportCardsClient data={data} />
    </div>
  );
}

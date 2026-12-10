import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getReportCardData } from "@/server/actions/report-cards";
import { ReportCardsClient } from "@/components/report-cards/report-cards-client";
import { Award, FileCheck2 } from "lucide-react";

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
  // Load the selected term once to get the ordered class list, then load every
  // class for the same term and attendance window. Publication remains class-specific.
  const overview = await getReportCardData({
    termId: sp.termId,
    from: sp.from,
    to: sp.to,
  });
  const data = await Promise.all(
    overview.classes.map((schoolClass) =>
      getReportCardData({
        termId: overview.term?.id ?? sp.termId,
        classId: schoolClass.id,
        from: overview.from,
        to: overview.to,
      }),
    ),
  );

  return (
    <div className="space-y-6">
      <section className="rc-screen-only relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[24px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-1/4 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-amber-200">
              <Award className="h-3.5 w-3.5" /> STUDENT ACHIEVEMENT
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Report Cards & Publication</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/80">
              Prepare polished termly report cards, review each learner&apos;s performance, print selected cards and manage what parents can view.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-4 py-3">
            <FileCheck2 className="h-6 w-6 text-amber-200" />
            <div><p className="text-xs text-blue-100/70">Report card centre</p><p className="text-sm font-semibold">Glory Schools</p></div>
          </div>
        </div>
      </section>
      <ReportCardsClient data={data} />
    </div>
  );
}

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getExams } from "@/server/actions/exams";
import { getSchoolBroadsheet } from "@/server/actions/broadsheet";
import { SchoolBroadsheetClient } from "@/components/results/school-broadsheet-client";

export default async function SchoolBroadsheetPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");

  const exams = await getExams();
  const sessionMap = new Map<string, {
    key: string;
    academicYearId: string;
    termId: string | null;
    year: string;
    term: string | null;
    label: string;
    examCount: number;
    resultCount: number;
  }>();

  for (const exam of exams) {
    const key = `${exam.academicYearId}::${exam.termId ?? "none"}`;
    const current = sessionMap.get(key);
    if (current) {
      current.examCount += 1;
      current.resultCount += exam._count.results;
    } else {
      const year = exam.academicYear?.name ?? "Academic year";
      const term = exam.term?.name ?? null;
      sessionMap.set(key, {
        key,
        academicYearId: exam.academicYearId,
        termId: exam.termId ?? null,
        year,
        term,
        label: `${term ?? exam.name} · ${year}`,
        examCount: 1,
        resultCount: exam._count.results,
      });
    }
  }

  const sessions = Array.from(sessionMap.values()).sort((a, b) => {
    const aTarget = a.year.includes("2026/2027") ? 1 : 0;
    const bTarget = b.year.includes("2026/2027") ? 1 : 0;
    return bTarget - aTarget || b.resultCount - a.resultCount || b.year.localeCompare(a.year);
  });
  const defaultSession = sessions[0];
  const initialData = defaultSession
    ? await getSchoolBroadsheet(defaultSession.academicYearId, defaultSession.termId)
    : null;

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <p className="text-sm font-semibold text-indigo-700">Academic Results / School-wide view</p>
        <p className="mt-1 text-sm text-muted-foreground">A consolidated broadsheet for all classes, subjects, scores and positions.</p>
      </div>
      <SchoolBroadsheetClient sessions={sessions} initialData={initialData} />
    </div>
  );
}

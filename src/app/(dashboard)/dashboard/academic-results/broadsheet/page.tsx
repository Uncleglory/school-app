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
  const defaultExam = [...exams].sort((a, b) => b._count.results - a._count.results)[0];\n  const initialData = defaultExam ? await getSchoolBroadsheet(defaultExam.id) : null;

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <p className="text-sm font-semibold text-indigo-700">Academic Results / School-wide view</p>
        <p className="mt-1 text-sm text-muted-foreground">A consolidated broadsheet for all classes, subjects, scores and positions.</p>
      </div>
      <SchoolBroadsheetClient
        exams={exams.map((exam) => ({
          id: exam.id,
          name: exam.name,
          term: exam.term?.name ?? null,
          year: exam.academicYear?.name ?? null,
        }))}
        initialData={initialData}
      />
    </div>
  );
}

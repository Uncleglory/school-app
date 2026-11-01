import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getExams } from "@/server/actions/exams";
import { SS2TheoryOnlyImportClient } from "@/components/exams/ss2-theory-only-import-client";

export default async function SS2TheoryOnlyImportPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");
  const exams = await getExams();
  return <div className="space-y-6">
    <div>
      <Link href="/dashboard/exams/bulk-import" className="text-sm text-muted-foreground underline">← Back to Bulk Examination Import</Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">SSS 2 Theory-Only Import</h1>
      <p className="text-muted-foreground">A protected import path for adding missing theory questions without touching existing objectives.</p>
    </div>
    <SS2TheoryOnlyImportClient exams={exams.map((exam) => ({
      id: exam.id, name: exam.name, term: exam.term?.name ?? null,
      year: exam.academicYear?.name ?? null, isPublished: exam.isPublished,
    }))} />
  </div>;
}

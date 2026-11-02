import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getExams } from "@/server/actions/exams";
import { BulkExamImportClient } from "@/components/exams/bulk-import-client";
import { canManageExamQuestions } from "@/lib/exam-permissions";

export default async function BulkExamImportPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!canManageExamQuestions(session.user.role)) redirect("/dashboard");
  const exams = await getExams();
  return <div className="space-y-6">
    <div><Link href="/dashboard/exams/questions" className="text-sm text-muted-foreground underline">← Back to Exam Questions</Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">Bulk Examination Import</h1>
      <p className="text-muted-foreground">Upload one structured package containing examination papers for multiple classes and subjects. Review validation before saving.</p>
    </div>
    <BulkExamImportClient exams={exams.map((e) => ({ id: e.id, name: e.name, term: e.term?.name ?? null, year: e.academicYear?.name ?? null, isPublished: e.isPublished }))} />
  </div>;
}

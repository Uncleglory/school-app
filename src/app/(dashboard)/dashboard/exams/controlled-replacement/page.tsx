import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { ControlledExamReplacementClient } from "@/components/exams/controlled-exam-replacement-client";

export default async function ControlledExamReplacementPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/exams/questions" className="text-sm text-muted-foreground underline">← Back to Exam Questions</Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Controlled SS2 / SS3 Replacement</h1>
        <p className="text-muted-foreground">Administrator-only workflow for validating, replacing and rolling back the corrected published examination papers.</p>
      </div>
      <ControlledExamReplacementClient />
    </div>
  );
}

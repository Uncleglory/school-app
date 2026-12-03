import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getExams } from "@/server/actions/exams";
import { getTeacherAssignments } from "@/server/teacher-access";
import { db } from "@/lib/db";
import { ManualScriptMarkingClient } from "@/components/exams/manual-script-marking-client";

export default async function ManualScriptMarkingPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  const [exams, classes] = await Promise.all([
    getExams(),
    session.user.role === "TEACHER"
      ? db.class.findMany({
          where: { id: { in: (await getTeacherAssignments(session.user.id)).classIds } },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : db.class.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="space-y-6">
      <ManualScriptMarkingClient
        exams={exams.map((exam) => ({
          id: exam.id,
          name: exam.name,
          term: exam.term?.name ?? null,
          year: exam.academicYear?.name ?? null,
        }))}
        classes={classes}
      />
    </div>
  );
}

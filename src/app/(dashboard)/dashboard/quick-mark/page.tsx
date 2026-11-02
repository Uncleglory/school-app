import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getExams } from "@/server/actions/exams";
import { getClasses } from "@/server/actions/attendance";
import { db } from "@/lib/db";
import { getTeacherAssignments } from "@/server/teacher-access";
import { QuickMarkClient } from "@/components/quick-mark/quick-mark-client";

export default async function QuickMarkPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  // Teachers see every class they are assigned to (form class or subject teaching),
  // not just their own form class like the attendance list does.
  const exams = await getExams();
  const classes =
    session.user.role === "TEACHER"
      ? await db.class.findMany({
          where: { id: { in: (await getTeacherAssignments(session.user.id)).classIds } },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : await getClasses();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Quick Mark</h1>
        <p className="text-muted-foreground">
          Type the letters each pupil wrote on the answer sheet (for example ABCDDBAC). The app marks them against the
          answer key, you add the theory score, and the total goes into Results out of 100.
        </p>
      </div>

      <QuickMarkClient
        exams={exams.map((e) => ({
          id: e.id,
          name: e.name,
          term: e.term?.name ?? null,
          year: e.academicYear?.name ?? null,
        }))}
        classes={classes}
      />
    </div>
  );
}

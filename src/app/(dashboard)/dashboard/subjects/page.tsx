import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getSubjectsFull, getClassOptions } from "@/server/actions/subjects";
import { getStaffForFormTeacher } from "@/server/actions/classes";
import { SubjectsClient } from "@/components/subjects/subjects-client";
import { db } from "@/lib/db";

export default async function SubjectsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [subjects, classes, staff, noteRows] = await Promise.all([
    getSubjectsFull(),
    getClassOptions(),
    getStaffForFormTeacher(),
    db.teachingMaterial.groupBy({
      by: ["subjectId", "classId"],
      where: { subjectId: { not: null }, type: "NOTE" },
      _count: { _all: true },
    }),
  ]);

  // Which classes already have an e-note, per subject ("*" = shared with every class).
  const noteMap: Record<string, string[]> = {};
  for (const row of noteRows) {
    if (!row.subjectId) continue;
    (noteMap[row.subjectId] ??= []).push(row.classId ?? "*");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Subjects</h1>
        <p className="text-muted-foreground">
          Open any subject to manage its e-notes and publish its exam questions to teachers.
        </p>
      </div>
      <SubjectsClient
        subjects={JSON.parse(JSON.stringify(subjects))}
        classes={JSON.parse(JSON.stringify(classes))}
        staff={JSON.parse(JSON.stringify(staff))}
        userRole={session.user.role}
        noteMap={noteMap}
      />
    </div>
  );
}

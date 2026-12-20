import { db } from "@/lib/db";
export async function getTeacherAssignments(userId: string) {
  const staff = await db.staff.findUnique({
    where: { userId },
    select: {
      id: true,
      formClasses: {
        select: {
          id: true,
          name: true,
          subjects: { select: { subjectId: true } },
        },
      },
      teaching: { select: { classId: true, subjectId: true } },
    },
  });

  const teaching = [...(staff?.teaching ?? [])];

  // Every form/class teacher is entitled to the full set of subjects in their class.
  // Subject teachers retain their individual class-subject assignments as well.
  const seen = new Set(teaching.map((t) => `${t.classId}:${t.subjectId}`));
  for (const klass of staff?.formClasses ?? []) {
    for (const s of klass.subjects) {
      const key = `${klass.id}:${s.subjectId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      teaching.push({ classId: klass.id, subjectId: s.subjectId });
    }
  }

  const classIds = new Set<string>([
    ...(staff?.formClasses.map((item) => item.id) ?? []),
    ...teaching.map((item) => item.classId),
  ]);

  return {
    staffId: staff?.id ?? null,
    classIds: Array.from(classIds),
    teaching,
  };
}

export function teacherHasSubjectAssignment(
  assignments: Awaited<ReturnType<typeof getTeacherAssignments>>,
  classId: string,
  subjectId: string
) {
  return assignments.teaching.some(
    (item) => item.classId === classId && item.subjectId === subjectId
  );
}

/** Subject ids a teacher may work on in one class (their own subjects, or all of them for a lower-school class teacher). */
export function teacherSubjectIdsForClass(
  assignments: Awaited<ReturnType<typeof getTeacherAssignments>>,
  classId: string
) {
  return assignments.teaching.filter((item) => item.classId === classId).map((item) => item.subjectId);
}

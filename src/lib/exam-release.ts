import { db } from "@/lib/db";

// A paper (exam + class + subject) is visible to its teachers only after the administrator
// has published it. A row in ExamPaperRelease means "published". Admin and Manager are never limited by this.

/** Subject ids whose paper for this exam and class has been published to teachers. */
export async function releasedSubjectIds(examId: string, classId: string): Promise<Set<string>> {
  const rows = await db.examPaperRelease.findMany({
    where: { examId, classId },
    select: { subjectId: true },
  });
  return new Set(rows.map((row) => row.subjectId));
}

export async function isPaperReleased(examId: string, classId: string, subjectId: string): Promise<boolean> {
  const row = await db.examPaperRelease.findUnique({
    where: { examId_classId_subjectId: { examId, classId, subjectId } },
    select: { id: true },
  });
  return Boolean(row);
}

export async function assertPaperReleased(examId: string, classId: string, subjectId: string) {
  if (!(await isPaperReleased(examId, classId, subjectId))) {
    throw new Error("This exam paper has not been published yet. It opens for teachers once the administrator publishes it.");
  }
}

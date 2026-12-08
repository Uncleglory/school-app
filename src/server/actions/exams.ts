"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { ExamType, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { Decimal } from "@prisma/client/runtime/library";
import { getTeacherAssignments, teacherHasSubjectAssignment, teacherSubjectIdsForClass } from "@/server/teacher-access";

function calculateGrade(score: number, maxScore: number = 100): string {
  const pct = (score / maxScore) * 100;
  if (pct >= 70) return "A";
  if (pct >= 60) return "B";
  if (pct >= 50) return "C";
  if (pct >= 45) return "D";
  if (pct >= 40) return "E";
  return "F";
}

// ─────────────────────────────────────────────
// EXAMS
// ─────────────────────────────────────────────

export async function createExam(data: {
  name: string;
  type: ExamType;
  academicYearId: string;
  termId?: string;
  startDate: string;
  endDate: string;
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins can create exams");
  }

  const exam = await db.exam.create({
    data: {
      name: data.name,
      type: data.type,
      academicYearId: data.academicYearId,
      termId: data.termId || null,
      startDate: new Date(data.startDate),
      endDate: new Date(data.endDate),
    },
  });

  revalidatePath("/dashboard/exams");
  return exam;
}

export async function getExams() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  return db.exam.findMany({
    include: {
      academicYear: true,
      term: true,
      _count: { select: { results: true } },
    },
    orderBy: { startDate: "desc" },
  });
}

export async function publishExam(examId: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins can publish results");
  }

  // Publish and create missing recipient alerts in one transaction. If alert
  // creation fails, the transaction rolls back; a retry can safely complete it.
  // Re-publishing also reconciles missing alerts instead of silently skipping
  // them just because isPublished was already set on an earlier attempt.
  const exam = await db.$transaction(async (tx) => {
    const current = await tx.exam.findUnique({
      where: { id: examId },
      select: { id: true, name: true },
    });
    if (!current) throw new Error("Exam not found");

    await tx.exam.update({
      where: { id: examId },
      data: { isPublished: true },
    });

    const resultRows = await tx.examResult.findMany({
      where: { examId },
      select: {
        student: {
          select: {
            id: true,
            userId: true,
            firstName: true,
            lastName: true,
            guardians: { select: { parent: { select: { userId: true } } } },
          },
        },
      },
    });

    const recipients = new Map<string, string>();
    for (const row of resultRows) {
      const studentName = `${row.student.firstName} ${row.student.lastName}`;
      if (row.student.userId) recipients.set(row.student.userId, studentName);
      for (const guardian of row.student.guardians) {
        recipients.set(guardian.parent.userId, studentName);
      }
    }

    if (recipients.size) {
      const title = `[EXAM_RESULT] Results published — ${current.name}`;
      const link = `/dashboard/my-children?exam=${current.id}`;
      const existing = await tx.notification.findMany({
        where: {
          userId: { in: Array.from(recipients.keys()) },
          type: "GENERAL",
          title,
          link,
        },
        select: { userId: true },
      });
      const alreadyNotified = new Set(existing.map((item) => item.userId));
      const missing = Array.from(recipients, ([userId, studentName]) => ({ userId, studentName }))
        .filter((item) => !alreadyNotified.has(item.userId));

      if (missing.length) {
        await tx.notification.createMany({
          data: missing.map(({ userId, studentName }) => ({
            userId,
            type: "GENERAL" as const,
            title,
            message: `The results for ${current.name} are now available for ${studentName}. Please sign in to view the report.`,
            link,
          })),
        });
      }
    }
    return current;
  }, { isolationLevel: "Serializable" });

  revalidatePath("/dashboard/exams");
  revalidatePath("/dashboard/notifications");
  return exam;
}

// ─────────────────────────────────────────────
// RESULTS / MARKS ENTRY
// ─────────────────────────────────────────────

export async function enterResult(data: {
  examId: string;
  studentId: string;
  subjectId: string;
  score: number;
  maxScore?: number;
  remark?: string;
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  if (session.user.role === "TEACHER") {
    const student = await db.student.findUnique({
      where: { id: data.studentId },
      select: { classId: true },
    });
    const assignments = await getTeacherAssignments(session.user.id);
    if (
      !student?.classId ||
      !teacherHasSubjectAssignment(assignments, student.classId, data.subjectId)
    ) {
      throw new Error("You can only enter scores for your assigned class and subject");
    }
  }

  const maxScore = data.maxScore ?? 100;
  if (!Number.isFinite(data.score) || !Number.isFinite(maxScore) || maxScore <= 0 || data.score < 0 || data.score > maxScore) {
    throw new Error("Score must be between 0 and the maximum score");
  }
  const grade = calculateGrade(data.score, maxScore);

  const result = await db.examResult.upsert({
    where: {
      examId_studentId_subjectId: {
        examId: data.examId,
        studentId: data.studentId,
        subjectId: data.subjectId,
      },
    },
    update: {
      score: new Decimal(data.score),
      maxScore: new Decimal(maxScore),
      grade,
      remark: data.remark || null,
      enteredById: session.user.id,
      caScore: null,
      objectiveScore: null,
      theoryScore: null,
      objectiveMax: null,
      theoryMax: null,
    },
    create: {
      examId: data.examId,
      studentId: data.studentId,
      subjectId: data.subjectId,
      score: new Decimal(data.score),
      maxScore: new Decimal(maxScore),
      grade,
      remark: data.remark || null,
      enteredById: session.user.id,
    },
  });

  revalidatePath("/dashboard/exams");
  revalidatePath("/dashboard/reports");
  return result;
}

export async function getResultsForExam(examId: string, classId?: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  let where: Prisma.ExamResultWhereInput = { examId, ...(classId ? { student: { classId } } : {}) };
  let teacherAssignments: Awaited<ReturnType<typeof getTeacherAssignments>> | null = null;
  if (session.user.role === "TEACHER") {
    teacherAssignments = await getTeacherAssignments(session.user.id);
    if (classId && !teacherAssignments.classIds.includes(classId)) {
      throw new Error("You can only view results for your assigned classes");
    }
    where = { examId, student: { classId: { in: teacherAssignments.classIds } } };
  }

  const results = await db.examResult.findMany({
    where,
    include: {
      student: { include: { class: true } },
      subject: true,
      enteredBy: { select: { firstName: true, lastName: true } },
    },
    orderBy: [
      { student: { lastName: "asc" } },
      { subject: { name: "asc" } },
    ],
  });

  if (teacherAssignments) {
    return results.filter((result) =>
      !!result.student.classId &&
      teacherHasSubjectAssignment(teacherAssignments!, result.student.classId, result.subjectId)
    );
  }
  return results;
}

export async function getStudentReportCard(studentId: string, examId: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  let teacherAssignments: Awaited<ReturnType<typeof getTeacherAssignments>> | null = null;
  if (session.user.role === "TEACHER") {
    const target = await db.student.findUnique({ where: { id: studentId }, select: { classId: true } });
    teacherAssignments = await getTeacherAssignments(session.user.id);
    if (!target?.classId || !teacherAssignments.classIds.includes(target.classId)) {
      throw new Error("You can only view students in your assigned classes");
    }
  }

  let results = await db.examResult.findMany({
    where: { studentId, examId },
    include: { subject: true, exam: true },
    orderBy: { subject: { name: "asc" } },
  });

  if (teacherAssignments) {
    const target = await db.student.findUnique({ where: { id: studentId }, select: { classId: true } });
    results = results.filter((result) =>
      !!target?.classId &&
      teacherHasSubjectAssignment(teacherAssignments!, target.classId, result.subjectId)
    );
  }

  const student = await db.student.findUnique({
    where: { id: studentId },
    include: { class: true },
  });

  const totalScore = results.reduce((sum, r) => sum + r.score.toNumber(), 0);
  const totalMax = results.reduce((sum, r) => sum + r.maxScore.toNumber(), 0);
  const average = results.length ? totalScore / results.length : 0;
  const percentage = totalMax > 0 ? (totalScore / totalMax) * 100 : 0;

  return {
    student,
    exam: results[0]?.exam || null,
    results,
    summary: {
      totalScore,
      totalMax,
      average: Math.round(average * 100) / 100,
      percentage: Math.round(percentage * 100) / 100,
      overallGrade: calculateGrade(percentage),
    },
  };
}

export async function getSubjects() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  if (session.user.role === "TEACHER") {
    const assignments = await getTeacherAssignments(session.user.id);
    if (!assignments.staffId) return [];
    return db.subject.findMany({
      where: { id: { in: Array.from(new Set(assignments.teaching.map((t) => t.subjectId))) } },
      orderBy: { name: "asc" },
    });
  }
  return db.subject.findMany({ orderBy: { name: "asc" } });
}

export async function getStudentsByClass(classId?: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  let effectiveClassIds: string[] | null = null;
  if (session.user.role === "TEACHER") {
    const assignments = await getTeacherAssignments(session.user.id);
    if (classId && !assignments.classIds.includes(classId)) {
      throw new Error("You can only view students in your assigned classes");
    }
    effectiveClassIds = classId ? [classId] : assignments.classIds;
  } else if (classId) {
    effectiveClassIds = [classId];
  }
  return db.student.findMany({
    where: {
      status: "ACTIVE",
      ...(effectiveClassIds ? { classId: { in: effectiveClassIds } } : {}),
    },
    include: { class: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
}

// ─────────────────────────────────────────────
// CLASS RESULTS (enter a whole class at once)
// ─────────────────────────────────────────────

export async function getClassResultsGrid(examId: string, classId: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const teacherAssignments = session.user.role === "TEACHER"
    ? await getTeacherAssignments(session.user.id)
    : null;
  if (teacherAssignments && (!teacherAssignments.staffId || !teacherAssignments.classIds.includes(classId))) {
    throw new Error("You can only view results for your assigned classes");
  }

  const [exam, klass, students, classSubjects, existing] = await Promise.all([
    db.exam.findUnique({ where: { id: examId }, select: { id: true, name: true } }),
    db.class.findUnique({ where: { id: classId }, select: { id: true, name: true } }),
    db.student.findMany({
      where: { classId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, admissionNo: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    db.classSubject.findMany({
      where: { classId, ...(teacherAssignments ? { subjectId: { in: teacherSubjectIdsForClass(teacherAssignments, classId) } } : {}) },
      include: { subject: { select: { id: true, name: true } } },
    }),
    db.examResult.findMany({
      where: { examId, student: { classId } },
      select: {
        studentId: true, subjectId: true, score: true, maxScore: true, remark: true,
        caScore: true, objectiveScore: true, theoryScore: true, objectiveMax: true, theoryMax: true,
      },
    }),
  ]);

  if (!exam || !klass) throw new Error("Exam or class not found");

  // Use the subjects set up for this class; if none are set up, offer every subject
  let subjects = classSubjects.map((cs) => cs.subject);
  if (subjects.length === 0 && !teacherAssignments) {
    subjects = await db.subject.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }
  subjects.sort((a, b) => a.name.localeCompare(b.name));

  const scores: Record<string, { score: number; maxScore: number; remark: string | null; isProtected: boolean }> = {};
  for (const r of existing) {
    if (teacherAssignments && !teacherHasSubjectAssignment(teacherAssignments, classId, r.subjectId)) continue;
    const maxScore = Number(r.maxScore);
    const hasBreakdown = r.caScore !== null || r.objectiveScore !== null || r.theoryScore !== null ||
      r.objectiveMax !== null || r.theoryMax !== null;
    scores[`${r.studentId}:${r.subjectId}`] = {
      score: Number(r.score),
      maxScore,
      remark: r.remark,
      isProtected: maxScore !== 100 || hasBreakdown,
    };
  }

  return {
    exam,
    className: klass.name,
    students: students.map((s) => ({
      id: s.id,
      name: `${s.lastName} ${s.firstName}`,
      admissionNo: s.admissionNo,
    })),
    subjects,
    scores,
  };
}

export async function saveClassScores(data: {
  examId: string;
  entries: { studentId: string; subjectId: string; score: number }[];
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const entries = data.entries.filter(
    (e) => Number.isFinite(e.score) && e.score >= 0 && e.score <= 100
  );
  if (entries.length !== data.entries.length) {
    throw new Error("Every score must be a number from 0 to 100");
  }

  // Never let the class-wide /100 editor silently convert CA-only or
  // component-based records into plain totals. Those records need the
  // dedicated component-aware entry flow.
  if (entries.length) {
    const studentIds = Array.from(new Set(entries.map((entry) => entry.studentId)));
    const subjectIds = Array.from(new Set(entries.map((entry) => entry.subjectId)));
    const existingProtected = await db.examResult.findMany({
      where: {
        examId: data.examId,
        studentId: { in: studentIds },
        subjectId: { in: subjectIds },
      },
      select: {
        studentId: true, subjectId: true, maxScore: true,
        caScore: true, objectiveScore: true, theoryScore: true, objectiveMax: true, theoryMax: true,
      },
    });
    const protectedKeys = new Set(existingProtected.filter((row) =>
      Number(row.maxScore) !== 100 || row.caScore !== null || row.objectiveScore !== null ||
      row.theoryScore !== null || row.objectiveMax !== null || row.theoryMax !== null
    ).map((row) => `${row.studentId}:${row.subjectId}`));
    if (entries.some((entry) => protectedKeys.has(`${entry.studentId}:${entry.subjectId}`))) {
      throw new Error("This class register cannot overwrite CA-only or component-based marks. Use the dedicated marks-entry screen.");
    }
  }

  if (session.user.role === "TEACHER") {
    const assignments = await getTeacherAssignments(session.user.id);
    const studentIds = Array.from(new Set(entries.map((entry) => entry.studentId)));
    const students = await db.student.findMany({
      where: { id: { in: studentIds } },
      select: { id: true, classId: true },
    });
    const classByStudent = new Map(students.map((student) => [student.id, student.classId]));
    if (students.length !== studentIds.length || entries.some((entry) => {
      const assignedClassId = classByStudent.get(entry.studentId);
      return !assignedClassId || !teacherHasSubjectAssignment(assignments, assignedClassId, entry.subjectId);
    })) {
      throw new Error("You can only save scores for your assigned class and subject");
    }
  }

  const CHUNK = 100;
  for (let i = 0; i < entries.length; i += CHUNK) {
    const chunk = entries.slice(i, i + CHUNK);
    await db.$transaction(
      chunk.map((e) =>
        db.examResult.upsert({
          where: {
            examId_studentId_subjectId: {
              examId: data.examId,
              studentId: e.studentId,
              subjectId: e.subjectId,
            },
          },
          update: {
            score: new Decimal(e.score),
            maxScore: new Decimal(100),
            grade: calculateGrade(e.score, 100),
            enteredById: session.user.id,
            // A directly typed total replaces any earlier CA + Exam breakdown.
            caScore: null,
            objectiveScore: null,
            theoryScore: null,
            objectiveMax: null,
            theoryMax: null,
          },
          create: {
            examId: data.examId,
            studentId: e.studentId,
            subjectId: e.subjectId,
            score: new Decimal(e.score),
            maxScore: new Decimal(100),
            grade: calculateGrade(e.score, 100),
            enteredById: session.user.id,
          },
        })
      )
    );
  }

  revalidatePath("/dashboard/exams");
  revalidatePath("/dashboard/results");
  revalidatePath("/dashboard/reports");
  return { saved: entries.length };
}

"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { Decimal } from "@prisma/client/runtime/library";
import { revalidatePath } from "next/cache";
import { getTeacherAssignments, teacherHasSubjectAssignment } from "@/server/teacher-access";
import { gradeFor } from "@/lib/quick-mark";

const MARKER_ROLES = ["ADMIN", "MANAGER", "TEACHER"];

async function requireMarker() {
  const session = await auth();
  if (!session?.user || !MARKER_ROLES.includes(session.user.role)) {
    throw new Error("You are not authorised to enter examination marks.");
  }
  return session;
}

export async function getManualMarkingGrid(examId: string, classId: string) {
  const session = await requireMarker();
  const assignments = session.user.role === "TEACHER"
    ? await getTeacherAssignments(session.user.id)
    : null;

  if (assignments && !assignments.classIds.includes(classId)) {
    throw new Error("You can only mark your assigned classes.");
  }

  const [exam, klass, students, classSubjects, questions, existing] = await Promise.all([
    db.exam.findUnique({ where: { id: examId }, select: { id: true, name: true } }),
    db.class.findUnique({ where: { id: classId }, select: { id: true, name: true } }),
    db.student.findMany({
      where: { classId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, admissionNo: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    db.classSubject.findMany({
      where: { classId },
      include: { subject: { select: { id: true, name: true } } },
    }),
    db.examQuestion.findMany({
      where: { examId, classId },
      select: { subjectId: true, section: true, marks: true },
    }),
    db.examResult.findMany({
      where: { examId, student: { classId } },
      select: { studentId: true, subjectId: true, score: true },
    }),
  ]);

  if (!exam || !klass) throw new Error("Examination or class not found.");

  let subjects = classSubjects.map((item) => item.subject);
  if (subjects.length === 0 && !assignments) {
    subjects = await db.subject.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }
  if (assignments) {
    subjects = subjects.filter((subject) =>
      teacherHasSubjectAssignment(assignments, classId, subject.id)
    );
  }
  subjects.sort((a, b) => a.name.localeCompare(b.name));

  const maxima: Record<string, { objective: number; theory: number }> = {};
  for (const question of questions) {
    if (!subjects.some((subject) => subject.id === question.subjectId)) continue;
    const section = question.section.toUpperCase();
    if (section !== "OBJECTIVE" && section !== "THEORY") continue;
    maxima[question.subjectId] ??= { objective: 0, theory: 0 };
    if (section === "OBJECTIVE") maxima[question.subjectId].objective += question.marks;
    else maxima[question.subjectId].theory += question.marks;
  }

  const saved: Record<string, number> = {};
  for (const result of existing) {
    if (assignments && !teacherHasSubjectAssignment(assignments, classId, result.subjectId)) continue;
    saved[`${result.studentId}:${result.subjectId}`] = Number(result.score);
  }

  return {
    exam,
    className: klass.name,
    students: students.map((student) => ({
      id: student.id,
      name: `${student.lastName} ${student.firstName}`,
      admissionNo: student.admissionNo,
    })),
    subjects,
    maxima,
    saved,
  };
}

type ManualEntry = {
  studentId: string;
  subjectId: string;
  finalScore?: number;
  objectiveScore?: number;
  theoryScore?: number;
};

export async function saveManualScriptMarks(input: {
  examId: string;
  classId: string;
  mode: "FINAL" | "SPLIT";
  maxObjective?: number;
  maxTheory?: number;
  entries: ManualEntry[];
}) {
  const session = await requireMarker();
  if (!["FINAL", "SPLIT"].includes(input.mode)) throw new Error("Choose a valid marking method.");
  if (!Array.isArray(input.entries) || input.entries.length === 0 || input.entries.length > 600) {
    throw new Error("Enter at least one score. A maximum of 600 scores can be saved at once.");
  }

  const assignments = session.user.role === "TEACHER"
    ? await getTeacherAssignments(session.user.id)
    : null;
  if (assignments && !assignments.classIds.includes(input.classId)) {
    throw new Error("You can only mark your assigned classes.");
  }

  const studentIds = Array.from(new Set(input.entries.map((entry) => entry.studentId)));
  const subjectIds = Array.from(new Set(input.entries.map((entry) => entry.subjectId)));
  const [students, classSubjects, questions, exam] = await Promise.all([
    db.student.findMany({
      where: { id: { in: studentIds }, classId: input.classId, status: "ACTIVE" },
      select: { id: true },
    }),
    db.classSubject.findMany({
      where: { classId: input.classId },
      select: { subjectId: true },
    }),
    db.examQuestion.findMany({
      where: { examId: input.examId, classId: input.classId },
      select: { subjectId: true, section: true, marks: true },
    }),
    db.exam.findUnique({ where: { id: input.examId }, select: { id: true } }),
  ]);

  if (!exam) throw new Error("Examination not found.");
  if (students.length !== studentIds.length) throw new Error("One or more students are not active members of this class.");

  let allowedSubjectIds = classSubjects.map((item) => item.subjectId);
  if (allowedSubjectIds.length === 0 && !assignments) {
    allowedSubjectIds = (await db.subject.findMany({ select: { id: true } })).map((item) => item.id);
  }
  if (assignments) {
    allowedSubjectIds = allowedSubjectIds.filter((id) =>
      teacherHasSubjectAssignment(assignments, input.classId, id)
    );
  }
  if (subjectIds.some((id) => !allowedSubjectIds.includes(id))) {
    throw new Error("One or more subjects do not belong to this class or are not assigned to you.");
  }

  const maxima: Record<string, { objective: number; theory: number }> = {};
  for (const question of questions) {
    const section = question.section.toUpperCase();
    if (section !== "OBJECTIVE" && section !== "THEORY") continue;
    maxima[question.subjectId] ??= { objective: 0, theory: 0 };
    if (section === "OBJECTIVE") maxima[question.subjectId].objective += question.marks;
    else maxima[question.subjectId].theory += question.marks;
  }

  let splitMax: { objective: number; theory: number } | null = null;
  if (input.mode === "SPLIT" && input.maxObjective !== undefined && input.maxTheory !== undefined) {
    const maxObjective = Number(input.maxObjective);
    const maxTheory = Number(input.maxTheory);
    if (
      !Number.isFinite(maxObjective) || !Number.isFinite(maxTheory) ||
      maxObjective < 0 || maxTheory < 0 || maxObjective + maxTheory <= 0
    ) {
      throw new Error("Enter valid maximum marks for objective and theory.");
    }
    splitMax = { objective: maxObjective, theory: maxTheory };
  }

  const seen = new Set<string>();
  const toSave: { studentId: string; subjectId: string; score: number }[] = [];
  for (const entry of input.entries) {
    const key = `${entry.studentId}:${entry.subjectId}`;
    if (seen.has(key)) throw new Error("The same student and subject appears more than once.");
    seen.add(key);

    let score: number;
    if (input.mode === "FINAL") {
      score = Number(entry.finalScore);
      if (!Number.isFinite(score) || score < 0 || score > 100) {
        throw new Error("Final scores must be between 0 and 100.");
      }
    } else {
      const max = splitMax ?? maxima[entry.subjectId];
      if (!max || max.objective + max.theory <= 0) {
        throw new Error("Enter the maximum objective and theory marks before saving split scores.");
      }
      if (max.objective > 0 && entry.objectiveScore === undefined) {
        throw new Error("Enter the objective mark before saving this split score.");
      }
      if (max.theory > 0 && entry.theoryScore === undefined) {
        throw new Error("Enter the theory mark before saving this split score.");
      }
      const objective = max.objective === 0 ? 0 : Number(entry.objectiveScore);
      const theory = max.theory === 0 ? 0 : Number(entry.theoryScore);
      if (!Number.isFinite(objective) || objective < 0 || objective > max.objective) {
        throw new Error(`Objective score must be between 0 and ${max.objective} for this subject.`);
      }
      if (!Number.isFinite(theory) || theory < 0 || theory > max.theory) {
        throw new Error(`Theory score must be between 0 and ${max.theory} for this subject.`);
      }
      score = Math.round(((objective + theory) / (max.objective + max.theory)) * 10000) / 100;
    }
    toSave.push({ studentId: entry.studentId, subjectId: entry.subjectId, score });
  }

  const CHUNK = 100;
  for (let index = 0; index < toSave.length; index += CHUNK) {
    await db.$transaction(
      toSave.slice(index, index + CHUNK).map((entry) =>
        db.examResult.upsert({
          where: {
            examId_studentId_subjectId: {
              examId: input.examId,
              studentId: entry.studentId,
              subjectId: entry.subjectId,
            },
          },
          update: {
            score: new Decimal(entry.score),
            maxScore: new Decimal(100),
            grade: gradeFor(entry.score),
            enteredById: session.user.id,
          },
          create: {
            examId: input.examId,
            studentId: entry.studentId,
            subjectId: entry.subjectId,
            score: new Decimal(entry.score),
            maxScore: new Decimal(100),
            grade: gradeFor(entry.score),
            enteredById: session.user.id,
          },
        })
      )
    );
  }

  await db.auditLog.create({
    data: {
      actorId: session.user.id,
      action: "EXAM_MANUAL_MARKS_SAVED",
      entity: "ExamResult",
      entityId: input.examId,
      meta: {
        classId: input.classId,
        mode: input.mode,
        scoreEntries: toSave.length,
      },
    },
  });

  revalidatePath("/dashboard/exams");
  revalidatePath("/dashboard/results");
  revalidatePath("/dashboard/reports");
  return { saved: toSave.length };
}

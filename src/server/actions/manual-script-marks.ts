"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { Decimal } from "@prisma/client/runtime/library";
import { revalidatePath } from "next/cache";
import { getTeacherAssignments, teacherHasSubjectAssignment } from "@/server/teacher-access";
import { gradeFor } from "@/lib/quick-mark";
import { checkExamSplit, checkParts, totalOf, type Parts } from "@/lib/ca-exam";

const MARKER_ROLES = ["ADMIN", "MANAGER", "TEACHER"];

async function requireMarker() {
  const session = await auth();
  if (!session?.user || !MARKER_ROLES.includes(session.user.role)) {
    throw new Error("You are not authorised to enter examination marks.");
  }
  return session;
}

const toNum = (value: unknown) => (value === null || value === undefined ? null : Number(value));

export async function getManualMarkingGrid(examId: string, classId: string) {
  const session = await requireMarker();
  const assignments = session.user.role === "TEACHER"
    ? await getTeacherAssignments(session.user.id)
    : null;

  if (assignments && !assignments.classIds.includes(classId)) {
    throw new Error("You can only mark your assigned classes.");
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
      where: { classId },
      include: { subject: { select: { id: true, name: true } } },
    }),
    db.examResult.findMany({
      where: { examId, student: { classId } },
      select: {
        studentId: true,
        subjectId: true,
        score: true,
        caScore: true,
        objectiveScore: true,
        theoryScore: true,
        objectiveMax: true,
        theoryMax: true,
      },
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

  // saved = total out of 100; parts = the CA / objective / theory breakdown when one was entered.
  const saved: Record<string, number> = {};
  const parts: Record<string, { ca: number | null; objective: number | null; theory: number | null }> = {};
  let setup: { objectiveMax: number; theoryMax: number } | null = null;
  for (const result of existing) {
    if (assignments && !teacherHasSubjectAssignment(assignments, classId, result.subjectId)) continue;
    const key = `${result.studentId}:${result.subjectId}`;
    saved[key] = Number(result.score);
    if (result.caScore !== null || result.objectiveScore !== null || result.theoryScore !== null) {
      parts[key] = {
        ca: toNum(result.caScore),
        objective: toNum(result.objectiveScore),
        theory: toNum(result.theoryScore),
      };
    }
    if (!setup && result.objectiveMax !== null && result.theoryMax !== null) {
      setup = { objectiveMax: Number(result.objectiveMax), theoryMax: Number(result.theoryMax) };
    }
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
    saved,
    parts,
    setup,
  };
}

type ManualEntry = {
  studentId: string;
  subjectId: string;
  finalScore?: number;
  caScore?: number;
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
  const [students, classSubjects, exam, existing] = await Promise.all([
    db.student.findMany({
      where: { id: { in: studentIds }, classId: input.classId, status: "ACTIVE" },
      select: { id: true },
    }),
    db.classSubject.findMany({
      where: { classId: input.classId },
      select: { subjectId: true },
    }),
    db.exam.findUnique({ where: { id: input.examId }, select: { id: true } }),
    db.examResult.findMany({
      where: { examId: input.examId, studentId: { in: studentIds }, subjectId: { in: subjectIds } },
      select: { studentId: true, subjectId: true, caScore: true, objectiveScore: true, theoryScore: true },
    }),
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

  let maxObjective = 0;
  let maxTheory = 0;
  if (input.mode === "SPLIT") {
    maxObjective = Number(input.maxObjective);
    maxTheory = Number(input.maxTheory);
    const splitProblem = checkExamSplit(maxObjective, maxTheory);
    if (splitProblem) throw new Error(splitProblem);
  }

  const existingByKey = new Map(
    existing.map((row) => [
      `${row.studentId}:${row.subjectId}`,
      { ca: toNum(row.caScore), objective: toNum(row.objectiveScore), theory: toNum(row.theoryScore) },
    ])
  );

  type ToSave = { studentId: string; subjectId: string; score: number; parts: Parts | null };
  const seen = new Set<string>();
  const toSave: ToSave[] = [];
  for (const entry of input.entries) {
    const key = `${entry.studentId}:${entry.subjectId}`;
    if (seen.has(key)) throw new Error("The same student and subject appears more than once.");
    seen.add(key);

    if (input.mode === "FINAL") {
      const score = Number(entry.finalScore);
      if (!Number.isFinite(score) || score < 0 || score > 100) {
        throw new Error("Final scores must be between 0 and 100.");
      }
      toSave.push({ studentId: entry.studentId, subjectId: entry.subjectId, score, parts: null });
      continue;
    }

    // CA + Exam: anything not typed this time is kept from what was saved before.
    const before = existingByKey.get(key);
    const pick = (typed: number | undefined, kept: number | null | undefined) =>
      typed !== undefined && typed !== null ? Number(typed) : kept ?? null;
    const merged: Parts = {
      ca: pick(entry.caScore, before?.ca),
      objective: pick(entry.objectiveScore, before?.objective),
      theory: pick(entry.theoryScore, before?.theory),
    };
    if (merged.ca === null && merged.objective === null && merged.theory === null) {
      throw new Error("Enter CA, objective or theory marks for each row you save.");
    }
    const problem = checkParts(merged, maxObjective, maxTheory);
    if (problem) throw new Error(problem);
    toSave.push({ studentId: entry.studentId, subjectId: entry.subjectId, score: totalOf(merged), parts: merged });
  }

  const CHUNK = 100;
  for (let index = 0; index < toSave.length; index += CHUNK) {
    await db.$transaction(
      toSave.slice(index, index + CHUNK).map((entry) => {
        // A direct final score replaces any earlier breakdown; a CA + Exam entry stores it.
        const breakdown = entry.parts
          ? {
              caScore: entry.parts.ca === null ? null : new Decimal(entry.parts.ca),
              objectiveScore: entry.parts.objective === null ? null : new Decimal(entry.parts.objective),
              theoryScore: entry.parts.theory === null ? null : new Decimal(entry.parts.theory),
              objectiveMax: new Decimal(maxObjective),
              theoryMax: new Decimal(maxTheory),
            }
          : { caScore: null, objectiveScore: null, theoryScore: null, objectiveMax: null, theoryMax: null };
        return db.examResult.upsert({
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
            ...breakdown,
          },
          create: {
            examId: input.examId,
            studentId: entry.studentId,
            subjectId: entry.subjectId,
            score: new Decimal(entry.score),
            maxScore: new Decimal(100),
            grade: gradeFor(entry.score),
            enteredById: session.user.id,
            ...breakdown,
          },
        });
      })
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

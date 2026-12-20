"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { Decimal } from "@prisma/client/runtime/library";
import { revalidatePath } from "next/cache";
import { getTeacherAssignments, teacherHasSubjectAssignment } from "@/server/teacher-access";
import { checkRow, gradeFor, type KeyItem } from "@/lib/quick-mark";
import { assertPaperReleased, releasedSubjectIds } from "@/lib/exam-release";

const ALLOWED = ["ADMIN", "MANAGER", "TEACHER"];

async function requireMarker() {
  const session = await auth();
  if (!session?.user || !ALLOWED.includes(session.user.role)) throw new Error("Unauthorized");
  return session;
}

// Teachers may only mark the class and subject they teach. Admin and Manager may mark any.
async function assertCanMark(session: Awaited<ReturnType<typeof requireMarker>>, classId: string, subjectId: string) {
  if (session.user.role !== "TEACHER") return;
  const assignments = await getTeacherAssignments(session.user.id);
  if (!teacherHasSubjectAssignment(assignments, classId, subjectId)) {
    throw new Error("You can only mark the class and subject you teach.");
  }
}

// Subjects of a class that have an objective answer key loaded for this exam.
export async function getQuickMarkSubjects(examId: string, classId: string) {
  const session = await requireMarker();
  const grouped = await db.examQuestion.groupBy({
    by: ["subjectId"],
    where: { examId, classId, section: "OBJECTIVE", correctAnswer: { not: null } },
    _count: { _all: true },
  });
  if (grouped.length === 0) return [];

  let allowedIds = grouped.map((g) => g.subjectId);
  if (session.user.role === "TEACHER") {
    const assignments = await getTeacherAssignments(session.user.id);
    allowedIds = allowedIds.filter((id) => teacherHasSubjectAssignment(assignments, classId, id));
    // Teachers can only mark papers the administrator has published.
    const released = await releasedSubjectIds(examId, classId);
    allowedIds = allowedIds.filter((id) => released.has(id));
  }
  const subjects = await db.subject.findMany({
    where: { id: { in: allowedIds } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const counts = new Map(grouped.map((g) => [g.subjectId, g._count._all]));
  return subjects.map((s) => ({ id: s.id, name: s.name, objectiveCount: counts.get(s.id) ?? 0 }));
}

async function loadKey(examId: string, classId: string, subjectId: string) {
  const questions = await db.examQuestion.findMany({
    where: { examId, classId, subjectId },
    orderBy: [{ section: "asc" }, { number: "asc" }],
    select: { section: true, number: true, correctAnswer: true, marks: true },
  });
  const objective = questions.filter((q) => q.section === "OBJECTIVE");
  const theory = questions.filter((q) => q.section === "THEORY");
  const key: KeyItem[] = objective.map((q) => ({ answer: (q.correctAnswer ?? "").toUpperCase(), marks: q.marks }));
  if (key.length === 0) throw new Error("This subject has no objective questions for this class.");
  if (key.some((k) => !"ABCD".includes(k.answer) || k.answer.length !== 1)) {
    throw new Error("Some objective questions have no valid answer key (A, B, C or D). Fix the paper first.");
  }
  const marksSeen = Array.from(new Set(theory.map((t) => t.marks)));
  return {
    key,
    objectiveTotal: key.reduce((s, k) => s + k.marks, 0),
    theoryCount: theory.length,
    // If the theory questions carry different marks, the teacher must set the figure by hand.
    theoryMarksEach: marksSeen.length === 1 ? marksSeen[0] : null,
  };
}

export async function getQuickMarkSheet(examId: string, classId: string, subjectId: string) {
  const session = await requireMarker();
  await assertCanMark(session, classId, subjectId);
  if (session.user.role === "TEACHER") await assertPaperReleased(examId, classId, subjectId);

  const [paper, students, existing, subject, klass, exam] = await Promise.all([
    loadKey(examId, classId, subjectId),
    db.student.findMany({
      where: { classId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, admissionNo: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    db.examResult.findMany({
      where: { examId, subjectId, student: { classId } },
      select: { studentId: true, score: true },
    }),
    db.subject.findUnique({ where: { id: subjectId }, select: { name: true } }),
    db.class.findUnique({ where: { id: classId }, select: { name: true } }),
    db.exam.findUnique({ where: { id: examId }, select: { name: true } }),
  ]);
  if (!subject || !klass || !exam) throw new Error("Exam, class or subject not found.");

  const saved: Record<string, number> = {};
  for (const r of existing) saved[r.studentId] = Number(r.score);

  return {
    examName: exam.name,
    className: klass.name,
    subjectName: subject.name,
    // Sent only after the access check above, so the page can show each score as it is typed.
    // Saving still works the scores out again on the server from the stored key.
    key: paper.key,
    objectiveCount: paper.key.length,
    objectiveTotal: paper.objectiveTotal,
    theoryCount: paper.theoryCount,
    theoryMarksEach: paper.theoryMarksEach,
    students: students.map((s) => ({ id: s.id, name: `${s.lastName} ${s.firstName}`, admissionNo: s.admissionNo })),
    saved,
  };
}

type SaveInput = {
  examId: string;
  classId: string;
  subjectId: string;
  theoryAnswerCount: number; // how many theory questions a pupil answers
  theoryMarksEach: number; // marks for each theory question
  rows: { studentId: string; answers: string; theory: string }[];
};

// Everything is worked out again here from the stored answer key; scores sent by the browser are never trusted.
export async function saveQuickMarks(input: SaveInput) {
  const session = await requireMarker();
  await assertCanMark(session, input.classId, input.subjectId);
  if (session.user.role === "TEACHER") await assertPaperReleased(input.examId, input.classId, input.subjectId);

  if (input.rows.length > 600) throw new Error("Too many rows in one save.");
  const paper = await loadKey(input.examId, input.classId, input.subjectId);

  const n = input.theoryAnswerCount;
  const m = input.theoryMarksEach;
  if (!Number.isInteger(n) || n < 0 || n > paper.theoryCount) {
    throw new Error(`Theory questions to answer must be a whole number from 0 to ${paper.theoryCount}.`);
  }
  if (!(m >= 0 && m <= 100) || !Number.isFinite(m)) throw new Error("Marks per theory question must be from 0 to 100.");
  const theoryMax = n * m;
  const possible = paper.objectiveTotal + theoryMax;
  if (!(possible > 0)) throw new Error("The paper total must be more than zero.");

  const students = await db.student.findMany({
    where: { classId: input.classId, status: "ACTIVE", id: { in: input.rows.map((r) => r.studentId) } },
    select: { id: true, firstName: true, lastName: true },
  });
  const byId = new Map(students.map((s) => [s.id, s]));

  const toSave: { studentId: string; score: number }[] = [];
  const problems: string[] = [];
  for (const row of input.rows) {
    const answers = row.answers.trim();
    const theoryText = row.theory.trim();
    if (answers === "" && theoryText === "") continue; // nothing typed for this pupil
    const student = byId.get(row.studentId);
    if (!student) {
      problems.push("A pupil in the list is not in this class.");
      continue;
    }
    const theory = theoryText === "" ? null : Number(theoryText);
    const result = checkRow({ answers, theory, key: paper.key, theoryMax, possible });
    if (!result.ok) problems.push(`${student.lastName} ${student.firstName}: ${result.reason}`);
    else toSave.push({ studentId: student.id, score: result.outOf100 });
  }
  if (problems.length) throw new Error(`Nothing was saved. Fix these first: ${problems.join(" ")}`);
  if (toSave.length === 0) throw new Error("Type at least one pupil's answers before saving.");

  const CHUNK = 100;
  for (let i = 0; i < toSave.length; i += CHUNK) {
    await db.$transaction(
      toSave.slice(i, i + CHUNK).map((e) =>
        db.examResult.upsert({
          where: {
            examId_studentId_subjectId: { examId: input.examId, studentId: e.studentId, subjectId: input.subjectId },
          },
          update: {
            score: new Decimal(e.score),
            maxScore: new Decimal(100),
            grade: gradeFor(e.score),
            enteredById: session.user.id,
            // A Quick Mark total replaces any earlier CA + Exam breakdown.
            caScore: null,
            objectiveScore: null,
            theoryScore: null,
            objectiveMax: null,
            theoryMax: null,
          },
          create: {
            examId: input.examId,
            studentId: e.studentId,
            subjectId: input.subjectId,
            score: new Decimal(e.score),
            maxScore: new Decimal(100),
            grade: gradeFor(e.score),
            enteredById: session.user.id,
          },
        })
      )
    );
  }

  revalidatePath("/dashboard/results");
  revalidatePath("/dashboard/exams");
  revalidatePath("/dashboard/reports");
  return { saved: toSave.length };
}

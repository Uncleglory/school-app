"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { getTeacherAssignments, teacherHasSubjectAssignment, teacherSubjectIdsForClass } from "@/server/teacher-access";
import { canManageExamQuestions, canViewExamQuestionCounts } from "@/lib/exam-permissions";
import { assertPaperReleased, releasedSubjectIds } from "@/lib/exam-release";

const ROLES = ["ADMIN", "MANAGER", "TEACHER"];

// Adding, changing and deleting questions is for the administrator only.
async function requireQuestionAdmin() {
  const session = await auth();
  if (!session?.user || !canManageExamQuestions(session.user.role)) {
    throw new Error("Only the administrator can add, edit or delete exam questions.");
  }
  return session;
}

// Reading questions: staff may read the papers they are assigned to.
async function requireAccess(classId: string, subjectId: string) {
  const session = await auth();
  if (!session?.user || !ROLES.includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  if (session.user.role === "TEACHER") {
    const assignments = await getTeacherAssignments(session.user.id);
    if (!teacherHasSubjectAssignment(assignments, classId, subjectId)) {
      throw new Error("You can only work on your assigned class and subject");
    }
  }
  return session;
}

// Subjects offered by a class (all subjects if the class has none set up yet)
export async function getClassSubjects(classId: string) {
  const session = await auth();
  if (!session?.user || !ROLES.includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  const teacher =
    session.user.role === "TEACHER" ? await getTeacherAssignments(session.user.id) : null;
  if (teacher && !teacher.classIds.includes(classId)) {
    throw new Error("You can only view your assigned classes");
  }

  const classSubjects = await db.classSubject.findMany({
    where: { classId, ...(teacher ? { subjectId: { in: teacherSubjectIdsForClass(teacher, classId) } } : {}) },
    include: { subject: { select: { id: true, name: true } } },
  });
  let subjects = classSubjects.map((cs) => cs.subject);
  if (subjects.length === 0 && !teacher) {
    subjects = await db.subject.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }
  subjects.sort((a, b) => a.name.localeCompare(b.name));
  return subjects;
}

// How many objective / theory questions each subject has for this exam and class.
// Teachers are restricted to assigned classes and subjects within those classes.
export async function getQuestionCounts(examId: string, classId: string) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const teacher =
    session.user.role === "TEACHER" ? await getTeacherAssignments(session.user.id) : null;
  const isAssignedClass = !!teacher?.classIds.includes(classId);
  if (!canViewExamQuestionCounts(session.user.role, isAssignedClass)) {
    throw new Error("You can only view question counts for your assigned classes.");
  }

  let allowedSubjectIds = teacher ? teacherSubjectIdsForClass(teacher, classId) : null;
  if (allowedSubjectIds) {
    // Teachers only see papers the administrator has published.
    const released = await releasedSubjectIds(examId, classId);
    allowedSubjectIds = allowedSubjectIds.filter((id) => released.has(id));
  }
  const rows = await db.examQuestion.groupBy({
    by: ["subjectId", "section"],
    where: {
      examId,
      classId,
      ...(allowedSubjectIds ? { subjectId: { in: allowedSubjectIds } } : {}),
    },
    _count: { _all: true },
  });
  const counts: Record<string, { objective: number; theory: number }> = {};
  for (const r of rows) {
    const entry = (counts[r.subjectId] ??= { objective: 0, theory: 0 });
    if (r.section === "OBJECTIVE") entry.objective = r._count._all;
    else entry.theory = r._count._all;
  }
  return counts;
}

export async function getQuestionSet(examId: string, classId: string, subjectId: string) {
  const session = await requireAccess(classId, subjectId);
  if (session.user.role === "TEACHER") await assertPaperReleased(examId, classId, subjectId);
  const rows = await db.examQuestion.findMany({
    where: { examId, classId, subjectId },
    orderBy: [{ section: "asc" }, { number: "asc" }],
  });
  return rows.map((q) => ({
    id: q.id,
    section: q.section,
    number: q.number,
    questionText: q.questionText,
    optionA: q.optionA,
    optionB: q.optionB,
    optionC: q.optionC,
    optionD: q.optionD,
    correctAnswer: q.correctAnswer,
    markingGuide: q.markingGuide,
    marks: q.marks,
    questionImageUrl: q.questionImageUrl,
  }));
}

export async function saveQuestions(data: {
  examId: string;
  classId: string;
  subjectId: string;
  objectiveMarks: number;
  theoryMarks: number;
  replace: boolean;
  questions: {
    section: "OBJECTIVE" | "THEORY";
    questionText: string;
    optionA?: string;
    optionB?: string;
    optionC?: string;
    optionD?: string;
    correctAnswer?: string;
    markingGuide?: string;
  }[];
}) {
  await requireQuestionAdmin();

  if (data.questions.length === 0) throw new Error("There are no questions to save");
  if (data.questions.length > 200) throw new Error("Save at most 200 questions at a time");
  for (const m of [data.objectiveMarks, data.theoryMarks]) {
    if (!Number.isInteger(m) || m < 1 || m > 100) {
      throw new Error("Marks must be a whole number from 1 to 100");
    }
  }

  const [exam, klass, subject] = await Promise.all([
    db.exam.findUnique({ where: { id: data.examId }, select: { id: true } }),
    db.class.findUnique({ where: { id: data.classId }, select: { id: true } }),
    db.subject.findUnique({ where: { id: data.subjectId }, select: { id: true } }),
  ]);
  if (!exam || !klass || !subject) throw new Error("Exam, class or subject not found");

  const saved = await db.$transaction(async (tx) => {
    if (data.replace) {
      await tx.examQuestion.deleteMany({
        where: { examId: data.examId, classId: data.classId, subjectId: data.subjectId },
      });
    }
    const existing = await tx.examQuestion.groupBy({
      by: ["section"],
      where: { examId: data.examId, classId: data.classId, subjectId: data.subjectId },
      _max: { number: true },
    });
    const next: Record<string, number> = { OBJECTIVE: 0, THEORY: 0 };
    for (const e of existing) next[e.section] = e._max.number ?? 0;

    const rows = data.questions.map((q) => {
      const section = q.section === "OBJECTIVE" ? "OBJECTIVE" : "THEORY";
      next[section] += 1;
      const text = q.questionText.trim();
      if (!text) throw new Error("A question has no text");
      const answer = q.correctAnswer?.trim().toUpperCase() || null;
      if (answer && !["A", "B", "C", "D"].includes(answer)) {
        throw new Error("The correct answer must be A, B, C or D");
      }
      return {
        examId: data.examId,
        classId: data.classId,
        subjectId: data.subjectId,
        section,
        number: next[section],
        questionText: text,
        optionA: section === "OBJECTIVE" ? q.optionA?.trim() || null : null,
        optionB: section === "OBJECTIVE" ? q.optionB?.trim() || null : null,
        optionC: section === "OBJECTIVE" ? q.optionC?.trim() || null : null,
        optionD: section === "OBJECTIVE" ? q.optionD?.trim() || null : null,
        correctAnswer: section === "OBJECTIVE" ? answer : null,
        markingGuide: section === "THEORY" ? q.markingGuide?.trim() || null : null,
        marks: section === "OBJECTIVE" ? data.objectiveMarks : data.theoryMarks,
      };
    });
    await tx.examQuestion.createMany({ data: rows });
    return rows.length;
  });

  revalidatePath("/dashboard/exams/questions");
  return { saved };
}

export async function deleteQuestion(id: string) {
  await requireQuestionAdmin();
  const q = await db.examQuestion.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!q) throw new Error("Question not found");
  await db.examQuestion.delete({ where: { id } });
  revalidatePath("/dashboard/exams/questions");
}


/**
 * Attach a Vercel Blob image to one existing question.
 * This updates only questionImageUrl; options, answers and marks remain untouched.
 */
export async function saveQuestionImageUrl(questionId: string, imageUrl: string) {
  await requireQuestionAdmin();

  let parsed: URL;
  try {
    parsed = new URL(imageUrl);
  } catch {
    throw new Error("The uploaded image URL is invalid.");
  }
  if (
    parsed.protocol !== "https:" ||
    !parsed.hostname.endsWith(".blob.vercel-storage.com") ||
    !parsed.pathname.includes("/exam-questions/nursery2-numberwork/")
  ) {
    throw new Error("Only Nursery 2 pilot images uploaded to the school's Vercel Blob storage are allowed.");
  }

  const question = await db.examQuestion.findUnique({
    where: { id: questionId },
    select: {
      id: true,
      number: true,
      section: true,
      class: { select: { name: true } },
      subject: { select: { name: true } },
    },
  });
  if (!question) throw new Error("Question not found.");

  const allowedNumbers = [1, 11, 12, 14, 15];
  if (
    question.class.name.trim().toLowerCase() !== "nursery 2" ||
    question.subject.name.trim().toLowerCase() !== "number work" ||
    question.section !== "OBJECTIVE" ||
    !allowedNumbers.includes(question.number)
  ) {
    throw new Error("Pictures can only be attached to Nursery 2 Number Work pilot questions 1, 11, 12, 14 and 15.");
  }

  await db.examQuestion.update({
    where: { id: questionId },
    data: { questionImageUrl: parsed.toString() },
  });
  revalidatePath("/dashboard/exams/questions");
  revalidatePath("/dashboard/exams/print");
  return { success: true };
}

"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { canManageExamQuestions } from "@/lib/exam-permissions";

const STAFF_ROLES = ["ADMIN", "MANAGER", "TEACHER"];

async function requireStaff() {
  const session = await auth();
  if (!session?.user || !STAFF_ROLES.includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return session;
}

// Printing exam papers is for the administrator and the school manager.
async function requirePrintAdmin() {
  const session = await auth();
  if (!session?.user || !canManageExamQuestions(session.user.role)) {
    throw new Error("Only the administrator or the school manager can print exam papers.");
  }
  return session;
}

/** Summary of every exam paper that has questions for a given class */
export async function getExamSummaryForClass(classId: string) {
  await requireStaff();
  if (!classId) return { className: "", exams: [] as never[] };

  const rows = await db.examQuestion.groupBy({
    by: ["examId", "subjectId", "section"],
    where: { classId },
    _count: { _all: true },
    _sum: { marks: true },
  });

  if (rows.length === 0) return { className: "", exams: [] as never[] };

  const examIds = [...new Set(rows.map((r) => r.examId))];
  const subjectIds = [...new Set(rows.map((r) => r.subjectId))];

  const [exams, subjects, klass] = await Promise.all([
    db.exam.findMany({
      where: { id: { in: examIds } },
      include: { academicYear: true, term: true },
      orderBy: [{ startDate: "desc" }, { name: "asc" }],
    }),
    db.subject.findMany({
      where: { id: { in: subjectIds } },
      select: { id: true, name: true, code: true },
    }),
    db.class.findUnique({ where: { id: classId }, select: { id: true, name: true } }),
  ]);

  const subjectMap = Object.fromEntries(subjects.map((s) => [s.id, s]));

  type Paper = {
    subjectId: string;
    subjectName: string;
    subjectCode: string;
    objective: number;
    theory: number;
    totalMarks: number;
  };

  const byExam = new Map<
    string,
    {
      examId: string;
      examName: string;
      examType: string;
      year: string;
      term: string | null;
      isPublished: boolean;
      papers: Paper[];
    }
  >();

  for (const exam of exams) {
    byExam.set(exam.id, {
      examId: exam.id,
      examName: exam.name,
      examType: exam.type,
      year: exam.academicYear.name,
      term: exam.term?.name ?? null,
      isPublished: exam.isPublished,
      papers: [],
    });
  }

  const paperMap = new Map<string, Paper & { examId: string }>();

  for (const r of rows) {
    const key = `${r.examId}::${r.subjectId}`;
    let paper = paperMap.get(key);
    if (!paper) {
      const sub = subjectMap[r.subjectId];
      paper = {
        examId: r.examId,
        subjectId: r.subjectId,
        subjectName: sub?.name ?? "Unknown",
        subjectCode: sub?.code ?? "",
        objective: 0,
        theory: 0,
        totalMarks: 0,
      };
      paperMap.set(key, paper);
    }
    if (r.section === "OBJECTIVE") paper.objective = r._count._all;
    else paper.theory = r._count._all;
    paper.totalMarks += r._sum.marks ?? 0;
  }

  for (const paper of paperMap.values()) {
    const entry = byExam.get(paper.examId);
    if (!entry) continue;
    entry.papers.push({
      subjectId: paper.subjectId,
      subjectName: paper.subjectName,
      subjectCode: paper.subjectCode,
      objective: paper.objective,
      theory: paper.theory,
      totalMarks: paper.totalMarks,
    });
  }

  for (const entry of byExam.values()) {
    entry.papers.sort((a, b) => a.subjectName.localeCompare(b.subjectName));
  }

  return {
    className: klass?.name ?? "",
    exams: [...byExam.values()].filter((e) => e.papers.length > 0),
  };
}

/** Questions for one paper, ready for student printing (no answers / no marking guide) */
export async function getPrintablePaper(
  examId: string,
  classId: string,
  subjectId: string
) {
  await requirePrintAdmin();

  const [exam, klass, subject, questions] = await Promise.all([
    db.exam.findUnique({
      where: { id: examId },
      include: { academicYear: true, term: true },
    }),
    db.class.findUnique({ where: { id: classId }, select: { id: true, name: true } }),
    db.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, code: true },
    }),
    db.examQuestion.findMany({
      where: { examId, classId, subjectId },
      orderBy: [{ section: "asc" }, { number: "asc" }],
      select: {
        section: true,
        number: true,
        questionText: true,
        optionA: true,
        optionB: true,
        optionC: true,
        optionD: true,
        marks: true,
      },
    }),
  ]);

  if (!exam || !klass || !subject) throw new Error("Exam, class or subject not found");
  if (questions.length === 0) throw new Error("No questions loaded for this paper");

  const objective = questions.filter((q) => q.section === "OBJECTIVE");
  const theory = questions.filter((q) => q.section === "THEORY");
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

  return {
    exam: {
      id: exam.id,
      name: exam.name,
      type: exam.type,
      year: exam.academicYear.name,
      term: exam.term?.name ?? null,
    },
    className: klass.name,
    subject: { id: subject.id, name: subject.name, code: subject.code },
    objective,
    theory,
    totalMarks,
    questionCount: questions.length,
  };
}

/** List of classes that already have at least one exam paper loaded */
export async function getClassesWithExamPapers() {
  await requirePrintAdmin();
  const rows = await db.examQuestion.groupBy({
    by: ["classId"],
    _count: { _all: true },
  });
  if (rows.length === 0) return [];
  const classes = await db.class.findMany({
    where: { id: { in: rows.map((r) => r.classId) } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const countMap = Object.fromEntries(rows.map((r) => [r.classId, r._count._all]));
  return classes.map((c) => ({ ...c, questionCount: countMap[c.id] ?? 0 }));
}

/** Load several papers at once for batch printing (no answers / no marking guides) */
export async function getPrintablePapersBatch(
  classId: string,
  papers: { examId: string; subjectId: string }[]
) {
  await requirePrintAdmin();
  if (!classId) throw new Error("Class is required");
  if (!papers.length) throw new Error("Select at least one paper");
  if (papers.length > 40) throw new Error("Print at most 40 papers at a time");

  // De-duplicate
  const seen = new Set<string>();
  const unique = papers.filter((p) => {
    const key = `${p.examId}::${p.subjectId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const results = [];
  for (const p of unique) {
    try {
      results.push(await getPrintablePaper(p.examId, classId, p.subjectId));
    } catch {
      // skip empty / missing papers
    }
  }
  if (results.length === 0) throw new Error("None of the selected papers have questions loaded");
  return results;
}

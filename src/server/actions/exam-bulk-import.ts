"use server";

import { createHash } from "node:crypto";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertExamUnpublished, assertNoDuplicatePackage, assertReplacementSnapshot, expectedCounts, fingerprintQuestionRows, replacementQuestionScope } from "@/lib/exam-import-safety";

const objectiveSchema = z.object({
  question: z.string().trim().min(1),
  options: z.object({ A: z.string().trim().min(1), B: z.string().trim().min(1), C: z.string().trim().min(1), D: z.string().trim().min(1) }),
  answer: z.enum(["A", "B", "C", "D"]),
  marks: z.number().int().min(1).max(100).optional(),
});
const theorySchema = z.object({
  question: z.string().trim().min(1),
  markingGuide: z.string().trim().optional(),
  marks: z.number().int().min(1).max(100).optional(),
});
const packageSchema = z.object({
  version: z.literal(1),
  papers: z.array(z.object({
    class: z.string().trim().min(1),
    subject: z.string().trim().min(1),
    objective: z.array(objectiveSchema).default([]),
    theory: z.array(theorySchema).default([]),
  })).min(1).max(300),
}).passthrough();

type PackageData = z.infer<typeof packageSchema>;
type PreparedPaper = {
  classId: string; className: string; subjectId: string; subjectName: string;
  objective: PackageData["papers"][number]["objective"];
  theory: PackageData["papers"][number]["theory"];
  existingCount: number; existingFingerprint: string;
};

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) throw new Error("Only administrators can bulk import examinations.");
  return session;
}
function normalise(value: string) { return value.toLowerCase().replace(/[^a-z0-9]/g, ""); }


async function prepareImport(examId: string, fileName: string, raw: unknown) {
  const session = await requireAdmin();
  const rawText = JSON.stringify(raw);
  if (rawText.length > 5_000_000) throw new Error("The import package is larger than 5 MB. Split it into smaller packages.");
  const parsed = packageSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Invalid import package: ${parsed.error.issues.slice(0, 5).map((i) => i.message).join("; ")}`);
  const payload = parsed.data;
  const questionTotal = payload.papers.reduce((sum, p) => sum + p.objective.length + p.theory.length, 0);
  if (questionTotal > 3000) throw new Error("A single import is limited to 3,000 questions. Split the package.");

  const exam = await db.exam.findUnique({ where: { id: examId }, select: { id: true, name: true, isPublished: true } });
  if (!exam) throw new Error("The selected examination no longer exists.");
  if (exam.isPublished) throw new Error("This examination is already published. Bulk imports are blocked to protect published papers.");

  const [classes, subjects] = await Promise.all([
    db.class.findMany({ select: { id: true, name: true } }),
    db.subject.findMany({ select: { id: true, name: true } }),
  ]);
  const classMap = new Map(classes.map((c) => [normalise(c.name), c]));
  const subjectMap = new Map(subjects.map((s) => [normalise(s.name), s]));
  const seen = new Set<string>();
  const errors: string[] = [];
  const warnings: string[] = [];
  const papers: PreparedPaper[] = [];

  for (const [index, paper] of payload.papers.entries()) {
    const label = `Paper ${index + 1} (${paper.class} / ${paper.subject})`;
    const klass = classMap.get(normalise(paper.class));
    const subject = subjectMap.get(normalise(paper.subject));
    if (!klass) { errors.push(`${label}: class not found. Use the exact class name shown in the app.`); continue; }
    if (!subject) { errors.push(`${label}: subject not found. Use the exact subject name shown in the app.`); continue; }
    const key = `${klass.id}:${subject.id}`;
    if (seen.has(key)) { errors.push(`${label}: the same class and subject appear more than once in this package.`); continue; }
    seen.add(key);
    if (!paper.objective.length && !paper.theory.length) { errors.push(`${label}: no questions were supplied.`); continue; }
    if (paper.objective.some((q) => !["A", "B", "C", "D"].includes(q.answer))) errors.push(`${label}: an objective answer is invalid.`);
    const existingRows = await db.examQuestion.findMany({
      where: { examId, classId: klass.id, subjectId: subject.id },
      select: { id: true, section: true, number: true, questionText: true, optionA: true, optionB: true, optionC: true, optionD: true, correctAnswer: true, markingGuide: true, marks: true, createdAt: true },
      orderBy: [{ section: "asc" }, { number: "asc" }, { id: "asc" }],
    });
    const existingCount = existingRows.length;
    const existingFingerprint = fingerprintQuestionRows(existingRows);
    if (existingCount) warnings.push(`${label}: ${existingCount} questions currently exist. Append mode skips them; replacement mode can replace only these selected papers after confirmation.`);
    const expected = expectedCounts(klass.name);
    if (expected && paper.objective.length !== expected.objective) {
      errors.push(`${label}: objective count must be exactly ${expected.objective}; package contains ${paper.objective.length}.`);
    }
    if (expected && paper.theory.length !== expected.theory) {
      errors.push(`${label}: theory count must be exactly ${expected.theory}; package contains ${paper.theory.length}.`);
    }
    papers.push({ classId: klass.id, className: klass.name, subjectId: subject.id, subjectName: subject.name, objective: paper.objective, theory: paper.theory, existingCount, existingFingerprint });
  }
  const contentHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const cleanName = (fileName || "bulk-exam-import.json").replaceAll("/", "-").replaceAll(String.fromCharCode(92), "-").slice(0, 160);
  const previous = await db.examImportBatch.findUnique({ where: { examId_contentHash: { examId, contentHash } }, select: { id: true } });
  if (previous) errors.push("This exact package has already been imported into this examination.");
  return { session, exam, payload, papers, errors, warnings, contentHash, cleanName, questionTotal };
}

export async function previewBulkExamImport(examId: string, fileName: string, payload: unknown) {
  const prepared = await prepareImport(examId, fileName, payload);
  return {
    examName: prepared.exam.name,
    paperCount: prepared.papers.length,
    questionCount: prepared.questionTotal,
    importablePapers: prepared.papers.filter((p) => p.existingCount === 0).length,
    skippedPapers: prepared.papers.filter((p) => p.existingCount > 0).length,
    errors: prepared.errors,
    warnings: prepared.warnings,
    papers: prepared.papers.map((p) => ({ className: p.className, subjectName: p.subjectName, objectiveCount: p.objective.length, theoryCount: p.theory.length, existingCount: p.existingCount, existingFingerprint: p.existingFingerprint })),
  };
}

export async function saveBulkExamImport(examId: string, fileName: string, payload: unknown) {
  const prepared = await prepareImport(examId, fileName, payload);
  if (prepared.errors.length) throw new Error(prepared.errors.join(" "));
  const toImport = prepared.papers.filter((p) => p.existingCount === 0);
  if (!toImport.length) throw new Error("There are no new papers to import. Existing papers were not changed.");
  const questionsImported = toImport.reduce((sum, p) => sum + p.objective.length + p.theory.length, 0);
  const batch = await db.$transaction(async (tx) => {
    const liveExam = await tx.exam.findUnique({ where: { id: examId }, select: { isPublished: true } });
    if (!liveExam) throw new Error("The examination was removed after preview. Nothing was imported.");
    assertExamUnpublished(liveExam.isPublished, "The examination was published after preview. Nothing was imported.");
    const previous = await tx.examImportBatch.findUnique({ where: { examId_contentHash: { examId, contentHash: prepared.contentHash } }, select: { id: true } });
    assertNoDuplicatePackage(Boolean(previous));
    for (const paper of toImport) {
      const concurrentCount = await tx.examQuestion.count({ where: { examId, classId: paper.classId, subjectId: paper.subjectId } });
      if (concurrentCount) throw new Error(`${paper.className} / ${paper.subjectName} gained questions after preview. Nothing was imported; preview the package again.`);
      const rows = [
        ...paper.objective.map((q, i) => ({ examId, classId: paper.classId, subjectId: paper.subjectId, section: "OBJECTIVE", number: i + 1, questionText: q.question, optionA: q.options.A, optionB: q.options.B, optionC: q.options.C, optionD: q.options.D, correctAnswer: q.answer, markingGuide: null, marks: q.marks ?? 1 })),
        ...paper.theory.map((q, i) => ({ examId, classId: paper.classId, subjectId: paper.subjectId, section: "THEORY", number: i + 1, questionText: q.question, optionA: null, optionB: null, optionC: null, optionD: null, correctAnswer: null, markingGuide: q.markingGuide || null, marks: q.marks ?? 15 })),
      ];
      await tx.examQuestion.createMany({ data: rows });
    }
    return tx.examImportBatch.create({ data: { examId, createdById: prepared.session.user.id, fileName: prepared.cleanName, contentHash: prepared.contentHash, totalPapers: toImport.length, totalQuestions: questionsImported } });
  }, { isolationLevel: "Serializable" });
  revalidatePath("/dashboard/exams/questions");
  revalidatePath("/dashboard/exams/bulk-import");
  return { batchId: batch.id, papersImported: toImport.length, papersSkipped: prepared.papers.length - toImport.length, questionsImported };
}

export async function getBulkExamImportHistory(examId: string) {
  await requireAdmin();
  const rows = await db.examImportBatch.findMany({ where: { examId }, orderBy: { createdAt: "desc" }, take: 20, include: { createdBy: { select: { firstName: true, lastName: true } } } });
  return rows.map((r) => ({ id: r.id, fileName: r.fileName, totalPapers: r.totalPapers, totalQuestions: r.totalQuestions, createdAt: r.createdAt.toISOString(), createdBy: `${r.createdBy.firstName} ${r.createdBy.lastName}` }));
}


// Explicit replacement path. This is intentionally separate from the append-only importer.
// It replaces question rows only for the class/subject papers included in this package.
const replacementSnapshotSchema = z.array(z.object({
  className: z.string().trim().min(1),
  subjectName: z.string().trim().min(1),
  existingFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})).min(1).max(300);

export async function replaceBulkExamImport(examId: string, fileName: string, payload: unknown, expectedSnapshots: unknown) {
  const prepared = await prepareImport(examId, fileName, payload);
  if (prepared.errors.length) throw new Error(prepared.errors.join(" "));
  const papers = prepared.papers;
  if (!papers.length) throw new Error("There are no valid papers to replace.");
  const snapshots = replacementSnapshotSchema.safeParse(expectedSnapshots);
  if (!snapshots.success) throw new Error("Replacement preview is missing or invalid. Preview the package again before replacing.");
  const expectedByPaper = new Map(snapshots.data.map((item) => [`${normalise(item.className)}:${normalise(item.subjectName)}`, item.existingFingerprint]));
  if (expectedByPaper.size !== papers.length || papers.some((paper) => expectedByPaper.get(`${normalise(paper.className)}:${normalise(paper.subjectName)}`) !== paper.existingFingerprint)) {
    throw new Error("Questions changed since the replacement preview. Nothing was replaced; preview the package again.");
  }
  const questionsImported = papers.reduce((sum, p) => sum + p.objective.length + p.theory.length, 0);
  const batch = await db.$transaction(async (tx) => {
    const liveExam = await tx.exam.findUnique({ where: { id: examId }, select: { isPublished: true } });
    if (!liveExam) throw new Error("The examination was removed after preview. Nothing was replaced.");
    assertExamUnpublished(liveExam.isPublished, "The examination was published after preview. Nothing was replaced.");
    const previous = await tx.examImportBatch.findUnique({ where: { examId_contentHash: { examId, contentHash: prepared.contentHash } }, select: { id: true } });
    assertNoDuplicatePackage(Boolean(previous));
    for (const paper of papers) {
      const scope = replacementQuestionScope(examId, paper.classId, paper.subjectId);
      const currentRows = await tx.examQuestion.findMany({
        where: scope,
        select: { id: true, section: true, number: true, questionText: true, optionA: true, optionB: true, optionC: true, optionD: true, correctAnswer: true, markingGuide: true, marks: true, createdAt: true },
        orderBy: [{ section: "asc" }, { number: "asc" }, { id: "asc" }],
      });
      const currentFingerprint = fingerprintQuestionRows(currentRows);
      assertReplacementSnapshot(paper.existingFingerprint, currentFingerprint, `${paper.className} / ${paper.subjectName}`);
      await tx.examQuestion.deleteMany({ where: scope });
      const rows = [
        ...paper.objective.map((q, i) => ({ examId, classId: paper.classId, subjectId: paper.subjectId, section: "OBJECTIVE", number: i + 1, questionText: q.question, optionA: q.options.A, optionB: q.options.B, optionC: q.options.C, optionD: q.options.D, correctAnswer: q.answer, markingGuide: null, marks: q.marks ?? 1 })),
        ...paper.theory.map((q, i) => ({ examId, classId: paper.classId, subjectId: paper.subjectId, section: "THEORY", number: i + 1, questionText: q.question, optionA: null, optionB: null, optionC: null, optionD: null, correctAnswer: null, markingGuide: q.markingGuide || null, marks: q.marks ?? 15 })),
      ];
      await tx.examQuestion.createMany({ data: rows });
    }
    return tx.examImportBatch.create({ data: { examId, createdById: prepared.session.user.id, fileName: prepared.cleanName, contentHash: prepared.contentHash, totalPapers: papers.length, totalQuestions: questionsImported } });
  }, { isolationLevel: "Serializable" });
  revalidatePath("/dashboard/exams/questions");
  revalidatePath("/dashboard/exams/bulk-import");
  return { batchId: batch.id, papersReplaced: papers.length, questionsImported };
}

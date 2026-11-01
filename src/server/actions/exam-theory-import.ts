"use server";

import { createHash } from "node:crypto";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const theoryQuestionSchema = z.object({
  question: z.string().trim().min(1),
  markingGuide: z.string().trim().optional(),
  marks: z.number().int().min(1).max(100).default(8),
});

const theoryPackageSchema = z.object({
  version: z.literal(1),
  papers: z.array(z.object({
    class: z.string().trim().min(1),
    subject: z.string().trim().min(1),
    objective: z.array(z.unknown()).max(0).default([]),
    theory: z.array(theoryQuestionSchema).length(5),
  })).length(18),
});

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export async function importSS2TheoryOnly(examId: string, fileName: string, raw: unknown) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only administrators can import examination questions.");
  }

  const parsed = theoryPackageSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("Invalid theory-only package. It must contain exactly 18 papers, five theory questions per paper, and no objective questions.");
  }
  const payload = parsed.data;
  const seen = new Set<string>();
  for (const paper of payload.papers) {
    if (normalize(paper.class) !== "sss2") throw new Error("This importer accepts SSS 2 papers only.");
    const key = normalize(paper.subject);
    if (seen.has(key)) throw new Error(`Duplicate subject in package: ${paper.subject}`);
    seen.add(key);
  }

  const contentHash = createHash("sha256")
    .update(JSON.stringify({ mode: "SS2_THEORY_ONLY", payload }))
    .digest("hex");

  const result = await db.$transaction(async (tx) => {
    const exam = await tx.exam.findUnique({
      where: { id: examId },
      select: { id: true, isPublished: true },
    });
    if (!exam) throw new Error("The selected examination no longer exists.");
    if (exam.isPublished) throw new Error("Published examinations cannot be changed.");

    const previousBatch = await tx.examImportBatch.findUnique({
      where: { examId_contentHash: { examId, contentHash } },
      select: { id: true },
    });
    if (previousBatch) throw new Error("This exact theory-only package has already been imported.");

    const classes = await tx.class.findMany({ select: { id: true, name: true } });
    const subjects = await tx.subject.findMany({ select: { id: true, name: true } });
    const classRecord = classes.find((item) => normalize(item.name) === "sss2");
    if (!classRecord) throw new Error("SSS 2 was not found in the school database.");

    const rows: {
      examId: string; classId: string; subjectId: string; section: string; number: number;
      questionText: string; optionA: null; optionB: null; optionC: null; optionD: null;
      correctAnswer: null; markingGuide: string | null; marks: number;
    }[] = [];

    for (const paper of payload.papers) {
      const subject = subjects.find((item) => normalize(item.name) === normalize(paper.subject));
      if (!subject) throw new Error(`Subject not found in the database: ${paper.subject}`);

      const [objectiveCount, theoryCount] = await Promise.all([
        tx.examQuestion.count({ where: { examId, classId: classRecord.id, subjectId: subject.id, section: "OBJECTIVE" } }),
        tx.examQuestion.count({ where: { examId, classId: classRecord.id, subjectId: subject.id, section: "THEORY" } }),
      ]);
      if (objectiveCount !== 30) {
        throw new Error(`Safety check failed for ${paper.subject}: expected 30 existing objective questions, found ${objectiveCount}. Nothing was imported.`);
      }
      if (theoryCount !== 0) {
        throw new Error(`Safety check failed for ${paper.subject}: ${theoryCount} theory questions already exist. Nothing was imported; no existing questions will be overwritten.`);
      }

      paper.theory.forEach((question, index) => rows.push({
        examId,
        classId: classRecord.id,
        subjectId: subject.id,
        section: "THEORY",
        number: index + 1,
        questionText: question.question,
        optionA: null, optionB: null, optionC: null, optionD: null,
        correctAnswer: null,
        markingGuide: question.markingGuide ?? null,
        marks: question.marks,
      }));
    }

    await tx.examQuestion.createMany({ data: rows });
    const batch = await tx.examImportBatch.create({
      data: {
        examId,
        createdById: session.user.id,
        fileName: fileName.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 160) || "ss2-theory-only.json",
        contentHash,
        totalPapers: payload.papers.length,
        totalQuestions: rows.length,
      },
      select: { id: true },
    });
    return { batchId: batch.id, papersImported: payload.papers.length, questionsImported: rows.length };
  }, { isolationLevel: "Serializable" });

  revalidatePath("/dashboard/exams/questions");
  revalidatePath("/dashboard/exams/bulk-import");
  return result;
}

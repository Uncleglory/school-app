"use server";

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const objectiveSchema = z.object({
  question: z.string().trim().min(1),
  options: z.object({
    A: z.string().trim().min(1), B: z.string().trim().min(1),
    C: z.string().trim().min(1), D: z.string().trim().min(1),
  }),
  answer: z.enum(["A", "B", "C", "D"]),
  marks: z.number().int().min(1).max(100).optional(),
});
const theorySchema = z.object({
  question: z.string().trim().min(1),
  markingGuide: z.string().trim().min(1),
  marks: z.number().int().min(1).max(100).optional(),
});
const packageSchema = z.object({
  version: z.literal(1),
  papers: z.array(z.object({
    class: z.string().trim().min(1),
    subject: z.string().trim().min(1),
    objective: z.array(objectiveSchema),
    theory: z.array(theorySchema),
  })).min(1).max(30),
}).passthrough();

type ExamPackage = z.infer<typeof packageSchema>;
type Paper = {
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  objective: ExamPackage["papers"][number]["objective"];
  theory: ExamPackage["papers"][number]["theory"];
};
type SnapshotRow = {
  id: string; examId: string; classId: string; subjectId: string; section: string;
  number: number; questionText: string; optionA: string | null; optionB: string | null;
  optionC: string | null; optionD: string | null; correctAnswer: string | null;
  markingGuide: string | null; marks: number; createdAt: Date;
};
type TokenPayload = {
  examId: string; userId: string; ss2Hash: string; ss3Hash: string;
  snapshotHash: string; protectedIrsHash: string; expiresAt: number;
};

const EXPECTED_EXAM_ID = "cmusf9ssn0001jr04z8kug8v4";
const EXPECTED_PAPERS = 18;
const OBJECTIVES_PER_PAPER = 30;
const THEORY_PER_PAPER = 5;
const REPLACEMENT_QUESTION_COUNT = 1225;
const REPLACEMENT_PAPER_COUNT = 35;
const IRS_SUBJECT_NORMALIZED = "islamicreligiousstudies";
const SUBJECT_ALIASES: Record<string, string> = {
  generalmathematics: "mathematics",
  financialaccounting: "accounts",
  fashiondesigningclothingandtextiles: "fashiondesign",
  christianreligiousstudiescrs: "christianreligiousstudies",
  islamicreligiousstudiesirs: IRS_SUBJECT_NORMALIZED,
};

function normalise(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}
function sha(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
function signingSecret() {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured; preview signing is unavailable.");
  return secret;
}
function sign(payload: TokenPayload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", signingSecret()).update(encoded).digest("base64url");
  return encoded + "." + signature;
}
function verifyToken(token: string): TokenPayload {
  if (typeof token !== "string" || token.length > 4000) throw new Error("Preview expired or invalid. Please preview both packages again.");
  const parts = token.split(".");
  if (parts.length !== 2) throw new Error("Preview expired or invalid. Please preview both packages again.");
  const [encoded, supplied] = parts;
  if (!encoded || !supplied) throw new Error("Preview expired or invalid. Please preview both packages again.");
  const expected = createHmac("sha256", signingSecret()).update(encoded).digest();
  let actual: Buffer;
  try { actual = Buffer.from(supplied, "base64url"); } catch { throw new Error("Preview token is invalid."); }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error("Preview token is invalid.");
  let payload: TokenPayload;
  try { payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as TokenPayload; }
  catch { throw new Error("Preview token is invalid."); }
  if (!payload.expiresAt || payload.expiresAt < Date.now()) throw new Error("Preview expired. Please preview both packages again.");
  return payload;
}
async function requireAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") throw new Error("Only the school administrator can use controlled examination replacement.");
  return session;
}
function resolveSubjectName(input: string) {
  const key = normalise(input);
  return SUBJECT_ALIASES[key] || key;
}
function stableRows(rows: SnapshotRow[]) {
  return [...rows].sort((a, b) => a.classId.localeCompare(b.classId) ||
    a.subjectId.localeCompare(b.subjectId) || a.section.localeCompare(b.section) ||
    a.number - b.number || a.id.localeCompare(b.id));
}
async function getClassesAndSubjects(client: typeof db | Prisma.TransactionClient) {
  const [classes, subjects] = await Promise.all([
    client.class.findMany({ select: { id: true, name: true } }),
    client.subject.findMany({ select: { id: true, name: true } }),
  ]);
  const ss2 = classes.find((c) => ["ss2", "sss2"].includes(normalise(c.name)));
  const ss3 = classes.find((c) => ["ss3", "sss3"].includes(normalise(c.name)));
  if (!ss2 || !ss3) throw new Error("The database must contain the exact SS2 and SS3 classes before replacement.");
  const subjectByKey = new Map(subjects.map((s) => [normalise(s.name), s]));
  return { ss2, ss3, subjectByKey };
}
async function getCurrentSnapshot(client: typeof db | Prisma.TransactionClient, examId: string) {
  const { ss2, ss3, subjectByKey } = await getClassesAndSubjects(client);
  const rows = await client.examQuestion.findMany({
    where: { examId, classId: { in: [ss2.id, ss3.id] } },
    select: {
      id: true, examId: true, classId: true, subjectId: true, section: true, number: true,
      questionText: true, optionA: true, optionB: true, optionC: true, optionD: true,
      correctAnswer: true, markingGuide: true, marks: true, createdAt: true,
    },
  }) as SnapshotRow[];
  const ss3IrsSubject = subjectByKey.get(IRS_SUBJECT_NORMALIZED);
  if (!ss3IrsSubject) throw new Error("Islamic Religious Studies is missing from the subject register; replacement is blocked.");
  const ss2Rows = rows.filter((r) => r.classId === ss2.id);
  const ss3Rows = rows.filter((r) => r.classId === ss3.id);
  const protectedIrsRows = ss3Rows.filter((r) => r.subjectId === ss3IrsSubject.id);
  const targetRows = [...ss2Rows, ...ss3Rows.filter((r) => r.subjectId !== ss3IrsSubject.id)];
  if (ss2Rows.length !== 630) throw new Error(`SS2 currently has ${ss2Rows.length} questions; exactly 630 are required before replacement.`);
  if (ss3Rows.length !== 630) throw new Error(`SS3 currently has ${ss3Rows.length} questions; exactly 630 are required before replacement.`);
  if (protectedIrsRows.length !== 35) throw new Error(`SS3 IRS currently has ${protectedIrsRows.length} questions; exactly 35 are required to verify preservation.`);
  const paperGroups = new Map<string, SnapshotRow[]>();
  for (const row of targetRows) {
    const key = `${row.classId}:${row.subjectId}`;
    paperGroups.set(key, [...(paperGroups.get(key) || []), row]);
  }
  if (paperGroups.size !== REPLACEMENT_PAPER_COUNT) throw new Error(`Expected 35 replaceable SS2/SS3 papers, found ${paperGroups.size}. Replacement is blocked.`);
  for (const [key, paperRows] of paperGroups) {
    const objectives = paperRows.filter((r) => r.section === "OBJECTIVE").sort((a, b) => a.number - b.number);
    const theory = paperRows.filter((r) => r.section === "THEORY").sort((a, b) => a.number - b.number);
    if (paperRows.length !== 35 || objectives.length !== 30 || theory.length !== 5 ||
        objectives.some((r, i) => r.number !== i + 1) || theory.some((r, i) => r.number !== i + 1)) {
      throw new Error(`Existing target paper ${key} does not contain exactly 30 numbered objectives and 5 numbered theory questions. Replacement is blocked.`);
    }
  }
  const irsObjectives = protectedIrsRows.filter((r) => r.section === "OBJECTIVE").sort((a, b) => a.number - b.number);
  const irsTheory = protectedIrsRows.filter((r) => r.section === "THEORY").sort((a, b) => a.number - b.number);
  if (irsObjectives.length !== 30 || irsTheory.length !== 5 ||
      irsObjectives.some((r, i) => r.number !== i + 1) || irsTheory.some((r, i) => r.number !== i + 1)) {
    throw new Error("SS3 IRS does not contain exactly 30 numbered objectives and 5 numbered theory questions. Replacement is blocked.");
  }
  const fingerprint = sha(stableRows(targetRows));
  const protectedIrsHash = sha(stableRows(protectedIrsRows));
  return { ss2, ss3, ss3IrsSubject, targetRows: stableRows(targetRows), protectedIrsRows: stableRows(protectedIrsRows), fingerprint, protectedIrsHash };
}
function compareIrsReference(reference: ExamPackage["papers"][number], live: SnapshotRow[]) {
  const expected = [
    ...reference.objective.map((q, i) => ({
      section: "OBJECTIVE", number: i + 1, questionText: q.question,
      optionA: q.options.A, optionB: q.options.B, optionC: q.options.C, optionD: q.options.D,
      correctAnswer: q.answer, markingGuide: null, marks: q.marks ?? 1,
    })),
    ...reference.theory.map((q, i) => ({
      section: "THEORY", number: i + 1, questionText: q.question,
      optionA: null, optionB: null, optionC: null, optionD: null,
      correctAnswer: null, markingGuide: q.markingGuide, marks: q.marks ?? 15,
    })),
  ];
  const actual = live.map((r) => ({
    section: r.section, number: r.number, questionText: r.questionText,
    optionA: r.optionA, optionB: r.optionB, optionC: r.optionC, optionD: r.optionD,
    correctAnswer: r.correctAnswer, markingGuide: r.markingGuide, marks: r.marks,
  })).sort((a, b) => a.section.localeCompare(b.section) || a.number - b.number);
  return sha(expected.sort((a, b) => a.section.localeCompare(b.section) || a.number - b.number)) === sha(actual);
}
async function prepare(examId: string, ss2Raw: unknown, ss3Raw: unknown) {
  const session = await requireAdmin();
  if (examId !== EXPECTED_EXAM_ID) throw new Error("Only the approved First Term 2026/2027 examination can be selected for this replacement.");
  const [ss2Parsed, ss3Parsed, exam, snapshot] = await Promise.all([
    packageSchema.safeParseAsync(ss2Raw),
    packageSchema.safeParseAsync(ss3Raw),
    db.exam.findUnique({ where: { id: examId }, include: { academicYear: { select: { name: true } } } }),
    getCurrentSnapshot(db, examId),
  ]);
  if (!ss2Parsed.success) throw new Error(`SS2 package is invalid: ${ss2Parsed.error.issues.slice(0, 4).map((i) => i.message).join("; ")}`);
  if (!ss3Parsed.success) throw new Error(`SS3 package is invalid: ${ss3Parsed.error.issues.slice(0, 4).map((i) => i.message).join("; ")}`);
  const ss2Package = ss2Parsed.data;
  const ss3Package = ss3Parsed.data;
  const bytes = JSON.stringify([ss2Package, ss3Package]);
  if (bytes.length > 10_000_000) throw new Error("The two examination packages exceed the 10 MB limit.");
  if (!exam || !exam.isPublished || !/first\s*term/i.test(exam.name) || exam.academicYear.name !== "2026/2027") {
    throw new Error("The selected record is not the published First Term 2026/2027 examination.");
  }
  if (ss2Package.papers.length !== EXPECTED_PAPERS || ss3Package.papers.length !== EXPECTED_PAPERS) {
    throw new Error("The corrected packages must each contain exactly 18 reference papers.");
  }
  const { ss2, ss3, subjectByKey } = await getClassesAndSubjects(db);
  const ss2Papers: Paper[] = [];
  const ss3Papers: Paper[] = [];
  const errors: string[] = [];
  const allQuestionTexts = new Set<string>();
  const seenSs2 = new Set<string>();
  const seenSs3 = new Set<string>();
  let irsReference: ExamPackage["papers"][number] | null = null;

  const prepareClass = (items: ExamPackage["papers"], targetClass: typeof ss2, destination: Paper[], seen: Set<string>, isSs3: boolean) => {
    for (const [index, item] of items.entries()) {
      const acceptedClassNames = isSs3 ? ["ss3", "sss3"] : ["ss2", "sss2"];
      if (!acceptedClassNames.includes(normalise(item.class)) && normalise(item.class) !== normalise(targetClass.name)) {
        errors.push(`${isSs3 ? "SS3" : "SS2"} paper ${index + 1} has the wrong class label: ${item.class}.`);
        continue;
      }
      const incomingSubjectKey = normalise(item.subject);
      if (isSs3 && ["horticulture", "cropproduction"].includes(incomingSubjectKey)) {
        errors.push(`SS3 subject ${item.subject} is explicitly excluded from the corrected replacement package.`);
        continue;
      }
      const subjectKey = resolveSubjectName(item.subject);
      const subject = subjectByKey.get(subjectKey);
      if (!subject) { errors.push(`Unknown subject in ${targetClass.name}: ${item.subject}. No fuzzy subject matching is permitted.`); continue; }
      if (seen.has(subject.id)) { errors.push(`Duplicate subject in ${targetClass.name}: ${subject.name}.`); continue; }
      seen.add(subject.id);
      if (item.objective.length !== OBJECTIVES_PER_PAPER || item.theory.length !== THEORY_PER_PAPER) {
        errors.push(`${targetClass.name} / ${subject.name} must contain exactly 30 objectives and 5 theory questions.`);
        continue;
      }
      if (isSs3 && subject.id === snapshot.ss3IrsSubject.id) {
        irsReference = item;
        continue;
      }
      for (const q of item.objective) {
        const textKey = normalise(q.question);
        if (allQuestionTexts.has(textKey)) errors.push(`Exact/normalised duplicate objective question detected in the packages: ${q.question.slice(0, 100)}`);
        allQuestionTexts.add(textKey);
      }
      destination.push({
        classId: targetClass.id, className: targetClass.name, subjectId: subject.id, subjectName: subject.name,
        objective: item.objective, theory: item.theory,
      });
    }
  };
  prepareClass(ss2Package.papers, ss2, ss2Papers, seenSs2, false);
  prepareClass(ss3Package.papers, ss3, ss3Papers, seenSs3, true);
  if (seenSs2.size !== 18 || ss2Papers.length !== 18) errors.push("SS2 package must resolve to 18 unique replaceable papers.");
  if (seenSs3.size !== 18 || !irsReference || ss3Papers.length !== 17) errors.push("SS3 package must contain 17 replacement papers plus one IRS reference copy, which will not be replaced.");
  if (irsReference && !compareIrsReference(irsReference, snapshot.protectedIrsRows)) errors.push("The SS3 IRS reference copy does not exactly match the live IRS paper. IRS will remain untouched; correct the reference package before proceeding.");
  const papers = [...ss2Papers, ...ss3Papers];
  if (papers.length !== REPLACEMENT_PAPER_COUNT) errors.push(`Expected 35 replacement papers; found ${papers.length}.`);
  const totalQuestions = papers.reduce((n, p) => n + p.objective.length + p.theory.length, 0);
  if (totalQuestions !== REPLACEMENT_QUESTION_COUNT) errors.push(`Expected 1,225 replacement questions; found ${totalQuestions}.`);
  if (errors.length) throw new Error(errors.slice(0, 15).join("\n"));
  const ss2Hash = sha(ss2Package);
  const ss3Hash = sha(ss3Package);
  const token = sign({
    examId, userId: session.user.id, ss2Hash, ss3Hash,
    snapshotHash: snapshot.fingerprint, protectedIrsHash: snapshot.protectedIrsHash,
    expiresAt: Date.now() + 15 * 60 * 1000,
  });
  return { session, exam, snapshot, papers, ss2Package, ss3Package, ss2Hash, ss3Hash, token, totalQuestions };
}

export async function previewControlledExamReplacement(examId: string, ss2Raw: unknown, ss3Raw: unknown) {
  const prepared = await prepare(examId, ss2Raw, ss3Raw);
  return {
    previewToken: prepared.token,
    examName: prepared.exam.name,
    academicYear: prepared.exam.academicYear.name,
    papersToReplace: prepared.papers.length,
    questionsToReplace: prepared.totalQuestions,
    ss2Papers: prepared.papers.filter((p) => p.classId === prepared.snapshot.ss2.id).length,
    ss3Papers: prepared.papers.filter((p) => p.classId === prepared.snapshot.ss3.id).length,
    backupQuestions: prepared.snapshot.targetRows.length,
    protectedIrsQuestions: prepared.snapshot.protectedIrsRows.length,
    protectedIrsUnchanged: true,
    warnings: [
      "The examination is already published. This action replaces only SS2 and SS3 non-IRS questions.",
      "SS1, SS3 IRS, all ExamResult records, student records and the publication status are excluded.",
      "A full backup of all 1,225 existing questions is recorded before deletion.",
      "Preview is valid for 15 minutes and becomes invalid if the live question snapshot changes.",
    ],
    papers: prepared.papers.map((p) => ({
      className: p.className, subjectName: p.subjectName,
      objectiveCount: p.objective.length, theoryCount: p.theory.length,
    })),
  };
}

export async function applyControlledExamReplacement(examId: string, ss2Raw: unknown, ss3Raw: unknown, previewToken: string, confirmation: string) {
  const session = await requireAdmin();
  if (confirmation !== "REPLACE SS2 AND SS3 QUESTIONS") throw new Error("Type the exact confirmation phrase to proceed.");
  const token = verifyToken(previewToken);
  if (token.userId !== session.user.id || token.examId !== examId) throw new Error("This preview belongs to a different administrator or examination.");
  const prepared = await prepare(examId, ss2Raw, ss3Raw);
  if (token.ss2Hash !== prepared.ss2Hash || token.ss3Hash !== prepared.ss3Hash ||
      token.snapshotHash !== prepared.snapshot.fingerprint || token.protectedIrsHash !== prepared.snapshot.protectedIrsHash) {
    throw new Error("The packages or live examination data changed after preview. Nothing was changed; preview again.");
  }

  const batchId = randomUUID();
  const insertedRows: { id: string; examId: string; classId: string; subjectId: string; section: string; number: number; questionText: string; optionA: string | null; optionB: string | null; optionC: string | null; optionD: string | null; correctAnswer: string | null; markingGuide: string | null; marks: number }[] = [];
  for (const paper of prepared.papers) {
    paper.objective.forEach((q, i) => insertedRows.push({
      id: randomUUID(), examId, classId: paper.classId, subjectId: paper.subjectId, section: "OBJECTIVE",
      number: i + 1, questionText: q.question, optionA: q.options.A, optionB: q.options.B,
      optionC: q.options.C, optionD: q.options.D, correctAnswer: q.answer, markingGuide: null, marks: q.marks ?? 1,
    }));
    paper.theory.forEach((q, i) => insertedRows.push({
      id: randomUUID(), examId, classId: paper.classId, subjectId: paper.subjectId, section: "THEORY",
      number: i + 1, questionText: q.question, optionA: null, optionB: null, optionC: null,
      optionD: null, correctAnswer: null, markingGuide: q.markingGuide, marks: q.marks ?? 15,
    }));
  }
  if (insertedRows.length !== REPLACEMENT_QUESTION_COUNT) throw new Error("Internal count mismatch; replacement aborted.");

  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Exam" WHERE "id" = ${examId} FOR UPDATE`;
    const liveExam = await tx.exam.findUnique({ where: { id: examId }, include: { academicYear: { select: { name: true } } } });
    if (!liveExam?.isPublished || liveExam.academicYear.name !== "2026/2027") throw new Error("The published examination changed or is no longer eligible.");
    const current = await getCurrentSnapshot(tx, examId);
    if (current.fingerprint !== token.snapshotHash || current.protectedIrsHash !== token.protectedIrsHash) {
      throw new Error("The live SS2/SS3 question snapshot changed after preview. Nothing was replaced.");
    }
    const backupData = current.targetRows.map((r) => ({
      batchId, originalQuestionId: r.id, examId: r.examId, classId: r.classId, subjectId: r.subjectId,
      section: r.section, number: r.number, questionText: r.questionText,
      optionA: r.optionA, optionB: r.optionB, optionC: r.optionC, optionD: r.optionD,
      correctAnswer: r.correctAnswer, marks: r.marks, createdAt: r.createdAt, markingGuide: r.markingGuide,
    }));
    if (backupData.length !== REPLACEMENT_QUESTION_COUNT) throw new Error("Backup count mismatch; replacement aborted.");
    await tx.examQuestionReplacementBatch.create({
      data: {
        id: batchId, examId, createdById: session.user.id, ss2ContentHash: prepared.ss2Hash,
        ss3ContentHash: prepared.ss3Hash, totalPapers: REPLACEMENT_PAPER_COUNT,
        totalQuestions: REPLACEMENT_QUESTION_COUNT, status: "APPLIED",
      },
    });
    await tx.examQuestionReplacementBackup.createMany({ data: backupData });
    const deleted = await tx.examQuestion.deleteMany({ where: { id: { in: current.targetRows.map((r) => r.id) } } });
    if (deleted.count !== REPLACEMENT_QUESTION_COUNT) throw new Error(`Expected to remove 1,225 old questions; removed ${deleted.count}. Transaction rolled back.`);
    await tx.examQuestion.createMany({ data: insertedRows });
    await tx.examQuestionReplacementInsertedRow.createMany({
      data: insertedRows.map((r) => ({ batchId, questionId: r.id })),
    });
    const insertedCount = await tx.examQuestion.count({ where: { id: { in: insertedRows.map((r) => r.id) } } });
    if (insertedCount !== REPLACEMENT_QUESTION_COUNT) throw new Error("Inserted question verification failed; transaction rolled back.");
    const after = await getCurrentSnapshot(tx, examId);
    if (after.targetRows.length !== REPLACEMENT_QUESTION_COUNT || after.protectedIrsHash !== token.protectedIrsHash) {
      throw new Error("Post-replacement verification failed; transaction rolled back.");
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120000 });

  revalidatePath("/dashboard/exams/questions");
  revalidatePath("/dashboard/exams");
  revalidatePath("/dashboard/exams/controlled-replacement");
  return { batchId, papersReplaced: REPLACEMENT_PAPER_COUNT, questionsReplaced: REPLACEMENT_QUESTION_COUNT, backupQuestions: REPLACEMENT_QUESTION_COUNT };
}

export async function rollbackControlledExamReplacement(batchId: string, confirmation: string) {
  await requireAdmin();
  if (confirmation !== "ROLL BACK THIS REPLACEMENT") throw new Error("Type the exact rollback confirmation phrase.");
  if (!/^[a-f0-9-]{36}$/i.test(batchId)) throw new Error("Invalid replacement batch ID.");
  await db.$transaction(async (tx) => {
    const batch = await tx.examQuestionReplacementBatch.findUnique({ where: { id: batchId } });
    if (!batch || batch.status !== "APPLIED") throw new Error("This replacement batch does not exist or has already been rolled back.");
    await tx.$queryRaw`SELECT "id" FROM "Exam" WHERE "id" = ${batch.examId} FOR UPDATE`;
    const [backup, inserted] = await Promise.all([
      tx.examQuestionReplacementBackup.findMany({ where: { batchId } }),
      tx.examQuestionReplacementInsertedRow.findMany({ where: { batchId } }),
    ]);
    if (backup.length !== REPLACEMENT_QUESTION_COUNT || inserted.length !== REPLACEMENT_QUESTION_COUNT) {
      throw new Error("The recorded backup or inserted-row ledger is incomplete. Rollback is refused.");
    }
    const insertedIds = inserted.map((r) => r.questionId);
    const liveInserted = await tx.examQuestion.findMany({ where: { id: { in: insertedIds } }, select: { id: true } });
    if (liveInserted.length !== REPLACEMENT_QUESTION_COUNT) throw new Error("Some replacement questions are missing or changed outside this batch. Rollback is refused.");
    const backupIds = backup.map((r) => r.originalQuestionId);
    const collisions = await tx.examQuestion.count({ where: { id: { in: backupIds } } });
    if (collisions) throw new Error("Original question IDs already exist. Rollback is refused to avoid overwriting data.");
    await tx.examQuestion.deleteMany({ where: { id: { in: insertedIds } } });
    await tx.examQuestion.createMany({
      data: backup.map((r) => ({
        id: r.originalQuestionId, examId: r.examId, classId: r.classId, subjectId: r.subjectId,
        section: r.section, number: r.number, questionText: r.questionText,
        optionA: r.optionA, optionB: r.optionB, optionC: r.optionC, optionD: r.optionD,
        correctAnswer: r.correctAnswer, markingGuide: r.markingGuide, marks: r.marks, createdAt: r.createdAt,
      })),
    });
    const restored = await tx.examQuestion.count({ where: { id: { in: backupIds } } });
    if (restored !== REPLACEMENT_QUESTION_COUNT) throw new Error("Rollback verification failed; transaction rolled back.");
    await tx.examQuestionReplacementBatch.update({ where: { id: batchId }, data: { status: "ROLLED_BACK", rolledBackAt: new Date() } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120000 });
  revalidatePath("/dashboard/exams/questions");
  revalidatePath("/dashboard/exams/controlled-replacement");
  return { rolledBack: true, restoredQuestions: REPLACEMENT_QUESTION_COUNT };
}

export async function getControlledReplacementHistory() {
  await requireAdmin();
  const rows = await db.examQuestionReplacementBatch.findMany({
    where: { examId: EXPECTED_EXAM_ID }, orderBy: { createdAt: "desc" }, take: 10,
  });
  return rows.map((r) => ({
    id: r.id, status: r.status, totalPapers: r.totalPapers, totalQuestions: r.totalQuestions,
    createdAt: r.createdAt.toISOString(), rolledBackAt: r.rolledBackAt?.toISOString() ?? null,
  }));
}

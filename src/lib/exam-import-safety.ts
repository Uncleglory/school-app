import { createHash } from "node:crypto";

export type ExistingQuestionFingerprintRow = {
  id: string;
  section: string;
  number: number;
  questionText: string;
  optionA: string | null;
  optionB: string | null;
  optionC: string | null;
  optionD: string | null;
  correctAnswer: string | null;
  markingGuide: string | null;
  marks: number;
  createdAt: Date | string;
};

export function expectedCounts(className: string) {
  const normalized = className.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normalized.includes("primary")) return { objective: 20, theory: 5 };
  if (normalized.startsWith("jss") || normalized.includes("juniorsecondary")) return { objective: 25, theory: 5 };
  if (normalized.startsWith("ss") || normalized.includes("seniorsecondary")) return { objective: 30, theory: 5 };
  return null;
}

export function fingerprintQuestionRows(rows: readonly ExistingQuestionFingerprintRow[]) {
  const canonical = [...rows].sort((a, b) =>
    a.section.localeCompare(b.section) || a.number - b.number || a.id.localeCompare(b.id),
  );
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export function assertReplacementSnapshot(expected: string, actual: string, label: string) {
  if (expected !== actual) {
    throw new Error(`${label} changed after preview. Nothing was replaced; preview again.`);
  }
}

export function assertNoDuplicatePackage(alreadyImported: boolean) {
  if (alreadyImported) throw new Error("This exact package has already been imported into this examination.");
}

export function assertExamUnpublished(isPublished: boolean, message: string) {
  if (isPublished) throw new Error(message);
}

export function replacementQuestionScope(examId: string, classId: string, subjectId: string) {
  return { examId, classId, subjectId };
}

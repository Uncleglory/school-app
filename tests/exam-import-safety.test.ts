import assert from "node:assert/strict";
import test from "node:test";
import {
  assertExamUnpublished,
  assertNoDuplicatePackage,
  assertReplacementSnapshot,
  expectedCounts,
  fingerprintQuestionRows,
  replacementQuestionScope,
} from "../src/lib/exam-import-safety";

const row = (id: string, questionText = "Question") => ({
  id, section: "OBJECTIVE", number: 1, questionText,
  optionA: "A", optionB: "B", optionC: "C", optionD: "D",
  correctAnswer: "A", markingGuide: null, marks: 1, createdAt: "2026-11-01T00:00:00.000Z",
});

test("school-level paper counts are exact", () => {
  assert.deepEqual(expectedCounts("Primary 6"), { objective: 20, theory: 5 });
  assert.deepEqual(expectedCounts("JSS 2"), { objective: 25, theory: 5 });
  assert.deepEqual(expectedCounts("SS 3"), { objective: 30, theory: 5 });
  assert.equal(expectedCounts("Creche"), null);
});

test("question fingerprints are order-independent and content-sensitive", () => {
  assert.equal(fingerprintQuestionRows([row("b"), row("a")]), fingerprintQuestionRows([row("a"), row("b")]));
  assert.notEqual(fingerprintQuestionRows([row("a")]), fingerprintQuestionRows([row("a", "Edited question")]));
});

test("replacement rejects any snapshot mismatch", () => {
  assert.doesNotThrow(() => assertReplacementSnapshot("same", "same", "Primary 1 / English"));
  assert.throws(() => assertReplacementSnapshot("old", "new", "Primary 1 / English"), /changed after preview/);
});

test("published examinations cannot be modified", () => {
  assert.doesNotThrow(() => assertExamUnpublished(false, "published"));
  assert.throws(() => assertExamUnpublished(true, "published"), /published/);
});

test("duplicate package hashes are rejected", () => {
  assert.doesNotThrow(() => assertNoDuplicatePackage(false));
  assert.throws(() => assertNoDuplicatePackage(true), /already been imported/);
});

test("replacement scope is limited to one exam, class and subject", () => {
  assert.deepEqual(replacementQuestionScope("exam-1", "class-2", "subject-3"), {
    examId: "exam-1", classId: "class-2", subjectId: "subject-3",
  });
});

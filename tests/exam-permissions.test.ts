import test from "node:test";
import assert from "node:assert/strict";
import {
  canBulkImportExamPapers,
  canManageExamQuestions,
  canViewExamQuestionCounts,
} from "../src/lib/exam-permissions";

test("the administrator and the school manager may manage exam questions", () => {
  assert.equal(canManageExamQuestions("ADMIN"), true);
  assert.equal(canManageExamQuestions("MANAGER"), true);
});

test("only the administrator may bulk import exam papers", () => {
  assert.equal(canBulkImportExamPapers("ADMIN"), true);
  assert.equal(canBulkImportExamPapers("MANAGER"), false);
  assert.equal(canBulkImportExamPapers("TEACHER"), false);
  assert.equal(canBulkImportExamPapers("STUDENT"), false);
});

test("teachers may view counts only for an assigned class", () => {
  assert.equal(canViewExamQuestionCounts("TEACHER", true), true);
  assert.equal(canViewExamQuestionCounts("TEACHER", false), false);
  assert.equal(canViewExamQuestionCounts("ADMIN", false), true);
  assert.equal(canViewExamQuestionCounts("MANAGER", false), true);
  assert.equal(canViewExamQuestionCounts("STUDENT", true), false);
});

test("question management refuses every role except admin and manager", () => {
  for (const role of ["TEACHER", "REGISTRAR", "ACCOUNTANT", "LIBRARIAN", "STAFF", "STUDENT", "PARENT"]) {
    assert.equal(canManageExamQuestions(role), false, role);
  }
});

test("missing and unknown roles are refused", () => {
  for (const role of [undefined, null, "", "admin"]) {
    assert.equal(canManageExamQuestions(role), false);
    assert.equal(canBulkImportExamPapers(role), false);
    assert.equal(canViewExamQuestionCounts(role, true), false);
  }
});

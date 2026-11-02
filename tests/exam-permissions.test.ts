import test from "node:test";
import assert from "node:assert/strict";
import { canManageExamQuestions } from "../src/lib/exam-permissions";

test("only the administrator may manage, print or download exam questions", () => {
  assert.equal(canManageExamQuestions("ADMIN"), true);
});

test("every other role is refused", () => {
  for (const role of ["MANAGER", "TEACHER", "REGISTRAR", "ACCOUNTANT", "LIBRARIAN", "STAFF", "STUDENT", "PARENT"]) {
    assert.equal(canManageExamQuestions(role), false, role);
  }
});

test("a missing or unknown role is refused", () => {
  assert.equal(canManageExamQuestions(undefined), false);
  assert.equal(canManageExamQuestions(null), false);
  assert.equal(canManageExamQuestions(""), false);
  assert.equal(canManageExamQuestions("admin"), false);
});

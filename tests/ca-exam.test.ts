import test from "node:test";
import assert from "node:assert/strict";
import { CA_MAX, EXAM_MAX, checkExamSplit, checkParts, otherMax, totalOf } from "../src/lib/ca-exam";

test("CA is 30 and exam is 70", () => {
  assert.equal(CA_MAX, 30);
  assert.equal(EXAM_MAX, 70);
  assert.equal(CA_MAX + EXAM_MAX, 100);
});

test("objective and theory maximums must add up to 70", () => {
  assert.equal(checkExamSplit(30, 40), null);
  assert.equal(checkExamSplit(70, 0), null);
  assert.match(checkExamSplit(30, 30) ?? "", /add up to 70/);
  assert.match(checkExamSplit(-5, 75) ?? "", /0 or more/);
});

test("typing one maximum fills in the other", () => {
  assert.equal(otherMax(25), 45);
  assert.equal(otherMax(70), 0);
  assert.equal(otherMax(80), 0);
  assert.equal(otherMax(Number.NaN), 70);
});

test("total adds CA, objective and theory", () => {
  assert.equal(totalOf({ ca: 24, objective: 18, theory: 31.5 }), 73.5);
  assert.equal(totalOf({ ca: 30, objective: 30, theory: 40 }), 100);
});

test("a part that is not entered yet counts as 0", () => {
  assert.equal(totalOf({ ca: 20, objective: null, theory: null }), 20);
  assert.equal(totalOf({ ca: null, objective: null, theory: null }), 0);
});

test("parts are checked against their maximums", () => {
  assert.equal(checkParts({ ca: 30, objective: 30, theory: 40 }, 30, 40), null);
  assert.match(checkParts({ ca: 31, objective: null, theory: null }, 30, 40) ?? "", /CA must be/);
  assert.match(checkParts({ ca: null, objective: 31, theory: null }, 30, 40) ?? "", /Objective must be/);
  assert.match(checkParts({ ca: null, objective: null, theory: 41 }, 30, 40) ?? "", /Theory must be/);
  assert.match(checkParts({ ca: -1, objective: null, theory: null }, 30, 40) ?? "", /CA must be/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseAnswers, scoreObjective, toOutOf100, checkRow, type KeyItem } from "../src/lib/quick-mark";

const key: KeyItem[] = ["A", "B", "C", "D", "A"].map((answer) => ({ answer, marks: 1 }));

test("parseAnswers ignores spaces, commas and case", () => {
  const p = parseAnswers("a b,c d\nA", 5);
  assert.deepEqual(p.letters, ["A", "B", "C", "D", "A"]);
  assert.equal(p.tooMany, false);
});

test("parseAnswers treats dashes and other characters as not answered", () => {
  const p = parseAnswers("A-CXA", 5);
  assert.deepEqual(p.letters, ["A", "", "C", "", "A"]);
});

test("parseAnswers pads short answers and flags too many letters", () => {
  assert.deepEqual(parseAnswers("AB", 4).letters, ["A", "B", "", ""]);
  assert.equal(parseAnswers("ABCDAB", 5).tooMany, true);
});

test("scoreObjective counts correct, wrong and blank", () => {
  const r = scoreObjective(["A", "C", "C", "", "A"], key);
  assert.deepEqual(r, { score: 3, correct: 3, wrong: 1, blank: 1 });
});

test("scoreObjective uses each question's marks", () => {
  const weighted: KeyItem[] = [{ answer: "A", marks: 2 }, { answer: "B", marks: 2 }];
  assert.equal(scoreObjective(["A", "B"], weighted).score, 4);
});

test("toOutOf100 scales and rounds to two decimals", () => {
  assert.equal(toOutOf100(35, 70), 50);
  assert.equal(toOutOf100(1, 3), 33.33);
  assert.equal(toOutOf100(70, 70), 100);
});

test("toOutOf100 rejects a zero total", () => {
  assert.throws(() => toOutOf100(5, 0));
});

test("checkRow combines objective and theory", () => {
  const r = checkRow({ answers: "ABCDA", theory: 5, key, theoryMax: 5, possible: 10 });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.earned, 10);
    assert.equal(r.outOf100, 100);
  }
});

test("checkRow treats an empty theory box as zero", () => {
  const r = checkRow({ answers: "ABCDA", theory: null, key, theoryMax: 5, possible: 10 });
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.outOf100, 50);
});

test("checkRow rejects too many letters and theory above the maximum", () => {
  assert.equal(checkRow({ answers: "ABCDAB", theory: 0, key, theoryMax: 5, possible: 10 }).ok, false);
  assert.equal(checkRow({ answers: "ABCDA", theory: 6, key, theoryMax: 5, possible: 10 }).ok, false);
  assert.equal(checkRow({ answers: "ABCDA", theory: -1, key, theoryMax: 5, possible: 10 }).ok, false);
});

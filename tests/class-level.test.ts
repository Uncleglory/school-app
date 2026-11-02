import test from "node:test";
import assert from "node:assert/strict";
import { isLowerSchoolClassName } from "../src/lib/class-level";

test("Creche, KG, Nursery and Primary classes are lower school", () => {
  for (const name of ["Creche", "KG 1", "KG 2", "Nursery 1", "Nursery 2", "Nursery 3", "Primary 1", "Primary 6", "NOSH 1", "Pry 4"]) {
    assert.equal(isLowerSchoolClassName(name), true, name);
  }
});

test("JSS and SSS classes are not lower school", () => {
  for (const name of ["JSS 1", "JSS 2", "JSS 3", "SSS 1", "SSS 2", "SSS 3", "SS1", "Senior Secondary 2"]) {
    assert.equal(isLowerSchoolClassName(name), false, name);
  }
});

test("names are matched ignoring case, spaces and punctuation", () => {
  assert.equal(isLowerSchoolClassName("  primary-3 "), true);
  assert.equal(isLowerSchoolClassName("kg1"), true);
  assert.equal(isLowerSchoolClassName("jss1"), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseCliDate } from "../src/lib/cli-date";

test("CLI date parser accepts valid calendar dates", () => {
  assert.equal(parseCliDate("2026-11-15")?.toISOString(), "2026-11-15T00:00:00.000Z");
  assert.equal(parseCliDate("2024-02-29")?.toISOString(), "2024-02-29T00:00:00.000Z");
});

test("CLI date parser rejects malformed and impossible dates", () => {
  for (const value of ["", "15-11-2026", "2026/11/15", "2026-02-30", "2026-13-01", "abcd-ef-gh"]) {
    assert.equal(parseCliDate(value), null, String(value));
  }
  assert.equal(parseCliDate(null), null);
});

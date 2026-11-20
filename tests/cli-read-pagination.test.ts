import test from "node:test";
import assert from "node:assert/strict";
import { parsePagination } from "../src/lib/cli-pagination";

test("CLI pagination accepts defaults and valid positive values", () => {
  assert.deepEqual(parsePagination(new URLSearchParams()), {
    page: 1, pageSize: 20, skip: 0, take: 20,
  });
  assert.deepEqual(parsePagination(new URLSearchParams("page=3&pageSize=10")), {
    page: 3, pageSize: 10, skip: 20, take: 10,
  });
});

test("CLI pagination rejects non-numeric, zero, negative and oversized values", () => {
  for (const query of [
    "page=abc", "page=-1", "page=0", "pageSize=0",
    "pageSize=51", "page=1.5", "pageSize=1e2",
  ]) {
    assert.equal(parsePagination(new URLSearchParams(query)), null, query);
  }
});

test("CLI pagination rejects unsafe offsets", () => {
  assert.equal(
    parsePagination(new URLSearchParams("page=9007199254740991&pageSize=50")),
    null,
  );
});

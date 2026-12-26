import { test } from "node:test";
import assert from "node:assert/strict";
import { allocatePayment } from "../src/lib/term-fees";

const item = (invoiceId: string, termStart: string, balance: number) => ({ invoiceId, termStart, issuedAt: termStart, balance });
const owed = [item("second", "2027-01-11", 24000), item("first", "2026-09-14", 10000)];

test("clears the first term before the second", () => {
  const r = allocatePayment(owed, 15000);
  assert.deepEqual(r.parts.map((p) => [p.item.invoiceId, p.pay]), [["first", 10000], ["second", 5000]]);
  assert.equal(r.extra, 0);
});

test("small payment stays on the first term", () => {
  assert.deepEqual(allocatePayment(owed, 4000).parts.map((p) => p.item.invoiceId), ["first"]);
});

test("reports money above the total", () => {
  assert.equal(allocatePayment(owed, 40000).extra, 6000);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateSmsSegments, getNigeriaMonthStart, getSmsBudgetConfig } from "../src/lib/sms-budget";

test("uses GSM-7 single and multipart segment limits", () => {
  assert.equal(estimateSmsSegments("a".repeat(160)), 1);
  assert.equal(estimateSmsSegments("a".repeat(161)), 2);
  assert.equal(estimateSmsSegments("a".repeat(306)), 2);
  assert.equal(estimateSmsSegments("a".repeat(307)), 3);
});

test("counts GSM-7 extension characters as two septets", () => {
  assert.equal(estimateSmsSegments("^".repeat(80)), 1);
  assert.equal(estimateSmsSegments("^".repeat(81)), 2);
});

test("uses UCS-2 limits for non-GSM characters", () => {
  assert.equal(estimateSmsSegments("😀".repeat(35)), 1);
  assert.equal(estimateSmsSegments("😀".repeat(36)), 2);
  assert.equal(estimateSmsSegments("中".repeat(71)), 2);
});

test("defaults to the approved conservative monthly budget and segment rate", () => {
  assert.deepEqual(getSmsBudgetConfig({}), {
    monthlyBudgetKobo: 500_000,
    costPerSegmentKobo: 600,
  });
});

test("accepts explicit positive budget and tariff overrides", () => {
  assert.deepEqual(getSmsBudgetConfig({
    SMS_MONTHLY_BUDGET_KOBO: "750000",
    SMS_BUDGET_COST_PER_SEGMENT_KOBO: "550",
  }), {
    monthlyBudgetKobo: 750_000,
    costPerSegmentKobo: 550,
  });
});
test("uses the Africa/Lagos month boundary for monthly reporting", () => {
  // 23:30 UTC on 30 November is already 00:30 on 1 December in Nigeria.
  assert.equal(
    getNigeriaMonthStart(new Date("2026-11-30T23:30:00.000Z")).toISOString(),
    "2026-11-30T23:00:00.000Z",
  );
});

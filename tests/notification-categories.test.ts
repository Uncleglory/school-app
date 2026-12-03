import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CATEGORY_ORDER,
  categoryOf,
  displayNotificationTitle,
} from "../src/lib/notification-categories";

test("separates student attendance from teacher attendance", () => {
  assert.equal(categoryOf("ABSENCE_ALERT", "Student absent: Ada"), "STUDENT_ATTENDANCE");
  assert.equal(categoryOf("STAFF_ABSENCE_ALERT", "Staff absent: Tunde"), "TEACHER_ATTENDANCE");
});

test("routes general notifications by their stable category marker", () => {
  assert.equal(categoryOf("GENERAL", "[EXAM_PAYMENT] Payment received"), "EXAM_PAYMENTS");
  assert.equal(categoryOf("GENERAL", "[EXAM_RESULT] Results published"), "EXAM_RESULTS");
  assert.equal(categoryOf("GENERAL", "[ADMISSION] New student admitted"), "ADMISSIONS");
  assert.equal(categoryOf("GENERAL", "[STAFF] Staff sign-in"), "STAFF");
  assert.equal(categoryOf("GENERAL", "[ANNOUNCEMENT] School notice"), "ANNOUNCEMENTS");
  assert.equal(categoryOf("GENERAL", "[EMERGENCY] Safety alert"), "EMERGENCY");
});

test("routes library and unmarked general messages to Other", () => {
  assert.equal(categoryOf("LIBRARY_DUE", "Book due"), "OTHER");
  assert.equal(categoryOf("GENERAL", "Unclassified system message"), "OTHER");
});

test("removes internal category markers from displayed titles", () => {
  assert.equal(displayNotificationTitle("[EXAM_PAYMENT] Payment received"), "Payment received");
  assert.equal(displayNotificationTitle("[ADMISSION] New student admitted"), "New student admitted");
  assert.equal(displayNotificationTitle("Ordinary notification"), "Ordinary notification");
});

test("keeps the ten notification categories in a stable order", () => {
  assert.equal(CATEGORY_ORDER.length, 10);
  assert.equal(CATEGORY_ORDER[0], "STUDENT_ATTENDANCE");
  assert.equal(CATEGORY_ORDER[1], "TEACHER_ATTENDANCE");
  assert.equal(CATEGORY_ORDER[CATEGORY_ORDER.length - 1], "OTHER");
});

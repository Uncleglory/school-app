import test from "node:test";
import assert from "node:assert/strict";
import { resolveVoicePage } from "../src/lib/voice-pages";
import {
  VOICE_ASSISTANT_ROLES,
  VOICE_ATTENDANCE_ROLES,
  VOICE_FEE_ROLES,
  canUseVoiceAssistant,
} from "../src/lib/voice-roles";

test("every page the agent can name resolves to a dashboard link for the admin", () => {
  const expected: Record<string, string> = {
    dashboard: "/dashboard",
    fees: "/dashboard/fees",
    materials: "/dashboard/materials",
    users: "/dashboard/users",
    attendance: "/dashboard/attendance",
    exams: "/dashboard/exams",
  };
  for (const [page, href] of Object.entries(expected)) {
    const result = resolveVoicePage(page, "ADMIN");
    assert.equal(result.ok, true, page);
    if (result.ok) assert.equal(result.href, href);
  }
});

test("page names are matched without caring about case or spaces", () => {
  const result = resolveVoicePage("  Fees ", "ACCOUNTANT");
  assert.equal(result.ok, true);
});

test("a role without access is told no instead of being sent there", () => {
  const manager = resolveVoicePage("fees", "MANAGER");
  assert.equal(manager.ok, false);
  const accountant = resolveVoicePage("users", "ACCOUNTANT");
  assert.equal(accountant.ok, false);
  const accountantAttendance = resolveVoicePage("attendance", "ACCOUNTANT");
  assert.equal(accountantAttendance.ok, false);
});

test("unknown, empty and non-text page names are refused", () => {
  assert.equal(resolveVoicePage("settings", "ADMIN").ok, false);
  assert.equal(resolveVoicePage("../../etc", "ADMIN").ok, false);
  assert.equal(resolveVoicePage("", "ADMIN").ok, false);
  assert.equal(resolveVoicePage(undefined, "ADMIN").ok, false);
  assert.equal(resolveVoicePage(42, "ADMIN").ok, false);
  // names that exist on every object must not slip through
  assert.equal(resolveVoicePage("constructor", "ADMIN").ok, false);
  assert.equal(resolveVoicePage("__proto__", "ADMIN").ok, false);
  assert.equal(resolveVoicePage("toString", "ADMIN").ok, false);
});

test("the assistant is open to the admin, manager and accountant only", () => {
  assert.deepEqual([...VOICE_ASSISTANT_ROLES].sort(), [
    "ACCOUNTANT",
    "ADMIN",
    "MANAGER",
  ]);
  assert.equal(canUseVoiceAssistant("ADMIN"), true);
  assert.equal(canUseVoiceAssistant("MANAGER"), true);
  assert.equal(canUseVoiceAssistant("ACCOUNTANT"), true);
  for (const role of ["TEACHER", "STUDENT", "PARENT", "STAFF", "REGISTRAR", "LIBRARIAN"]) {
    assert.equal(canUseVoiceAssistant(role), false, role);
  }
  assert.equal(canUseVoiceAssistant(undefined), false);
  assert.equal(canUseVoiceAssistant(null), false);
});

test("fee commands stay limited to the admin and accountant", () => {
  assert.deepEqual([...VOICE_FEE_ROLES].sort(), ["ACCOUNTANT", "ADMIN"]);
  assert.deepEqual([...VOICE_ATTENDANCE_ROLES].sort(), ["ADMIN", "MANAGER"]);
});

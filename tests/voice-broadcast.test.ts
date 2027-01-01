import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBroadcastReadbackTerms,
  hasCompleteBroadcastReadback,
} from "../src/lib/voice-broadcast-readback";

const prepared = {
  category: "ANNOUNCEMENTS" as const,
  title: "Inter-house sports practice",
  message: "Practice begins tomorrow at 8 am on the school field.",
  recipientRoles: ["TEACHER", "PARENT", "STUDENT"],
  recipientCount: 37,
};

test("broadcast approval requires category, exact title, full message, audience and recipient count", () => {
  const terms = buildBroadcastReadbackTerms(prepared);
  const transcript = "This announcement is titled Inter-house sports practice. Practice begins tomorrow at 8 am on the school field. It will go to teachers, parents and students, 37 active recipients.";
  assert.equal(hasCompleteBroadcastReadback(terms, transcript), true);
});

test("broadcast approval is blocked when the message body was not read back", () => {
  const terms = buildBroadcastReadbackTerms(prepared);
  const transcript = "Announcement: Inter-house sports practice. It will go to teachers, parents and students, 37 active recipients.";
  assert.equal(hasCompleteBroadcastReadback(terms, transcript), false);
});

test("broadcast approval is blocked when recipient groups or count are omitted", () => {
  const terms = buildBroadcastReadbackTerms(prepared);
  const transcript = "Announcement: Inter-house sports practice. Practice begins tomorrow at 8 am on the school field.";
  assert.equal(hasCompleteBroadcastReadback(terms, transcript), false);
});

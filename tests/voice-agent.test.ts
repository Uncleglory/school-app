import test from "node:test";
import assert from "node:assert/strict";
import {
  signVoiceSession,
  verifyVoiceSession,
  nameTokens,
  naira,
} from "../src/lib/voice-agent-token";

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-1234";

test("a signed voice session verifies and returns the user and role", () => {
  const token = signVoiceSession({ id: "user_1", role: "ACCOUNTANT" });
  assert.deepEqual(verifyVoiceSession(token), {
    userId: "user_1",
    role: "ACCOUNTANT",
  });
});

test("a tampered token is rejected", () => {
  const token = signVoiceSession({ id: "user_1", role: "TEACHER" });
  const [payload, signature] = token.split(".");
  const forged = Buffer.from(
    JSON.stringify({ uid: "user_1", role: "ADMIN", exp: 9999999999 })
  ).toString("base64url");
  assert.equal(verifyVoiceSession(`${forged}.${signature}`), null);
  assert.equal(verifyVoiceSession(`${payload}.`), null);
  assert.equal(verifyVoiceSession("not-a-token"), null);
  assert.equal(verifyVoiceSession(""), null);
});

test("an expired token is rejected", () => {
  const token = signVoiceSession({ id: "user_1", role: "ADMIN" }, -10);
  assert.equal(verifyVoiceSession(token), null);
});

test("a token signed with a different secret is rejected", () => {
  const token = signVoiceSession({ id: "user_1", role: "ADMIN" });
  const original = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "another-secret-another-secret-another-1";
  assert.equal(verifyVoiceSession(token), null);
  process.env.AUTH_SECRET = original;
});

test("nameTokens lowercases, strips symbols and keeps at most four words", () => {
  assert.deepEqual(nameTokens("Ada  O'Brien-Smith, JSS 2!"), [
    "ada",
    "o'brien-smith",
    "jss",
    "2",
  ]);
  assert.equal(nameTokens("a b c d e f").length, 4);
});

test("naira formats whole amounts", () => {
  assert.equal(naira(45000), "₦45,000");
  assert.equal(naira(1234.6), "₦1,235");
});

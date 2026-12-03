import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildTermiiSmsPayload,
  getTermiiConfig,
  normalizeTermiiPhone,
  sendTermiiSms,
} from "../src/lib/termii-sms";

test("normalizes Nigerian mobile numbers to Termii international format", () => {
  assert.equal(normalizeTermiiPhone("0806 302 1584"), "2348063021584");
  assert.equal(normalizeTermiiPhone("+2348063021584"), "2348063021584");
  assert.equal(normalizeTermiiPhone("2348063021584"), "2348063021584");
  assert.equal(normalizeTermiiPhone("12345"), null);
});

test("requires valid account configuration and rejects 12-character sender IDs", () => {
  const missing = getTermiiConfig({});
  assert.equal(missing.config, null);
  const tooLong = getTermiiConfig({
    TERMII_API_KEY: "test-key",
    TERMII_BASE_URL: "https://api.ng.termii.com",
    TERMII_SENDER_ID: "GLORYSCHOOLS",
  });
  assert.equal(tooLong.config, null);
  assert.match(tooLong.error || "", /3–11/);
});

test("builds a transactional DND payload without exposing credentials in results", () => {
  const config = {
    apiKey: "test-key",
    baseUrl: "https://api.ng.termii.com",
    senderId: "GLORYSCHOOL",
    transactionalChannel: "dnd" as const,
  };
  assert.deepEqual(buildTermiiSmsPayload("2348063021584", "Test alert", config), {
    api_key: "test-key",
    to: "2348063021584",
    from: "GLORYSCHOOL",
    sms: "Test alert",
    type: "plain",
    channel: "dnd",
  });
});

test("returns a provider message ID on accepted send using a mocked HTTP response", async () => {
  const config = {
    config: {
      apiKey: "test-key",
      baseUrl: "https://api.ng.termii.com",
      senderId: "GLORYSCHOOL",
      transactionalChannel: "dnd" as const,
    },
  };
  let calledUrl = "";
  const fakeFetch: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    assert.equal(init?.method, "POST");
    return new Response(JSON.stringify({ code: "ok", message_id: "test-message-1" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const result = await sendTermiiSms({ to: "08063021584", message: "Test only" }, config, fakeFetch);
  assert.equal(result.ok, true);
  assert.equal(result.id, "test-message-1");
  assert.equal(calledUrl, "https://api.ng.termii.com/api/sms/send");
});

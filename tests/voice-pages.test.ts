import test from "node:test";
import assert from "node:assert/strict";
import { resolveVoicePage } from "../src/lib/voice-pages";

const menu = [
  { href: "/dashboard", roles: ["ADMIN", "ACCOUNTANT", "MANAGER"] },
  { href: "/dashboard/fees", roles: ["ADMIN", "ACCOUNTANT"] },
  { href: "/dashboard/users", roles: ["ADMIN"] },
];

test("opens a page the role has in its menu", () => {
  assert.equal(resolveVoicePage("fees", "ACCOUNTANT", menu), "/dashboard/fees");
  assert.equal(resolveVoicePage("dashboard", "MANAGER", menu), "/dashboard");
});

test("refuses a page the role does not have", () => {
  assert.equal(resolveVoicePage("fees", "MANAGER", menu), null);
  assert.equal(resolveVoicePage("users", "ACCOUNTANT", menu), null);
});

test("refuses unknown pages and odd input", () => {
  assert.equal(resolveVoicePage("settings", "ADMIN", menu), null);
  assert.equal(resolveVoicePage("toString", "ADMIN", menu), null);
  assert.equal(resolveVoicePage("__proto__", "ADMIN", menu), null);
  assert.equal(resolveVoicePage(undefined, "ADMIN", menu), null);
  assert.equal(resolveVoicePage(42, "ADMIN", menu), null);
});

test("a page allowed in the app but not in the voice list is refused", () => {
  assert.equal(
    resolveVoicePage("students", "ADMIN", [
      { href: "/dashboard/students", roles: ["ADMIN"] },
    ]),
    null
  );
});

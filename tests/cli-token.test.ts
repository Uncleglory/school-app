import test, { after } from "node:test";
import assert from "node:assert/strict";
import { encode } from "next-auth/jwt";
import {
  CLI_TOKEN_AUDIENCE,
  CLI_TOKEN_ISSUER,
  CLI_TOKEN_SALT,
  createCliReadToken,
  verifyCliReadToken,
} from "../src/lib/cli-token";

const originalSecret = process.env.AUTH_SECRET;
process.env.AUTH_SECRET = "test-only-secret-for-glory-cli-token-validation-2026";

after(() => {
  if (originalSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = originalSecret;
});

test("accepts a valid short-lived read-only CLI token", async () => {
  const token = await createCliReadToken("synthetic-staff-id");
  const payload = await verifyCliReadToken(token);
  assert.equal(payload?.sub, "synthetic-staff-id");
  assert.equal(payload?.cli, true);
  assert.equal(payload?.scope, "school:read");
  assert.equal(payload?.iss, CLI_TOKEN_ISSUER);
  assert.equal(payload?.aud, CLI_TOKEN_AUDIENCE);
});

test("rejects a tampered token", async () => {
  const token = await createCliReadToken("synthetic-staff-id");
  const tampered = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
  assert.equal(await verifyCliReadToken(tampered), null);
});

test("rejects a token with write scope", async () => {
  const token = await encode({
    secret: process.env.AUTH_SECRET!,
    salt: CLI_TOKEN_SALT,
    maxAge: 600,
    token: {
      sub: "synthetic-staff-id",
      cli: true,
      scope: "school:write",
      iss: CLI_TOKEN_ISSUER,
      aud: CLI_TOKEN_AUDIENCE,
    },
  });
  assert.equal(await verifyCliReadToken(token), null);
});

test("rejects an expired token", async () => {
  const token = await encode({
    secret: process.env.AUTH_SECRET!,
    salt: CLI_TOKEN_SALT,
    maxAge: -10,
    token: {
      sub: "synthetic-staff-id",
      cli: true,
      scope: "school:read",
      iss: CLI_TOKEN_ISSUER,
      aud: CLI_TOKEN_AUDIENCE,
    },
  });
  assert.equal(await verifyCliReadToken(token), null);
});

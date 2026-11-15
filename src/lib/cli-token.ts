import { decode, encode } from "next-auth/jwt";

export const CLI_TOKEN_SALT = "glory-schools-cli-v1";
export const CLI_TOKEN_ISSUER = "glory-schools";
export const CLI_TOKEN_AUDIENCE = "glory-schools-cli";
export const CLI_TOKEN_TTL_SECONDS = 10 * 60;

function getAuthSecret() {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Auth.js secret is not configured.");
  return secret;
}

export async function createCliReadToken(userId: string) {
  return encode({
    secret: getAuthSecret(),
    salt: CLI_TOKEN_SALT,
    maxAge: CLI_TOKEN_TTL_SECONDS,
    token: {
      sub: userId,
      cli: true,
      scope: "school:read",
      iss: CLI_TOKEN_ISSUER,
      aud: CLI_TOKEN_AUDIENCE,
    },
  });
}

export async function verifyCliReadToken(token: string) {
  let payload;
  try {
    payload = await decode({
      token,
      secret: getAuthSecret(),
      salt: CLI_TOKEN_SALT,
    });
  } catch {
    return null;
  }
  if (!payload ||
      payload.cli !== true ||
      payload.scope !== "school:read" ||
      payload.iss !== CLI_TOKEN_ISSUER ||
      payload.aud !== CLI_TOKEN_AUDIENCE ||
      typeof payload.sub !== "string" ||
      !payload.sub) {
    return null;
  }
  return payload;
}

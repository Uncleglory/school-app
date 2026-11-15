import { auth } from "@/auth";
import { db } from "@/lib/db";
import { createCliReadToken, CLI_TOKEN_TTL_SECONDS } from "@/lib/cli-token";
import { cliError, cliJson } from "@/lib/cli-read-auth";
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const TOKEN_ROLES = new Set(["ADMIN", "MANAGER", "REGISTRAR", "ACCOUNTANT", "LIBRARIAN"]);

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return cliError("FORBIDDEN", "Token generation must be requested from the signed-in school dashboard.", 403);
  }

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return cliError("UNAUTHENTICATED", "Sign in to the school dashboard first.", 401);

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true, mustChangePassword: true },
  });
  if (!user || !user.isActive) return cliError("UNAUTHENTICATED", "This staff account is unavailable.", 401);
  if (user.mustChangePassword) {
    return cliError("PASSWORD_CHANGE_REQUIRED", "Change your temporary password before generating a CLI token.", 403);
  }
  if (!TOKEN_ROLES.has(user.role)) {
    return cliError("FORBIDDEN", "Your role is not eligible for the school-wide CLI.", 403);
  }

  try {
    const token = await createCliReadToken(user.id);
    return cliJson({
      token,
      tokenType: "Bearer",
      expiresInSeconds: CLI_TOKEN_TTL_SECONDS,
      scope: "school:read",
      warning: "This token grants temporary read-only access. Do not share it.",
    });
  } catch {
    return cliError("TOKEN_UNAVAILABLE", "Secure CLI token generation is temporarily unavailable.", 500);
  }
}

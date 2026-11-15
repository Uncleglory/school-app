import { auth } from "@/auth";
import { db } from "@/lib/db";
import { verifyCliReadToken } from "@/lib/cli-token";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
export { parsePagination } from "@/lib/cli-pagination";

const DEFAULT_READ_ROLES = ["ADMIN", "MANAGER"] as const;

function denied(code: string, message: string, status: number) {
  return {
    ok: false as const,
    response: NextResponse.json(
      { error: { code, message } },
      { status, headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } },
    ),
  };
}

export async function requireCliReadAccess(allowedRoles: readonly string[] = DEFAULT_READ_ROLES) {
  const authorization = (await headers()).get("authorization");

  if (authorization !== null) {
    const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) return denied("UNAUTHENTICATED", "A valid CLI bearer token is required.", 401);

    let payload;
    try {
      payload = await verifyCliReadToken(match[1]);
    } catch {
      payload = null;
    }
    if (!payload) return denied("UNAUTHENTICATED", "The CLI token is invalid or expired.", 401);

    const user = await db.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true, mustChangePassword: true },
    });
    if (!user || !user.isActive) {
      return denied("UNAUTHENTICATED", "This staff account is unavailable.", 401);
    }
    if (user.mustChangePassword) {
      return denied("PASSWORD_CHANGE_REQUIRED", "Change your temporary password before using this feature.", 403);
    }
    if (!allowedRoles.includes(user.role)) {
      return denied("FORBIDDEN", "You are not permitted to use this endpoint.", 403);
    }
    return { ok: true as const, session: { user: { id: user.id, role: user.role } } };
  }

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return denied("UNAUTHENTICATED", "Sign in to continue.", 401);
  }

  // Do not rely on a potentially stale session role for dashboard reads.
  // Re-check the current account state and role on every request, matching
  // the standalone bearer-token path above.
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true, mustChangePassword: true },
  });
  if (!user || !user.isActive) {
    return denied("UNAUTHENTICATED", "This staff account is unavailable.", 401);
  }
  if (user.mustChangePassword) {
    return denied("PASSWORD_CHANGE_REQUIRED", "Change your temporary password before using this feature.", 403);
  }
  if (!allowedRoles.includes(user.role)) {
    return denied("FORBIDDEN", "You are not permitted to use this endpoint.", 403);
  }

  return { ok: true as const, session };
}

export function cliJson(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
}

export function cliError(code: string, message: string, status: number) {
  return cliJson({ error: { code, message } }, status);
}

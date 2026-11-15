import { auth } from "@/auth";
import { NextResponse } from "next/server";

const DEFAULT_READ_ROLES = ["ADMIN", "MANAGER"] as const;

export async function requireCliReadAccess(allowedRoles: readonly string[] = DEFAULT_READ_ROLES) {
  const session = await auth();

  if (!session?.user) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: { code: "UNAUTHENTICATED", message: "Sign in to continue." } },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  if (session.user.mustChangePassword) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: { code: "PASSWORD_CHANGE_REQUIRED", message: "Change your temporary password before using this feature." } },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  const role = (session.user as { role?: string }).role;
  if (!role || !allowedRoles.includes(role)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: { code: "FORBIDDEN", message: "You are not permitted to use this endpoint." } },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
    };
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

export function parsePagination(searchParams: URLSearchParams) {
  const pageRaw = searchParams.get("page") ?? "1";
  const pageSizeRaw = searchParams.get("pageSize") ?? "20";
  if (!/^\d+$/.test(pageRaw) || !/^\d+$/.test(pageSizeRaw)) return null;

  const page = Number(pageRaw);
  const pageSize = Number(pageSizeRaw);
  if (!Number.isSafeInteger(page) || page < 1 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    return null;
  }

  const skip = (page - 1) * pageSize;
  if (!Number.isSafeInteger(skip)) return null;
  return { page, pageSize, skip, take: pageSize };
}

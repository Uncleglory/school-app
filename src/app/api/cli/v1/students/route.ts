import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { cliError, cliJson, parsePagination, requireCliReadAccess } from "@/lib/cli-read-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = await requireCliReadAccess(["ADMIN", "MANAGER", "REGISTRAR"]);
  if (!access.ok) return access.response;

  const params = request.nextUrl.searchParams;
  const pagination = parsePagination(params);
  if (!pagination) {
    return cliError("INVALID_QUERY", "page must be positive and pageSize must be between 1 and 50.", 400);
  }

  const q = params.get("q")?.trim() ?? "";
  const classId = params.get("classId")?.trim();
  const status = params.get("status")?.trim().toUpperCase();
  const allowedStatuses = new Set(["ACTIVE", "GRADUATED", "TRANSFERRED", "SUSPENDED", "WITHDRAWN"]);
  if (q.length > 100 || (classId && classId.length > 100) ||
      (status && !allowedStatuses.has(status))) {
    return cliError("INVALID_QUERY", "One or more filters are invalid.", 400);
  }

  const where = {
    ...(classId ? { classId } : {}),
    ...(status ? { status: status as "ACTIVE" | "GRADUATED" | "TRANSFERRED" | "SUSPENDED" | "WITHDRAWN" } : {}),
    ...(q ? {
      OR: [
        { admissionNo: { contains: q, mode: "insensitive" as const } },
        { firstName: { contains: q, mode: "insensitive" as const } },
        { lastName: { contains: q, mode: "insensitive" as const } },
        { otherName: { contains: q, mode: "insensitive" as const } },
      ],
    } : {}),
  };

  try {
    const [total, students] = await Promise.all([
      db.student.count({ where }),
      db.student.findMany({
        where,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          admissionNo: true,
          firstName: true,
          lastName: true,
          otherName: true,
          gender: true,
          status: true,
          admittedAt: true,
          class: { select: { id: true, name: true, level: true } },
        },
      }),
    ]);

    return cliJson({
      data: students,
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
    });
  } catch {
    return cliError("INTERNAL_ERROR", "Unable to retrieve student records.", 500);
  }
}

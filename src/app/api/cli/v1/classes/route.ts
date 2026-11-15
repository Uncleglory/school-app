import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { cliError, cliJson, parsePagination, requireCliReadAccess } from "@/lib/cli-read-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = await requireCliReadAccess(["ADMIN", "MANAGER", "REGISTRAR"]);
  if (!access.ok) return access.response;

  const params = request.nextUrl.searchParams;
  const pagination = parsePagination(params);
  if (!pagination) return cliError("INVALID_QUERY", "page must be positive and pageSize must be between 1 and 50.", 400);
  const q = params.get("q")?.trim() ?? "";
  if (q.length > 100) return cliError("INVALID_QUERY", "q must not exceed 100 characters.", 400);

  const where = q ? { OR: [
    { name: { contains: q, mode: "insensitive" as const } },
    { level: { contains: q, mode: "insensitive" as const } },
  ] } : {};

  try {
    const [total, classes] = await Promise.all([
      db.class.count({ where }),
      db.class.findMany({
        where,
        orderBy: [{ level: "asc" }, { name: "asc" }],
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          name: true,
          level: true,
          capacity: true,
          _count: { select: { students: true, subjects: true } },
          subjects: {
            orderBy: { subject: { name: "asc" } },
            select: { subject: { select: { id: true, name: true, code: true } } },
          },
        },
      }),
    ]);

    return cliJson({
      data: classes.map(({ _count, subjects, ...item }) => ({
        ...item,
        studentCount: _count.students,
        subjectCount: _count.subjects,
        subjects: subjects.map((entry) => entry.subject),
      })),
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
    });
  } catch {
    return cliError("INTERNAL_ERROR", "Unable to retrieve class records.", 500);
  }
}

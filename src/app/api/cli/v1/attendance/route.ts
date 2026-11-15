import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { cliError, cliJson, parsePagination, requireCliReadAccess } from "@/lib/cli-read-auth";

export const dynamic = "force-dynamic";

const DATE_PATTERN = /^\\d{4}-\\d{2}-\\d{2}$/;

function parseDate(value: string | null): Date | null {
  if (!value || !DATE_PATTERN.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export async function GET(request: NextRequest) {
  const access = await requireCliReadAccess(["ADMIN", "MANAGER", "REGISTRAR"]);
  if (!access.ok) return access.response;

  const params = request.nextUrl.searchParams;
  const pagination = parsePagination(params);
  if (!pagination) return cliError("INVALID_QUERY", "page must be positive and pageSize must be between 1 and 50.", 400);

  const fromRaw = params.get("from");
  const toRaw = params.get("to");
  const from = parseDate(fromRaw);
  const to = parseDate(toRaw);
  if ((fromRaw && !from) || (toRaw && !to) || Boolean(fromRaw) !== Boolean(toRaw) || (from && to && to < from)) {
    return cliError("INVALID_QUERY", "Provide both from and to as valid YYYY-MM-DD dates, with to on or after from, or omit both.", 400);
  }
  if (from && to && (to.getTime() - from.getTime()) / 86400000 > 30) {
    return cliError("INVALID_QUERY", "Date range cannot exceed 31 calendar days.", 400);
  }

  const classId = params.get("classId")?.trim();
  if (classId && classId.length > 100) return cliError("INVALID_QUERY", "classId is invalid.", 400);

  const where = {
    ...(classId ? { student: { classId } } : {}),
    ...(from || to ? { date: {
      ...(from ? { gte: from } : {}),
      ...(to ? { lt: new Date(to.getTime() + 86400000) } : {}),
    } } : {}),
  };

  try {
    const [total, rows, grouped] = await Promise.all([
      db.studentAttendance.count({ where }),
      db.studentAttendance.findMany({
        where,
        orderBy: [{ date: "desc" }, { student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          date: true,
          status: true,
          student: {
            select: {
              id: true,
              admissionNo: true,
              firstName: true,
              lastName: true,
              class: { select: { id: true, name: true } },
            },
          },
        },
      }),
      db.studentAttendance.groupBy({ by: ["status"], where, _count: { _all: true } }),
    ]);

    return cliJson({
      data: rows,
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      summary: Object.fromEntries(grouped.map((item) => [item.status, item._count._all])),
    });
  } catch {
    return cliError("INTERNAL_ERROR", "Unable to retrieve attendance records.", 500);
  }
}

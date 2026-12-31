import { NextResponse } from "next/server";
import { z } from "zod";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, lagosToday } from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

const ATTENDANCE_ROLES: Role[] = ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"];
const querySchema = z.object({
  date: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).optional(),
  className: z.string().trim().min(1).max(60).optional(),
  search: z.string().trim().min(1).max(80).optional(),
  status: z.enum(["ALL", "PRESENT", "ABSENT", "LATE", "EXCUSED", "HALF_DAY", "UNMARKED"]).default("ALL"),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

type AttendanceLabel = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "HALF_DAY" | "UNMARKED";

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, ATTENDANCE_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid date, class, attendance status or page." }, { status: 400 });
  }

  const today = lagosToday();
  const date = parsed.data.date ?? today.iso;
  const dateValue = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== date) {
    return NextResponse.json({ error: "The attendance date is invalid." }, { status: 400 });
  }

  let allowedClassIds: string[] | null = null;
  if (gate.caller.role === "TEACHER") {
    const staff = await db.staff.findUnique({
      where: { userId: gate.caller.userId },
      select: {
        formClasses: { select: { id: true } },
        teaching: { select: { classId: true } },
      },
    });
    allowedClassIds = Array.from(new Set([
      ...(staff?.formClasses.map((item) => item.id) ?? []),
      ...(staff?.teaching.map((item) => item.classId) ?? []),
    ]));
  }

  const students = await db.student.findMany({
    where: {
      status: "ACTIVE",
      ...(allowedClassIds !== null ? { classId: { in: allowedClassIds } } : {}),
      ...(parsed.data.className ? { class: { name: { contains: parsed.data.className, mode: "insensitive" } } } : {}),
      ...(parsed.data.search ? {
        OR: [
          { firstName: { contains: parsed.data.search, mode: "insensitive" } },
          { lastName: { contains: parsed.data.search, mode: "insensitive" } },
          { otherName: { contains: parsed.data.search, mode: "insensitive" } },
          { admissionNo: { contains: parsed.data.search, mode: "insensitive" } },
        ],
      } : {}),
    },
    select: {
      admissionNo: true,
      firstName: true,
      lastName: true,
      otherName: true,
      class: { select: { name: true } },
      attendance: {
        where: { date: dateValue },
        select: { status: true },
        take: 1,
      },
    },
    orderBy: [{ class: { name: "asc" } }, { lastName: "asc" }, { firstName: "asc" }],
  });

  const rows = students.map((student) => ({
    name: [student.firstName, student.otherName, student.lastName].filter(Boolean).join(" "),
    admissionNo: student.admissionNo,
    className: student.class?.name ?? "No class",
    status: (student.attendance[0]?.status ?? "UNMARKED") as AttendanceLabel,
  }));

  const counts = rows.reduce(
    (total, row) => {
      total.total += 1;
      total[row.status === "UNMARKED" ? "unmarked" : row.status.toLowerCase() as "present" | "absent" | "late" | "excused" | "half_day"] += 1;
      return total;
    },
    { total: 0, present: 0, absent: 0, late: 0, excused: 0, half_day: 0, unmarked: 0 }
  );

  const filtered = parsed.data.status === "ALL"
    ? rows
    : rows.filter((row) => row.status === parsed.data.status);
  const start = (parsed.data.page - 1) * parsed.data.pageSize;
  const selected = filtered.slice(start, start + parsed.data.pageSize);

  return NextResponse.json({
    date,
    classFilter: parsed.data.className ?? "All permitted classes",
    statusFilter: parsed.data.status,
    counts,
    resultCount: filtered.length,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    totalPages: Math.max(1, Math.ceil(filtered.length / parsed.data.pageSize)),
    hasMore: start + selected.length < filtered.length,
    records: selected,
    readOnly: true,
    message:
      "Attendance includes active students only. UNMARKED means no attendance row exists for this date; it does not mean absent. Teachers are limited to their assigned/form-teacher classes. This endpoint only reads attendance and cannot mark or edit the register.",
  });
}

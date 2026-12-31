import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

const STAFF_ROLES: Role[] = ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER", "ACCOUNTANT", "LIBRARIAN", "STAFF"];
const querySchema = z.object({
  className: z.string().trim().min(1).max(60).optional(),
  search: z.string().trim().min(1).max(80).optional(),
  status: z.enum(["ALL", "ACTIVE", "GRADUATED", "TRANSFERRED", "SUSPENDED", "WITHDRAWN"]).default("ACTIVE"),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, STAFF_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid class, student search, status or page." }, { status: 400 });
  }

  const { className, search, status, page, pageSize } = parsed.data;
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

  const where: Prisma.StudentWhereInput = {
    ...(status === "ALL" ? {} : { status }),
    ...(allowedClassIds !== null ? { classId: { in: allowedClassIds } } : {}),
    ...(className ? { class: { name: { contains: className, mode: "insensitive" } } } : {}),
    ...(search ? {
      OR: [
        { firstName: { contains: search, mode: "insensitive" } },
        { lastName: { contains: search, mode: "insensitive" } },
        { otherName: { contains: search, mode: "insensitive" } },
        { admissionNo: { contains: search, mode: "insensitive" } },
      ],
    } : {}),
  };

  const [total, records, grouped] = await Promise.all([
    db.student.count({ where }),
    db.student.findMany({
      where,
      select: {
        admissionNo: true,
        firstName: true,
        lastName: true,
        otherName: true,
        status: true,
        admittedAt: true,
        class: { select: { id: true, name: true } },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.student.groupBy({
      by: ["classId"],
      where,
      _count: { _all: true },
    }),
  ]);

  const classIds = grouped.map((item) => item.classId).filter((id): id is string => Boolean(id));
  const classes = classIds.length
    ? await db.class.findMany({ where: { id: { in: classIds } }, select: { id: true, name: true } })
    : [];
  const classNames = new Map(classes.map((item) => [item.id, item.name]));
  const byClass = grouped
    .map((item) => ({
      className: item.classId ? classNames.get(item.classId) ?? "Class not found" : "No class",
      students: item._count._all,
    }))
    .sort((a, b) => a.className.localeCompare(b.className));

  return NextResponse.json({
    statusFilter: status,
    totalStudents: total,
    byClass,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    hasMore: page * pageSize < total,
    students: records.map((student) => ({
      name: [student.firstName, student.otherName, student.lastName].filter(Boolean).join(" "),
      admissionNo: student.admissionNo,
      className: student.class?.name ?? "No class",
      status: student.status,
      admittedAt: student.admittedAt.toISOString(),
    })),
    readOnly: true,
    message:
      "Student counts and lists respect the same class access rules as the School Hub student register. Teachers see only students in classes where they are form teachers or assigned subject teachers. Parent contacts, addresses, dates of birth and fee details are not returned.",
  });
}

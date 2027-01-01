import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_ATTENDANCE_ROLES } from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  search: z.string().trim().min(1).max(80).optional(),
  department: z.string().trim().min(1).max(60).optional(),
  activeOnly: z.coerce.boolean().default(true),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_ATTENDANCE_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid staff search, department or page." }, { status: 400 });
  }

  const where = {
    ...(parsed.data.activeOnly ? { user: { isActive: true } } : {}),
    ...(parsed.data.department ? { department: { contains: parsed.data.department, mode: "insensitive" as const } } : {}),
    ...(parsed.data.search ? {
      OR: [
        { staffNo: { contains: parsed.data.search, mode: "insensitive" as const } },
        { position: { contains: parsed.data.search, mode: "insensitive" as const } },
        { department: { contains: parsed.data.search, mode: "insensitive" as const } },
        { user: { firstName: { contains: parsed.data.search, mode: "insensitive" as const } } },
        { user: { lastName: { contains: parsed.data.search, mode: "insensitive" as const } } },
      ],
    } : {}),
  };

  const [total, rows, departments] = await Promise.all([
    db.staff.count({ where }),
    db.staff.findMany({
      where,
      select: {
        staffNo: true,
        department: true,
        position: true,
        isTeaching: true,
        user: { select: { firstName: true, lastName: true, role: true, isActive: true } },
        formClasses: { select: { name: true } },
        teaching: { select: { class: { select: { name: true } }, subject: { select: { name: true } } } },
      },
      orderBy: { staffNo: "asc" },
      skip: (parsed.data.page - 1) * parsed.data.pageSize,
      take: parsed.data.pageSize,
    }),
    db.staff.findMany({
      where: parsed.data.activeOnly ? { user: { isActive: true } } : {},
      select: { department: true },
    }),
  ]);

  const departmentCounts = new Map<string, number>();
  for (const row of departments) {
    const name = row.department?.trim() || "Unassigned";
    departmentCounts.set(name, (departmentCounts.get(name) ?? 0) + 1);
  }

  return NextResponse.json({
    totalStaff: total,
    byDepartment: Array.from(departmentCounts, ([department, staff]) => ({ department, staff }))
      .sort((a, b) => a.department.localeCompare(b.department)),
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    totalPages: Math.max(1, Math.ceil(total / parsed.data.pageSize)),
    hasMore: parsed.data.page * parsed.data.pageSize < total,
    staff: rows.map((row) => ({
      name: [row.user.firstName, row.user.lastName].join(" "),
      staffNo: row.staffNo,
      role: row.user.role,
      department: row.department ?? "Unassigned",
      position: row.position ?? "Not specified",
      teaching: row.isTeaching,
      active: row.user.isActive,
      formClasses: row.formClasses.map((item) => item.name),
      subjectAssignments: row.teaching.map((item) => ({ className: item.class.name, subject: item.subject.name })),
    })),
    readOnly: true,
    message:
      "This is a read-only staff register. Salary, personal email, phone numbers, password data and authentication secrets are not returned.",
  });
}

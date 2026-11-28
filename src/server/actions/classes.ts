"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { getTeacherAssignments } from "@/server/teacher-access";

export async function getClassesFull() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const teacherAssignments = session.user.role === "TEACHER"
    ? await getTeacherAssignments(session.user.id)
    : null;
  if (teacherAssignments && teacherAssignments.classIds.length === 0) return [];

  const classes = await db.class.findMany({
    where: teacherAssignments ? { id: { in: teacherAssignments.classIds } } : undefined,
    orderBy: { name: "asc" },
    include: {
      formTeacher: {
        include: { user: { select: { firstName: true, lastName: true } } },
      },
      _count: { select: { students: true } },
    },
  });

  if (classes.length === 0) return [];

  const genderGroups = await db.student.groupBy({
    by: ["classId", "gender"],
    where: { classId: { in: classes.map((item) => item.id) } },
    _count: { _all: true },
  });

  const genderByClass = new Map<string, { male: number; female: number; other: number }>();
  for (const item of classes) genderByClass.set(item.id, { male: 0, female: 0, other: 0 });
  for (const group of genderGroups) {
    if (!group.classId) continue;
    const counts = genderByClass.get(group.classId);
    if (!counts) continue;
    if (group.gender === "MALE") counts.male = group._count._all;
    else if (group.gender === "FEMALE") counts.female = group._count._all;
    else counts.other = group._count._all;
  }

  return classes.map((item) => ({
    ...item,
    genderCounts: genderByClass.get(item.id) ?? { male: 0, female: 0, other: 0 },
  }));
}

export async function createClass(data: {
  name: string;
  level: string;
  capacity?: number;
  formTeacherId?: string;
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins can create classes");
  }

  const existing = await db.class.findUnique({ where: { name: data.name } });
  if (existing) throw new Error("A class with this name already exists");

  await db.class.create({
    data: {
      name: data.name.trim(),
      level: data.level.trim(),
      capacity: data.capacity ?? 100,
      formTeacherId: data.formTeacherId || null,
    },
  });

  revalidatePath("/dashboard/classes");
  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/attendance");
  return { success: true };
}

export async function updateClass(
  id: string,
  data: {
    name?: string;
    level?: string;
    capacity?: number;
    formTeacherId?: string | null;
  }
) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins can update classes");
  }

  if (data.name) {
    const existing = await db.class.findFirst({
      where: { name: data.name, NOT: { id } },
    });
    if (existing) throw new Error("A class with this name already exists");
  }

  await db.class.update({
    where: { id },
    data: {
      ...(data.name && { name: data.name.trim() }),
      ...(data.level && { level: data.level.trim() }),
      ...(data.capacity !== undefined && { capacity: data.capacity }),
      ...(data.formTeacherId !== undefined && { formTeacherId: data.formTeacherId }),
    },
  });

  revalidatePath("/dashboard/classes");
  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/attendance");
  return { success: true };
}

export async function deleteClass(id: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins can delete classes");
  }

  const studentCount = await db.student.count({ where: { classId: id } });
  if (studentCount > 0) {
    throw new Error(
      `Cannot delete class – it still has ${studentCount} student(s). Re-assign them first.`
    );
  }

  await db.class.delete({ where: { id } });

  revalidatePath("/dashboard/classes");
  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/attendance");
  return { success: true };
}

export async function getStaffForFormTeacher() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return db.staff.findMany({
    where: { isTeaching: true },
    include: {
      user: { select: { firstName: true, lastName: true } },
    },
    orderBy: { staffNo: "asc" },
  });
}

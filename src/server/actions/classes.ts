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

  const list = await db.class.findMany({
    where: teacherAssignments ? { id: { in: teacherAssignments.classIds } } : undefined,
    orderBy: { name: "asc" },
    include: {
      formTeacher: {
        include: { user: { select: { firstName: true, lastName: true } } },
      },
      _count: { select: { students: true } },
    },
  });
  // School order: Creche, KG, Nursery, Primary, JSS, SSS (then by number)
  return list.sort(
    (a, b) => classRank(a.name) - classRank(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true })
  );
}

const CLASS_ORDER = ["creche", "kg", "nursery", "primary", "jss", "sss", "ss"];
function classRank(name: string) {
  const n = name.toLowerCase();
  const i = CLASS_ORDER.findIndex((p) => n.startsWith(p));
  return i === -1 ? 99 : i;
}

// The students of one class, for the drop-down on the Classes page.
// Teachers can only open classes they are assigned to; students and parents cannot use this.
export async function getClassStudents(classId: string) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  const role = session.user.role;
  if (!["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(role)) throw new Error("Unauthorized");

  if (role === "TEACHER") {
    const assignments = await getTeacherAssignments(session.user.id);
    if (!assignments.classIds.includes(classId)) throw new Error("Unauthorized");
  }

  const students = await db.student.findMany({
    where: { classId, status: "ACTIVE" },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      admissionNo: true,
      firstName: true,
      lastName: true,
      otherName: true,
      gender: true,
      parentPhone: true,
    },
  });
  return students;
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

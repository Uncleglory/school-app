"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { Gender, StudentStatus, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getTeacherAssignments } from "@/server/teacher-access";
import { del } from "@vercel/blob";
import { uppercaseName, uppercaseOptionalName } from "@/lib/name-format";

// Roles that may read student records (students and parents may not)
const STAFF_ROLES: Role[] = ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER", "ACCOUNTANT", "LIBRARIAN", "STAFF"];

async function requireStaff() {
  const session = await auth();
  if (!session?.user || !STAFF_ROLES.includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return session;
}

// A teacher may only see students in class(es) they are the form teacher
// of, or where they teach a subject. An unassigned teacher sees none.
async function getTeacherAllowedClassIds(userId: string): Promise<string[]> {
  const staff = await db.staff.findUnique({
    where: { userId },
    include: {
      formClasses: { select: { id: true } },
      teaching: { select: { classId: true } },
    },
  });

  if (!staff) return [];

  const ids = new Set<string>();
  staff.formClasses.forEach((c) => ids.add(c.id));
  staff.teaching.forEach((t) => ids.add(t.classId));
  return Array.from(ids);
}

// Only safe user fields: never include the password hash
const SAFE_USER = {
  select: {
    id: true,
    email: true,
    firstName: true,
    lastName: true,
    phone: true,
    role: true,
    isActive: true,
    avatarUrl: true,
  },
} as const;

export async function getStudents(filters?: { classId?: string; status?: StudentStatus; search?: string }) {
  const session = await requireStaff();

  let effectiveClassIds: string[] | null = null; // null = no restriction

  if (session.user.role === "TEACHER") {
    const allowed = await getTeacherAllowedClassIds(session.user.id);
    if (filters?.classId) {
      if (!allowed.includes(filters.classId)) {
        throw new Error("You can only view students in your own class");
      }
      effectiveClassIds = [filters.classId];
    } else {
      effectiveClassIds = allowed; // [] if the teacher isn't assigned to any class
    }
  } else if (filters?.classId) {
    effectiveClassIds = [filters.classId];
  }

  return db.student.findMany({
    where: {
      ...(effectiveClassIds ? { classId: { in: effectiveClassIds } } : {}),
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.search
        ? {
            OR: [
              { firstName: { contains: filters.search, mode: "insensitive" } },
              { lastName: { contains: filters.search, mode: "insensitive" } },
              { admissionNo: { contains: filters.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      class: true,
      guardians: { include: { parent: { include: { user: SAFE_USER } } } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
}

export async function getStudentById(id: string) {
  const session = await requireStaff();

  if (session.user.role === "TEACHER") {
    const student = await db.student.findUnique({ where: { id }, select: { classId: true } });
    const allowed = await getTeacherAllowedClassIds(session.user.id);
    if (!student?.classId || !allowed.includes(student.classId)) {
      throw new Error("You can only view students in your own class");
    }
  }

  // The School Manager must never see fee information
  const canSeeFees = session.user.role !== "MANAGER" && session.user.role !== "REGISTRAR";

  return db.student.findUnique({
    where: { id },
    include: {
      class: true,
      user: SAFE_USER,
      guardians: { include: { parent: { include: { user: SAFE_USER } } } },
      attendance: { orderBy: { date: "desc" }, take: 30 },
      ...(canSeeFees ? { invoices: { orderBy: { issuedAt: "desc" as const }, take: 10 } } : {}),
    },
  });
}

// Bills a student for the fees their class already pays.
// A fee is only used if it is set to auto-generate AND invoices for it have
// already been generated for this student's class (so unreleased fees, such as
// next term's, are never billed by surprise). Students who already have an
// invoice for a fee are skipped, so running this twice is safe.
async function autoInvoiceStudent(studentId: string): Promise<number> {
  try {
    const student = await db.student.findUnique({
      where: { id: studentId },
      select: { id: true, classId: true, status: true },
    });
    if (!student || !student.classId || student.status !== "ACTIVE") return 0;

    const structures = await db.feeStructure.findMany({
      where: {
        autoGenerate: true,
        OR: [
          { classId: student.classId },
          { classId: null, invoices: { some: { student: { classId: student.classId } } } },
        ],
        invoices: { some: {} },
      },
    });
    if (structures.length === 0) return 0;

    const already = await db.invoice.findMany({
      where: {
        studentId: student.id,
        feeStructureId: { in: structures.map((s) => s.id) },
      },
      select: { feeStructureId: true },
    });
    const have = new Set(already.map((i) => i.feeStructureId));

    const year = new Date().getFullYear();
    const prefix = `INV-${year}-`;
    const last = await db.invoice.findFirst({
      where: { number: { startsWith: prefix } },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    let sequence = last ? parseInt(last.number.slice(prefix.length), 10) || 0 : 0;

    let created = 0;
    for (const s of structures) {
      if (have.has(s.id)) continue;
      sequence += 1;
      await db.invoice.create({
        data: {
          number: `${prefix}${String(sequence).padStart(5, "0")}`,
          studentId: student.id,
          feeStructureId: s.id,
          termId: s.termId,
          description: s.name,
          amount: s.amount,
          amountPaid: 0,
          status: "UNPAID",
          dueDate: s.dueDate,
        },
      });
      created++;
    }

    if (created > 0) {
      revalidatePath("/dashboard/fees");
      revalidatePath("/dashboard");
    }
    return created;
  } catch (err) {
    // Billing must never stop a student from being saved.
    console.error("Auto-invoice failed for student", studentId, err);
    return 0;
  }
}

/**
 * Next admission number, continuing from the highest existing one
 * (e.g. GS-2026-296 -> GS-2026-297). Keeps the same prefix and zero-padding.
 */
async function nextAdmissionNo(): Promise<string> {
  const rows = await db.student.findMany({ select: { admissionNo: true } });
  let best: { prefix: string; num: number; width: number } | null = null;
  for (const r of rows) {
    const m = r.admissionNo.match(/^(.*?)(\d+)$/);
    if (!m) continue;
    const num = parseInt(m[2], 10);
    if (!best || num > best.num) best = { prefix: m[1], num, width: m[2].length };
  }
  if (!best) return `GS-${new Date().getFullYear()}-001`;
  return `${best.prefix}${String(best.num + 1).padStart(best.width, "0")}`;
}

export async function createStudent(data: {
  admissionNo?: string;
  firstName: string;
  lastName: string;
  otherName?: string;
  gender: Gender;
  dateOfBirth: string;
  address?: string;
  classId?: string;
  parentName?: string;
  parentPhone?: string;
  parentEmail?: string;
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  if (session.user.role === "TEACHER") {
    const assignments = await getTeacherAssignments(session.user.id);
    if (!data.classId || !assignments.classIds.includes(data.classId)) {
      throw new Error("You can only add students to your assigned classes");
    }
  }

  let admissionNo = data.admissionNo?.trim() || "";
  if (admissionNo) {
    const existing = await db.student.findUnique({ where: { admissionNo } });
    if (existing) throw new Error("Admission number already exists");
  } else {
    admissionNo = await nextAdmissionNo();
  }

  const student = await db.student.create({
    data: {
      admissionNo,
      firstName: uppercaseName(data.firstName),
      lastName: uppercaseName(data.lastName),
      otherName: uppercaseOptionalName(data.otherName),
      gender: data.gender,
      dateOfBirth: new Date(data.dateOfBirth),
      address: data.address || null,
      classId: data.classId || null,
      parentName: uppercaseOptionalName(data.parentName),
      parentPhone: data.parentPhone?.trim() || null,
      parentEmail: data.parentEmail?.trim().toLowerCase() || null,
      status: "ACTIVE",
    },
  });

  if (student.classId) await autoInvoiceStudent(student.id);

  // Admission alerts are best-effort: a notification outage must never
  // make a successfully saved student appear to have failed admission.
  try {
    const admissionRecipients = await db.user.findMany({
      where: { role: { in: ["ADMIN", "MANAGER", "REGISTRAR"] }, isActive: true },
      select: { id: true },
    });
    if (admissionRecipients.length) {
      const fullName = [student.lastName, student.firstName, student.otherName].filter(Boolean).join(" ");
      await db.notification.createMany({
        data: admissionRecipients.map((user) => ({
          userId: user.id,
          type: "GENERAL",
          title: `[ADMISSION] New student admitted — ${fullName}`,
          message: `${fullName} has been registered with admission number ${student.admissionNo}.`,
          link: `/dashboard/students/${student.id}`,
        })),
      });
    }
  } catch (error) {
    console.error("[admission notification error]", { studentId: student.id, error });
  }

  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/notifications");
  return student;
}

export async function updateStudent(
  id: string,
  data: {
    firstName?: string;
    lastName?: string;
    otherName?: string;
    gender?: Gender;
    dateOfBirth?: string;
    address?: string;
    classId?: string | null;
    status?: StudentStatus;
    parentName?: string;
    parentPhone?: string;
    parentEmail?: string;
  }
) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  if (session.user.role === "TEACHER") {
    const existingStudent = await db.student.findUnique({ where: { id }, select: { classId: true } });
    const assignments = await getTeacherAssignments(session.user.id);
    if (!existingStudent?.classId || !assignments.classIds.includes(existingStudent.classId)) {
      throw new Error("You can only update students in your assigned classes");
    }
    if (data.classId !== undefined || data.status !== undefined) {
      throw new Error("Only an admin or manager can change a student's class or status");
    }
  }

  const student = await db.student.update({
    where: { id },
    data: {
      ...(data.firstName !== undefined && { firstName: uppercaseName(data.firstName) }),
      ...(data.lastName !== undefined && { lastName: uppercaseName(data.lastName) }),
      ...(data.otherName !== undefined && { otherName: uppercaseOptionalName(data.otherName) }),
      ...(data.gender !== undefined && { gender: data.gender }),
      ...(data.dateOfBirth !== undefined && { dateOfBirth: new Date(data.dateOfBirth) }),
      ...(data.address !== undefined && { address: data.address || null }),
      ...(data.classId !== undefined && { classId: data.classId || null }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.parentName !== undefined && { parentName: uppercaseOptionalName(data.parentName) }),
      ...(data.parentPhone !== undefined && { parentPhone: data.parentPhone.trim() || null }),
      ...(data.parentEmail !== undefined && {
        parentEmail: data.parentEmail.trim().toLowerCase() || null,
      }),
    },
  });

  // New class or re-activated student: bill the fees of their class.
  if (data.classId !== undefined || data.status !== undefined) {
    await autoInvoiceStudent(student.id);
  }

  revalidatePath("/dashboard/students");
  revalidatePath(`/dashboard/students/${id}`);
  return student;
}

/** Save or clear the student photo used on ID cards. photoUrl null clears it. */
export async function updateStudentPhoto(id: string, photoUrl: string | null) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  if (session.user.role === "TEACHER") {
    const existingStudent = await db.student.findUnique({ where: { id }, select: { classId: true } });
    const assignments = await getTeacherAssignments(session.user.id);
    if (!existingStudent?.classId || !assignments.classIds.includes(existingStudent.classId)) {
      throw new Error("You can only update students in your assigned classes");
    }
  }

  if (photoUrl) {
    try {
      const host = new URL(photoUrl).hostname;
      if (!host.includes("blob.vercel-storage.com") && !host.includes("public.blob.vercel-storage.com")) {
        throw new Error("Invalid photo URL");
      }
    } catch {
      throw new Error("Invalid photo URL");
    }
  }

  const before = await db.student.findUnique({ where: { id }, select: { photoUrl: true } });

  const student = await db.student.update({
    where: { id },
    data: { photoUrl: photoUrl || null },
  });

  // Free the storage used by the previous photo (never blocks the save).
  const old = before?.photoUrl;
  if (old && old !== (photoUrl || null) && old.includes("blob.vercel-storage.com")) {
    try { await del(old); } catch (err) { console.error("Could not delete old photo", err); }
  }

  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/student-id-cards");
  return student;
}

export async function deleteStudent(id: string) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    throw new Error("Only admins can delete students");
  }

  await db.student.delete({ where: { id } });
  revalidatePath("/dashboard/students");
}


/** Read only active students in one class for the guarded class-transfer workflow. */
export async function getStudentsForClassTransfer(classId: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins or managers can prepare class transfers");
  }

  return db.student.findMany({
    where: { classId, status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      admissionNo: true,
      gender: true,
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
}

/**
 * Move a selected group of active students to another class.
 * Existing student records and attendance remain attached to the students.
 */
export async function moveStudentsToClass(
  studentIds: string[],
  sourceClassId: string,
  destinationClassId: string
) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins or managers can move students between classes");
  }

  const ids = Array.from(new Set(studentIds.filter(Boolean)));
  if (ids.length === 0 || ids.length > 100) {
    throw new Error("Select between 1 and 100 students for one transfer");
  }
  if (!sourceClassId || !destinationClassId || sourceClassId === destinationClassId) {
    throw new Error("Choose a different destination class");
  }

  const transfer = await db.$transaction(async (tx) => {
    const [source, destination, selectedStudents] = await Promise.all([
      tx.class.findUnique({ where: { id: sourceClassId }, select: { id: true, name: true } }),
      tx.class.findUnique({ where: { id: destinationClassId }, select: { id: true, name: true, capacity: true } }),
      tx.student.findMany({
        where: { id: { in: ids }, classId: sourceClassId, status: "ACTIVE" },
        select: { id: true },
      }),
    ]);

    if (!source || !destination) throw new Error("The source or destination class no longer exists");
    if (selectedStudents.length !== ids.length) {
      throw new Error("The selected list has changed. Refresh the class register and try again.");
    }

    const destinationCount = await tx.student.count({ where: { classId: destinationClassId } });
    if (destinationCount + ids.length > destination.capacity) {
      throw new Error(
        `${destination.name} has only ${Math.max(destination.capacity - destinationCount, 0)} available space(s). Reduce the selection or increase capacity first.`
      );
    }

    const moved = await tx.student.updateMany({
      where: { id: { in: ids }, classId: sourceClassId, status: "ACTIVE" },
      data: { classId: destinationClassId },
    });
    if (moved.count !== ids.length) {
      throw new Error("Not all selected students could be moved. Refresh and try again.");
    }

    return { moved: moved.count, from: source.name, to: destination.name };
  }, { isolationLevel: "Serializable" });

  // Preserve the same automatic fee-generation behaviour as individual class changes.
  for (const id of ids) await autoInvoiceStudent(id);

  revalidatePath("/dashboard/classes");
  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/attendance");
  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard/results");
  revalidatePath("/dashboard");
  return { success: true, ...transfer };
}

"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AttendanceStatus, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { sendPushToUser } from "@/lib/web-push";

// ─────────────────────────────────────────────
// HELPERS — scope a teacher to their own class(es)
// ─────────────────────────────────────────────

// Attendance is only for the teacher's OWN class (form/class teacher).
// Teaching a subject in another class does NOT allow marking its register.
async function getTeacherAllowedClassIds(userId: string): Promise<string[]> {
  const staff = await db.staff.findUnique({
    where: { userId },
    select: { formClasses: { select: { id: true } } },
  });
  if (!staff) return [];
  return staff.formClasses.map((c) => c.id);
}

// ─────────────────────────────────────────────
// STUDENT ATTENDANCE
// ─────────────────────────────────────────────

export async function markStudentAttendance(data: {
  studentId: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  note?: string;
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const allowedRoles: Role[] = ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"];
  if (!allowedRoles.includes(session.user.role)) {
    throw new Error("You do not have permission to mark attendance");
  }

  if (session.user.role === "TEACHER") {
    const student = await db.student.findUnique({
      where: { id: data.studentId },
      select: { classId: true },
    });
    const allowedIds = await getTeacherAllowedClassIds(session.user.id);
    if (!student?.classId || !allowedIds.includes(student.classId)) {
      throw new Error("You can only mark attendance for students in your own class");
    }
  }

  const attendanceDate = new Date(data.date);

  // Remember what was saved before, so alerts only go out when the status really changes
  const previous = await db.studentAttendance.findUnique({
    where: { studentId_date: { studentId: data.studentId, date: attendanceDate } },
    select: { status: true },
  });
  const statusChanged = !previous || previous.status !== data.status;

  const record = await db.studentAttendance.upsert({
    where: {
      studentId_date: {
        studentId: data.studentId,
        date: attendanceDate,
      },
    },
    update: {
      status: data.status,
      note: data.note || null,
      markedById: session.user.id,
    },
    create: {
      studentId: data.studentId,
      date: attendanceDate,
      status: data.status,
      note: data.note || null,
      markedById: session.user.id,
    },
    include: {
      student: {
        include: {
          class: { select: { name: true } },
          guardians: {
            include: {
              parent: {
                include: { user: true },
              },
            },
          },
        },
      },
    },
  });

  // ─── ALERTS (in-app + email + SMS) ───────────
  if (statusChanged && (data.status === "ABSENT" || data.status === "LATE")) {
    const studentName = `${record.student.firstName} ${record.student.lastName}`;
    const className = record.student.class?.name || "Class not assigned";
    const statusLabel = data.status === "ABSENT" ? "absent" : "late";

    const { notifyAbsence } = await import("@/lib/notify");

    // 1. Alert all Admins
    const admins = await db.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { id: true, email: true },
    });

    for (const admin of admins) {
      await db.notification.create({
        data: {
          userId: admin.id,
          type: "ABSENCE_ALERT",
          title: `Student ${statusLabel}: ${studentName}`,
          message: `${studentName} (${className}) was marked ${statusLabel} on ${data.date}.${data.note ? ` Note: ${data.note}` : ""}`,
          link: `/dashboard/attendance?date=${data.date}`,
        },
      });
      void sendPushToUser(admin.id, { title: `Student ${statusLabel}: ${studentName}`, body: `${studentName}, ${className}, was marked ${statusLabel} on ${data.date}.`, url: `/dashboard/attendance?date=${data.date}`, tag: `student-attendance-${record.student.id}-${data.date}` }).catch((error) => console.error("[attendance-push] failed", error));
      // Immediate email-only alert to the proprietor/admin. The subject starts
      // with the school name so the administrator's phone automation can read it aloud.
      // This does not send an SMS or create a voice alert for parents.
      if (data.status === "ABSENT" && admin.email && !admin.email.toLowerCase().endsWith(".local")) {
        notifyAbsence({
          recipientEmail: admin.email,
          recipientUserId: admin.id,
          studentName,
          status: statusLabel,
          date: data.date,
          note: data.note,
        }).catch((error) => console.error("[admin-attendance-email] failed", error));
      }
    }

    // 2. Alert parents of this student
    for (const guardian of record.student.guardians) {
      await db.notification.create({
        data: {
          userId: guardian.parent.userId,
          type: "ABSENCE_ALERT",
          title: `Your child was marked ${statusLabel}`,
          message: `${studentName} was marked ${statusLabel} on ${data.date}.${data.note ? ` Note: ${data.note}` : ""}`,
          link: `/dashboard/attendance?date=${data.date}`,
        },
      });
      notifyAbsence({
        recipientEmail: guardian.parent.user.email,
        recipientPhone: guardian.parent.user.phone,
        recipientUserId: guardian.parent.userId,
        studentName,
        status: statusLabel,
        date: data.date,
        note: data.note,
      }).catch(() => {});
    }

    // 3. Alert the parent contact saved on the student record (no login needed).
    // Skipped when the status did not change, so re-saving the register never
    // sends the same SMS/email twice, and when it duplicates a linked parent account.
    if (statusChanged) {
      const digits = (p?: string | null) => (p ? p.replace(/\D/g, "").slice(-10) : "");
      const accountEmails = new Set(
        record.student.guardians.map((g) => (g.parent.user.email || "").toLowerCase())
      );
      const accountPhones = new Set(
        record.student.guardians.map((g) => digits(g.parent.user.phone)).filter(Boolean)
      );
      const email = record.student.parentEmail?.trim().toLowerCase() || null;
      const phone = record.student.parentPhone?.trim() || null;
      const directEmail = email && !accountEmails.has(email) ? email : null;
      const directPhone = phone && !accountPhones.has(digits(phone)) ? phone : null;

      if (directEmail || directPhone) {
        notifyAbsence({
          recipientEmail: directEmail,
          recipientPhone: directPhone,
          studentName,
          status: statusLabel,
          date: data.date,
          note: data.note,
          forParent: true,
        }).catch(() => {});
      }
    }
  }

  revalidatePath("/dashboard/attendance");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function bulkMarkStudentAttendance(data: {
  classId: string;
  date: string;
  records: { studentId: string; status: AttendanceStatus }[];
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const allowedRoles: Role[] = ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"];
  if (!allowedRoles.includes(session.user.role)) {
    throw new Error("You do not have permission");
  }

  if (session.user.role === "TEACHER") {
    const allowedIds = await getTeacherAllowedClassIds(session.user.id);
    if (!allowedIds.includes(data.classId)) {
      throw new Error("You can only mark attendance for your own class");
    }
  }

  // Every student submitted must really be in the stated class (blocks tampering)
  if (session.user.role === "TEACHER") {
    const ids = data.records.map((r) => r.studentId);
    const inClass = await db.student.count({
      where: { id: { in: ids }, classId: data.classId },
    });
    if (inClass !== ids.length) {
      throw new Error("Some students are not in your class");
    }
  }

  for (const rec of data.records) {
    await markStudentAttendance({
      studentId: rec.studentId,
      date: data.date,
      status: rec.status,
    });
  }

  revalidatePath("/dashboard/attendance");
  return { success: true, count: data.records.length };
}

// ─────────────────────────────────────────────
// STAFF ATTENDANCE
// ─────────────────────────────────────────────

export async function markStaffAttendance(data: {
  staffId: string;
  date: string;
  status: AttendanceStatus;
  checkIn?: string;
  checkOut?: string;
  note?: string;
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const allowedRoles: Role[] = ["ADMIN", "MANAGER", "REGISTRAR"];
  if (!allowedRoles.includes(session.user.role)) {
    throw new Error("Only admins can mark staff attendance");
  }

  const attendanceDate = new Date(data.date);
  const previous = await db.staffAttendance.findUnique({
    where: { staffId_date: { staffId: data.staffId, date: attendanceDate } },
    select: { status: true },
  });
  const statusChanged = !previous || previous.status !== data.status;

  const record = await db.staffAttendance.upsert({
    where: {
      staffId_date: {
        staffId: data.staffId,
        date: attendanceDate,
      },
    },
    update: {
      status: data.status,
      checkIn: data.checkIn ? new Date(data.checkIn) : null,
      checkOut: data.checkOut ? new Date(data.checkOut) : null,
      note: data.note || null,
    },
    create: {
      staffId: data.staffId,
      date: attendanceDate,
      status: data.status,
      checkIn: data.checkIn ? new Date(data.checkIn) : null,
      checkOut: data.checkOut ? new Date(data.checkOut) : null,
      note: data.note || null,
    },
    include: {
      staff: {
        include: { user: true },
      },
    },
  });

  // Alert Admins on staff absence/late
  if (statusChanged && (data.status === "ABSENT" || data.status === "LATE")) {
    const staffName = `${record.staff.user.firstName} ${record.staff.user.lastName}`;
    const statusLabel = data.status === "ABSENT" ? "absent" : "late";

    const admins = await db.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { id: true },
    });

    for (const admin of admins) {
      await db.notification.create({
        data: {
          userId: admin.id,
          type: "STAFF_ABSENCE_ALERT",
          title: `Staff ${statusLabel}: ${staffName}`,
          message: `${staffName} (${record.staff.position || "Staff"}) was marked ${statusLabel} on ${data.date}.`,
          link: `/dashboard/attendance?tab=staff&date=${data.date}`,
        },
      });
      void sendPushToUser(admin.id, { title: `Staff ${statusLabel}: ${staffName}`, body: `${staffName} (${record.staff.position || "Staff"}) was marked ${statusLabel} on ${data.date}.`, url: `/dashboard/attendance?tab=staff&date=${data.date}`, tag: `staff-attendance-${record.staff.id}-${data.date}` }).catch((error) => console.error("[staff-attendance-push] failed", error));
    }
  }

  revalidatePath("/dashboard/attendance");
  revalidatePath("/dashboard");
  return { success: true };
}

// ─────────────────────────────────────────────
// STAFF SELF SIGN-IN (normal app button)
// ─────────────────────────────────────────────

export async function signInAsMyself() {
  const session = await auth();

  if (!session?.user) {
    throw new Error("Unauthorized");
  }

  const staff = await db.staff.findUnique({
    where: { userId: session.user.id },
    include: {
      user: true,
    },
  });

  if (!staff) {
    return {
      success: false,
      already: false,
      error: "No staff record. Ask the admin to add you under Staff first.",
    };
  }

  // Nigeria school time (Africa/Lagos)
  const now = new Date();

  const nigeriaTime = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const getPart = (type: string) =>
    nigeriaTime.find((part) => part.type === type)?.value || "";

  const year = getPart("year");
  const month = getPart("month");
  const day = getPart("day");
  const hour = Number(getPart("hour"));
  const minute = Number(getPart("minute"));

  const today = new Date(`${year}-${month}-${day}T00:00:00`);

  // Self sign-in closes at 3:00 PM Nigeria time.
  const currentMinutes = hour * 60 + minute;

  if (currentMinutes >= 15 * 60) {
    return {
      success: false,
      already: false,
      error: "Sign-in is closed for today. School sign-in closes at 3:00 PM.",
    };
  }

  const existing = await db.staffAttendance.findUnique({
    where: {
      staffId_date: {
        staffId: staff.id,
        date: today,
      },
    },
  });

  if (existing) {
    return {
      success: true,
      already: true,
    };
  }

  // 7:45 AM or earlier = PRESENT
  // After 7:45 AM = LATE
  const currentTimeMinutes = hour * 60 + minute;
  const cutoffMinutes = 7 * 60 + 45;

  const status =
    currentTimeMinutes <= cutoffMinutes ? "PRESENT" : "LATE";

  await db.staffAttendance.create({
    data: {
      staffId: staff.id,
      date: today,
      status,
      checkIn: now,
    },
  });

  const staffName = `${staff.user?.firstName || ""} ${staff.user?.lastName || ""}`.trim();

  const timeLabel = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  const admins = await db.user.findMany({
    where: {
      role: "ADMIN",
      isActive: true,
    },
    select: {
      id: true,
    },
  });

  for (const admin of admins) {
    await db.notification.create({
      data: {
        userId: admin.id,
        type: "GENERAL",
        title: "[STAFF] Staff Sign-in",
        message: `${staffName} signed in at ${timeLabel} (${status}).`,
        link: "/dashboard/attendance?tab=staff",
      },
    });
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/attendance");

  return {
    success: true,
    already: false,
    status,
  };
}

// ─────────────────────────────────────────────
// QUERIES
// ─────────────────────────────────────────────

export async function getStudentsForAttendance(classId?: string, date?: string) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  let effectiveClassIds: string[] | null = null; // null = no restriction

  if (session.user.role === "TEACHER") {
    const allowed = await getTeacherAllowedClassIds(session.user.id);
    if (classId) {
      if (!allowed.includes(classId)) {
        throw new Error("You can only view your own class");
      }
      effectiveClassIds = [classId];
    } else {
      effectiveClassIds = allowed; // may be [] if unassigned
    }
  } else if (classId) {
    effectiveClassIds = [classId];
  }

  const attendanceDate = date ? new Date(date) : new Date();
  attendanceDate.setHours(0, 0, 0, 0);

  const students = await db.student.findMany({
    where: {
      status: "ACTIVE",
      ...(effectiveClassIds ? { classId: { in: effectiveClassIds } } : {}),
    },
    include: {
      class: true,
      attendance: {
        where: { date: attendanceDate },
      },
    },
    orderBy: [{ class: { name: "asc" } }, { lastName: "asc" }, { firstName: "asc" }],
  });

  return students.map((s) => ({
    id: s.id,
    admissionNo: s.admissionNo,
    name: `${s.firstName} ${s.lastName}`,
    className: s.class?.name || "Unassigned",
    classId: s.classId,
    currentStatus: s.attendance[0]?.status || null,
    note: s.attendance[0]?.note || null,
  }));
}

export async function getStaffForAttendance(date?: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "REGISTRAR"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const attendanceDate = date ? new Date(date) : new Date();
  attendanceDate.setHours(0, 0, 0, 0);

  const staff = await db.staff.findMany({
    select: {
      id: true,
      staffNo: true,
      position: true,
      department: true,
      user: { select: { firstName: true, lastName: true } },
      attendance: { where: { date: attendanceDate } },
    },
    orderBy: { staffNo: "asc" },
  });

  return staff.map((s) => ({
    id: s.id,
    staffNo: s.staffNo,
    name: `${s.user.firstName} ${s.user.lastName}`,
    position: s.position || "Staff",
    department: s.department,
    currentStatus: s.attendance[0]?.status || null,
    checkIn: s.attendance[0]?.checkIn,
    checkOut: s.attendance[0]?.checkOut,
    note: s.attendance[0]?.note || null,
  }));
}

export async function getClasses() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  if (session.user.role === "TEACHER") {
    const allowedIds = await getTeacherAllowedClassIds(session.user.id);
    if (allowedIds.length === 0) return [];
    return db.class.findMany({
      where: { id: { in: allowedIds } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
  }
  return db.class.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function getClassesForAttendanceUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  if (["ADMIN", "MANAGER", "REGISTRAR"].includes(session.user.role)) {
    return getClasses();
  }

  if (session.user.role === "TEACHER") {
    const allowedIds = await getTeacherAllowedClassIds(session.user.id);
    if (allowedIds.length === 0) return [];
    return db.class.findMany({
      where: { id: { in: allowedIds } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
  }

  return [];
}

"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { normalizeNgPhone } from "@/lib/notify";
import { parentEmailFor } from "@/lib/login-lock";

export async function getParentDirectory() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER", "REGISTRAR"].includes(session.user.role)) {
    throw new Error("You are not authorised to view parent management");
  }

  const students = await db.student.findMany({
    where: { status: { not: "WITHDRAWN" } },
    select: {
      id: true, firstName: true, lastName: true, admissionNo: true,
      parentName: true, parentPhone: true, parentEmail: true, status: true,
      class: { select: { name: true } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  const grouped = new Map<string, {
    key: string; name: string; phone: string; email: string | null;
    students: { id: string; name: string; admissionNo: string; className: string; status: string }[];
  }>();

  for (const student of students) {
    const phone = normalizeNgPhone(student.parentPhone);
    const key = phone || `student:${student.id}`;
    const current = grouped.get(key) ?? {
      key,
      name: student.parentName?.trim() || "Parent / Guardian",
      phone: student.parentPhone?.trim() || "",
      email: student.parentEmail?.trim() || null,
      students: [],
    };
    if (current.name === "Parent / Guardian" && student.parentName?.trim()) current.name = student.parentName.trim();
    if (!current.email && student.parentEmail?.trim()) current.email = student.parentEmail.trim();
    current.students.push({
      id: student.id,
      name: `${student.lastName.toUpperCase()} ${student.firstName}`,
      admissionNo: student.admissionNo,
      className: student.class?.name || "Unassigned",
      status: student.status,
    });
    grouped.set(key, current);
  }

  const families = Array.from(grouped.values());
  const phones = families
    .map((family) => normalizeNgPhone(family.phone))
    .filter((phone): phone is string => Boolean(phone));
  const users = phones.length ? await db.user.findMany({
    where: { role: "PARENT", email: { in: phones.map(parentEmailFor) } },
    select: { email: true, isActive: true },
  }) : [];
  const accounts = new Map(users.map((user) => [user.email, user.isActive]));

  return families.map((family) => {
    const phone = normalizeNgPhone(family.phone);
    const account = phone ? accounts.get(parentEmailFor(phone)) : undefined;
    return {
      ...family,
      loginStatus: account === undefined ? "No login" : account ? "Active login" : "Inactive login",
      studentCount: family.students.length,
      classes: Array.from(new Set(family.students.map((student) => student.className))).sort(),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

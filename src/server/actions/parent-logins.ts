"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { parentEmailFor } from "@/lib/login-lock";
import { normalizeNgPhone } from "@/lib/notify";
import bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import { revalidatePath } from "next/cache";
import { uppercaseName } from "@/lib/name-format";

const BATCH_SIZE = 20;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

function makePassword(length = 8) {
  let result = "";
  for (let i = 0; i < length; i++) result += ALPHABET[randomInt(0, ALPHABET.length)];
  return result;
}

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only admins can manage parent logins");
  }
  return session;
}

type Family = {
  phone: string; // normalised +234...
  rawPhone: string;
  parentName: string | null;
  students: { id: string; firstName: string; lastName: string; className: string }[];
};

/** Active students grouped by parent phone number (brothers and sisters share one parent login). */
async function loadFamilies() {
  const students = await db.student.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      parentName: true,
      parentPhone: true,
      class: { select: { name: true } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  const families = new Map<string, Family>();
  let noValidPhone = 0;
  for (const s of students) {
    const phone = normalizeNgPhone(s.parentPhone);
    if (!phone) {
      noValidPhone++;
      continue;
    }
    const f =
      families.get(phone) ??
      ({ phone, rawPhone: s.parentPhone!.trim(), parentName: s.parentName?.trim() || null, students: [] } as Family);
    if (!f.parentName && s.parentName?.trim()) f.parentName = s.parentName.trim();
    f.students.push({ id: s.id, firstName: s.firstName, lastName: s.lastName, className: s.class?.name ?? "" });
    families.set(phone, f);
  }
  return { families: Array.from(families.values()), noValidPhone };
}

export async function getParentLoginOverview() {
  await requireAdmin();
  const { families, noValidPhone } = await loadFamilies();
  const existing = await db.user.findMany({
    where: { role: "PARENT", email: { in: families.map((f) => parentEmailFor(f.phone)) } },
    select: { email: true },
  });
  const have = new Set(existing.map((u) => u.email));
  const withLogin = families.filter((f) => have.has(parentEmailFor(f.phone))).length;
  return { families: families.length, withLogin, noValidPhone };
}

export type CreatedParent = {
  phone: string;
  parentName: string;
  children: string[];
  password: string;
};

/**
 * Creates parent accounts (20 at a time) for parent numbers that have none yet. The login ID is the phone
 * number; the password is random and must be changed at first sign-in. Every account is also linked to
 * every active child with that number, so new children are picked up the next time this runs.
 */
export async function createParentLogins() {
  await requireAdmin();
  const { families } = await loadFamilies();

  const emails = families.map((f) => parentEmailFor(f.phone));
  const existing = await db.user.findMany({
    where: { role: "PARENT", email: { in: emails } },
    select: { id: true, email: true, parent: { select: { id: true } } },
  });
  const byEmail = new Map(existing.map((u) => [u.email, u]));

  // 1) keep links up to date for accounts that already exist
  for (const f of families) {
    const u = byEmail.get(parentEmailFor(f.phone));
    if (u?.parent) {
      await db.parentStudent.createMany({
        data: f.students.map((s) => ({ parentId: u.parent!.id, studentId: s.id })),
        skipDuplicates: true,
      });
    }
  }

  // 2) create accounts for the next batch
  const pending = families.filter((f) => !byEmail.has(parentEmailFor(f.phone)));
  const created: CreatedParent[] = [];
  const failed: string[] = [];
  for (const f of pending.slice(0, BATCH_SIZE)) {
    try {
      const password = makePassword();
      const passwordHash = await bcrypt.hash(password, 10);
      const [first, ...rest] = (f.parentName || "Parent").split(" ");
      await db.user.create({
        data: {
          email: parentEmailFor(f.phone),
          passwordHash,
          firstName: uppercaseName(first || "Parent"),
          lastName: uppercaseName(rest.join(" ") || f.students[0].lastName),
          phone: f.phone,
          role: "PARENT",
          isActive: true,
          mustChangePassword: true,
          parent: {
            create: {
              relationship: "Guardian",
              children: {
                create: f.students.map((s, i) => ({ studentId: s.id, isPrimary: i === 0 })),
              },
            },
          },
        },
      });
      created.push({
        phone: f.rawPhone,
        parentName: f.parentName ? uppercaseName(f.parentName) : "PARENT / GUARDIAN",
        children: f.students.map((s) => `${s.lastName.toUpperCase()} ${s.firstName.toUpperCase()}${s.className ? ` (${s.className})` : ""}`),
        password,
      });
    } catch {
      failed.push(f.rawPhone);
    }
  }

  revalidatePath("/dashboard/parent-logins");
  revalidatePath("/dashboard/users");
  return { created, failed, remaining: Math.max(0, pending.length - BATCH_SIZE) };
}

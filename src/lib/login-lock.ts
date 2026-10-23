import { db } from "@/lib/db";
import { normalizeNgPhone } from "@/lib/notify";

// Parent accounts use a phone number as their login ID. The stored email is built from it.
export function parentEmailFor(phone: string) {
  return `parent-${phone.replace(/\D/g, "")}@parents.school.local`;
}

// How many wrong passwords in a row before the account is paused,
// and for how long. The pause ends by itself - no admin action needed.
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

// Find the account a login attempt is for: staff/parents use their email,
// parents use their phone number, students their admission number.
export async function findLoginUser(identifier: string) {
  const loginId = identifier.trim();

  if (loginId.includes("@")) {
    return db.user.findUnique({ where: { email: loginId.toLowerCase() } });
  }

  const phone = normalizeNgPhone(loginId);
  if (phone) {
    const parent = await db.user.findUnique({ where: { email: parentEmailFor(phone) } });
    return parent && parent.role === "PARENT" ? parent : null;
  }

  const student = await db.student.findFirst({
    where: { admissionNo: { equals: loginId, mode: "insensitive" } },
    include: { user: true },
  });
  if (student?.user && student.user.role === "STUDENT") {
    return student.user;
  }
  return null;
}

// Minutes left on a pause (rounded up), or 0 if the account is not paused.
export function minutesLocked(lockedUntil: Date | null | undefined): number {
  if (!lockedUntil) return 0;
  const msLeft = lockedUntil.getTime() - Date.now();
  return msLeft > 0 ? Math.ceil(msLeft / 60000) : 0;
}

// Count one wrong password. On reaching the limit, pause the account.
// Tracking is only a safety feature, so it must never break a login: any
// failure here is logged and ignored.
export async function recordFailedLogin(userId: string) {
  try {
    const updated = await db.user.update({
      where: { id: userId },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (updated.failedLoginCount >= MAX_FAILED_LOGINS) {
      await db.user.update({
        where: { id: userId },
        data: {
          failedLoginCount: 0,
          lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000),
        },
      });
    }
  } catch (error) {
    console.error("[login] could not record failed login", error);
  }
}

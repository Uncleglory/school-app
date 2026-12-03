"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { NotificationType, Role, Prisma } from "@prisma/client";
import {
  CATEGORY_TYPES,
  CATEGORY_TITLE_PREFIXES,
  type NotificationCategory,
} from "@/lib/notification-categories";

// Financial notification types must never reach roles that aren't
// explicitly allowed to see money matters, even if a stray record
// somehow ends up pointed at the wrong user.
const FINANCIAL_TYPES: NotificationType[] = ["PAYMENT_RECEIVED", "FEE_REMINDER"];
const FINANCIAL_ALLOWED_ROLES: Role[] = ["ADMIN", "ACCOUNTANT", "PARENT"];

export async function getMyNotifications() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const notifications = await db.notification.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  if (FINANCIAL_ALLOWED_ROLES.includes(session.user.role)) {
    return notifications;
  }

  return notifications.filter((n) => !FINANCIAL_TYPES.includes(n.type));
}

export async function markNotificationRead(id: string) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  await db.notification.updateMany({
    where: { id, userId: session.user.id },
    data: { isRead: true },
  });

  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
}

export async function markAllNotificationsRead() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  await db.notification.updateMany({
    where: { userId: session.user.id, isRead: false },
    data: { isRead: true },
  });

  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
}

// Build a category-specific database filter. New categories are encoded with
// stable title prefixes on GENERAL notifications, preserving old enum values.
function categoryNotificationWhere(
  userId: string,
  category: NotificationCategory,
): Prisma.NotificationWhereInput {
  const prefixes = CATEGORY_TITLE_PREFIXES[category] ?? [];
  const types = CATEGORY_TYPES[category];
  if (category === "OTHER") {
    const allPrefixes = Object.values(CATEGORY_TITLE_PREFIXES).flat();
    return {
      userId,
      OR: [
        { type: "LIBRARY_DUE" },
        {
          type: "GENERAL",
          NOT: allPrefixes.map((prefix) => ({ title: { startsWith: prefix } })),
        },
      ],
    };
  }
  if (prefixes.length) {
    const ordinaryTypes = types.filter((type) => type !== "GENERAL");
    return {
      userId,
      OR: [
        ...(ordinaryTypes.length ? [{ type: { in: ordinaryTypes } }] : []),
        { type: "GENERAL", OR: prefixes.map((prefix) => ({ title: { startsWith: prefix } })) },
      ],
    };
  }
  return { userId, type: { in: types } };
}

export async function markCategoryNotificationsRead(category: NotificationCategory) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  if (
    (category === "SCHOOL_FEES" || category === "EXAM_PAYMENTS") &&
    !FINANCIAL_ALLOWED_ROLES.includes(session.user.role)
  ) return;

  await db.notification.updateMany({
    where: { ...categoryNotificationWhere(session.user.id, category), isRead: false },
    data: { isRead: true },
  });

  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
}

export async function getUnreadCount() {
  const session = await auth();
  if (!session?.user) return 0;

  const where = FINANCIAL_ALLOWED_ROLES.includes(session.user.role)
    ? { userId: session.user.id, isRead: false }
    : {
        userId: session.user.id,
        isRead: false,
        type: { notIn: FINANCIAL_TYPES },
      };

  return db.notification.count({ where });
}

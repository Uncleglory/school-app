"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { NotificationType, Role } from "@prisma/client";
import {
  CATEGORY_TYPES,
  NAMED_CATEGORY_TYPES,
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

// Marks every unread notification in one category as read (used by the
// "Mark as read" button on each category section of the Notifications page).
export async function markCategoryNotificationsRead(category: NotificationCategory) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  // Payment alerts stay hidden from roles that may not see money matters.
  if (category === "PAYMENT" && !FINANCIAL_ALLOWED_ROLES.includes(session.user.role)) {
    return;
  }

  const type =
    category === "OTHER"
      ? { notIn: NAMED_CATEGORY_TYPES }
      : { in: CATEGORY_TYPES[category] };

  await db.notification.updateMany({
    where: { userId: session.user.id, isRead: false, type },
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

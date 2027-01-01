"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { sendPushToUsers } from "@/lib/web-push";
import { getNigeriaMonthStart, getSmsBudgetSnapshot } from "@/lib/sms-budget";
import { NotificationType, Role, Prisma } from "@prisma/client";
import {
  CATEGORY_TYPES,
  CATEGORY_TITLE_PREFIXES,
  CATEGORY_ORDER,
  categoryOf,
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

  const preferences = await db.notificationPreference.findMany({
    where: { userId: session.user.id, channel: "IN_APP", enabled: false },
    select: { category: true },
  });
  const disabled = preferences
    .map((item) => item.category as NotificationCategory)
    .filter((category) => CATEGORY_ORDER.includes(category));

  // Apply preference and role filters in PostgreSQL before taking the newest
  // 200 visible items. Filtering after take could hide older enabled alerts.
  const where: Prisma.NotificationWhereInput = {
    userId: session.user.id,
    ...(!FINANCIAL_ALLOWED_ROLES.includes(session.user.role)
      ? { NOT: { type: { in: FINANCIAL_TYPES } } }
      : {}),
    ...(disabled.length
      ? { AND: disabled.map((category) => ({ NOT: categoryNotificationWhere(session.user.id, category) })) }
      : {}),
  };

  return db.notification.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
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

  const [items, preferences] = await Promise.all([
    db.notification.findMany({ where: { userId: session.user.id, isRead: false }, select: { type: true, title: true } }),
    db.notificationPreference.findMany({ where: { userId: session.user.id, channel: "IN_APP", enabled: false }, select: { category: true } }),
  ]);
  const disabled = new Set(preferences.map((item) => item.category));
  return items.filter((item) => {
    if (disabled.has(categoryOf(item.type, item.title))) return false;
    return FINANCIAL_ALLOWED_ROLES.includes(session.user.role) || !FINANCIAL_TYPES.includes(item.type);
  }).length;
}

/**
 * Sends an in-app school announcement or emergency alert.
 * Emergency broadcasts are proprietor-only; ordinary announcements are
 * available to the proprietor and school manager. No SMS/email is sent here.
 */
export async function sendSchoolBroadcast(input: {
  category: "ANNOUNCEMENTS" | "EMERGENCY";
  title: string;
  message: string;
  recipientRoles?: Role[];
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  if (!input || typeof input !== "object" || !["ANNOUNCEMENTS", "EMERGENCY"].includes(input.category)) {
    throw new Error("Invalid broadcast category");
  }
  if (typeof input.title !== "string" || typeof input.message !== "string") {
    throw new Error("A title and message are required");
  }
  if (input.category === "EMERGENCY" && session.user.role !== "ADMIN") {
    throw new Error("Only the proprietor can send emergency alerts");
  }
  if (input.category === "ANNOUNCEMENTS" && !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only the proprietor or school manager can send announcements");
  }

  const title = input.title.trim();
  const message = input.message.trim();
  if (!title || title.length > 120) throw new Error("Enter a title of 1–120 characters");
  if (!message || message.length > 2000) throw new Error("Enter a message of 1–2,000 characters");

  const allowedRoles: Role[] = [
    "ADMIN", "TEACHER", "STAFF", "STUDENT", "PARENT",
    "LIBRARIAN", "ACCOUNTANT", "MANAGER", "REGISTRAR",
  ];
  if (input.recipientRoles !== undefined && !Array.isArray(input.recipientRoles)) {
    throw new Error("Invalid recipient groups");
  }
  const requested = input.recipientRoles === undefined ? allowedRoles : Array.from(new Set(input.recipientRoles));
  if (!requested.length) throw new Error("Select at least one recipient group");
  if (requested.some((role) => !allowedRoles.includes(role))) {
    throw new Error("Invalid recipient role");
  }

  const recipients = await db.user.findMany({
    where: { isActive: true, role: { in: requested } },
    select: { id: true },
  });
  if (!recipients.length) throw new Error("There are no active users in the selected audience");

  const prefix = input.category === "EMERGENCY" ? "[EMERGENCY]" : "[ANNOUNCEMENT]";
  await db.$transaction([
    db.notification.createMany({
      data: recipients.map((user) => ({
        userId: user.id,
        type: "GENERAL",
        title: `${prefix} ${title}`,
        message,
        link: "/dashboard/notifications",
      })),
    }),
    db.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "SCHOOL_BROADCAST_SENT",
        entity: "Notification",
        meta: {
          category: input.category,
          title,
          recipientRoles: requested,
          recipientCount: recipients.length,
        },
      },
    }),
  ]);

  void sendPushToUsers(recipients.map((user) => user.id), {
    title: prefix + " " + title,
    body: message,
    url: "/dashboard/notifications",
    tag: input.category === "EMERGENCY" ? "glory-emergency" : "glory-announcement",
  }).catch((error) => console.error("[school-broadcast-push] failed", error));

  console.info("[school-broadcast]", {
    category: input.category,
    senderId: session.user.id,
    recipientCount: recipients.length,
  });
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
  return { sent: recipients.length };
}

export async function getSchoolBroadcastHistory() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  return db.auditLog.findMany({
    where: { action: "SCHOOL_BROADCAST_SENT" },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      actorId: true,
      meta: true,
      createdAt: true,
    },
  });
}


export type NotificationChannelPreferences = {
  category: NotificationCategory;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
};

export async function getMyNotificationPreferences(): Promise<NotificationChannelPreferences[]> {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  const saved = await db.notificationPreference.findMany({
    where: { userId: session.user.id, channel: { in: ["IN_APP", "EMAIL", "SMS"] } },
    select: { category: true, channel: true, enabled: true },
  });
  const values = new Map(saved.map((item) => [`${item.category}:${item.channel}`, item.enabled]));
  return CATEGORY_ORDER.map((category) => ({
    category,
    inAppEnabled: category === "EMERGENCY" ? true : (values.get(`${category}:IN_APP`) ?? true),
    emailEnabled: category === "EMERGENCY" ? true : (values.get(`${category}:EMAIL`) ?? true),
    smsEnabled: category === "EMERGENCY" ? true : (values.get(`${category}:SMS`) ?? true),
  }));
}

export async function saveMyNotificationPreferences(
  updates: NotificationChannelPreferences[],
) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  if (!Array.isArray(updates) || updates.length > CATEGORY_ORDER.length) {
    throw new Error("Invalid notification preference settings");
  }
  const seen = new Set<string>();
  for (const item of updates) {
    if (
      !CATEGORY_ORDER.includes(item.category) ||
      typeof item.inAppEnabled !== "boolean" ||
      typeof item.emailEnabled !== "boolean" ||
      typeof item.smsEnabled !== "boolean" ||
      seen.has(item.category)
    ) {
      throw new Error("Invalid notification preference setting");
    }
    seen.add(item.category);
    if (
      item.category === "EMERGENCY" &&
      (!item.inAppEnabled || !item.emailEnabled || !item.smsEnabled)
    ) {
      throw new Error("Emergency alerts must remain enabled");
    }
  }

  const channels = [
    { channel: "IN_APP", key: "inAppEnabled" as const },
    { channel: "EMAIL", key: "emailEnabled" as const },
    { channel: "SMS", key: "smsEnabled" as const },
  ];
  await db.$transaction(
    updates.flatMap((item) =>
      channels.map(({ channel, key }) =>
        db.notificationPreference.upsert({
          where: {
            userId_category_channel: {
              userId: session.user.id,
              category: item.category,
              channel,
            },
          },
          create: {
            userId: session.user.id,
            category: item.category,
            channel,
            enabled: item.category === "EMERGENCY" ? true : item[key],
          },
          update: { enabled: item.category === "EMERGENCY" ? true : item[key] },
        }),
      ),
    ),
  );
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard/notifications/preferences");
  revalidatePath("/dashboard");
  return { saved: updates.length };
}


/** Admin-only delivery audit. ACCEPTED means the provider accepted the request,
 * not that the recipient's handset/mailbox confirmed final delivery. */
export async function getNotificationDeliveryHistory() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    throw new Error("Unauthorized");
  }

  // Delivery reporting and the hard SMS cap use one shared Nigeria-local month boundary.
  const monthStart = getNigeriaMonthStart();

  const [items, monthly, smsBudget] = await Promise.all([
    db.notificationDeliveryLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        channel: true,
        category: true,
        recipientMasked: true,
        provider: true,
        status: true,
        providerMessageId: true,
        error: true,
        segments: true,
        estimatedCostKobo: true,
        createdAt: true,
      },
    }),
    db.notificationDeliveryLog.aggregate({
      where: { channel: "SMS", status: "ACCEPTED", createdAt: { gte: monthStart } },
      _sum: { segments: true, estimatedCostKobo: true },
      _count: { _all: true },
    }),
    getSmsBudgetSnapshot(),
  ]);

  const configuredSegmentCost = Number(process.env.SMS_COST_PER_SEGMENT_KOBO || "");
  const costConfigured = Number.isSafeInteger(configuredSegmentCost) && configuredSegmentCost > 0;

  return {
    items,
    monthToDate: {
      acceptedSmsMessages: monthly._count._all,
      smsSegments: monthly._sum.segments || 0,
      estimatedCostKobo: monthly._sum.estimatedCostKobo || 0,
      costConfigured,
    },
    budget: smsBudget,
  };
}

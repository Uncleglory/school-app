import type { NotificationType } from "@prisma/client";

export type NotificationCategory =
  | "STUDENT_ATTENDANCE"
  | "TEACHER_ATTENDANCE"
  | "PAYMENT"
  | "OTHER";

export const CATEGORY_ORDER: NotificationCategory[] = [
  "STUDENT_ATTENDANCE",
  "TEACHER_ATTENDANCE",
  "PAYMENT",
  "OTHER",
];

// Which notification types belong to each named category.
// Anything not listed here (library, general, and any type added later)
// automatically falls into "OTHER".
export const CATEGORY_TYPES: Record<
  Exclude<NotificationCategory, "OTHER">,
  NotificationType[]
> = {
  STUDENT_ATTENDANCE: ["ABSENCE_ALERT"],
  TEACHER_ATTENDANCE: ["STAFF_ABSENCE_ALERT"],
  PAYMENT: ["PAYMENT_RECEIVED", "FEE_REMINDER"],
};

export const NAMED_CATEGORY_TYPES: NotificationType[] = [
  ...CATEGORY_TYPES.STUDENT_ATTENDANCE,
  ...CATEGORY_TYPES.TEACHER_ATTENDANCE,
  ...CATEGORY_TYPES.PAYMENT,
];

export function categoryOf(type: string): NotificationCategory {
  if ((CATEGORY_TYPES.STUDENT_ATTENDANCE as string[]).includes(type)) return "STUDENT_ATTENDANCE";
  if ((CATEGORY_TYPES.TEACHER_ATTENDANCE as string[]).includes(type)) return "TEACHER_ATTENDANCE";
  if ((CATEGORY_TYPES.PAYMENT as string[]).includes(type)) return "PAYMENT";
  return "OTHER";
}

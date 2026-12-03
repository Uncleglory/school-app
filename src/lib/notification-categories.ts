import type { NotificationType } from "@prisma/client";

export type NotificationCategory =
  | "STUDENT_ATTENDANCE"
  | "TEACHER_ATTENDANCE"
  | "SCHOOL_FEES"
  | "EXAM_PAYMENTS"
  | "EXAM_RESULTS"
  | "ADMISSIONS"
  | "STAFF"
  | "ANNOUNCEMENTS"
  | "EMERGENCY"
  | "OTHER";

export const CATEGORY_ORDER: NotificationCategory[] = [
  "STUDENT_ATTENDANCE",
  "TEACHER_ATTENDANCE",
  "SCHOOL_FEES",
  "EXAM_PAYMENTS",
  "EXAM_RESULTS",
  "ADMISSIONS",
  "STAFF",
  "ANNOUNCEMENTS",
  "EMERGENCY",
  "OTHER",
];

// The current database enum is intentionally unchanged. New event families use
// GENERAL with a stable title prefix, so this rollout needs no destructive DB
// change and remains compatible with existing notification records.
export const CATEGORY_TYPES: Record<NotificationCategory, NotificationType[]> = {
  STUDENT_ATTENDANCE: ["ABSENCE_ALERT"],
  TEACHER_ATTENDANCE: ["STAFF_ABSENCE_ALERT"],
  SCHOOL_FEES: ["PAYMENT_RECEIVED", "FEE_REMINDER"],
  EXAM_PAYMENTS: ["GENERAL"],
  EXAM_RESULTS: ["GENERAL"],
  ADMISSIONS: ["GENERAL"],
  // Staff-only operational notices use the [STAFF] prefix. Teacher attendance
  // alerts share the enum value but must remain in their own category.
  STAFF: ["GENERAL"],
  ANNOUNCEMENTS: ["GENERAL"],
  EMERGENCY: ["GENERAL"],
  OTHER: ["LIBRARY_DUE"],
};

export const CATEGORY_TITLE_PREFIXES: Partial<Record<NotificationCategory, string[]>> = {
  EXAM_PAYMENTS: ["[EXAM_PAYMENT]"],
  EXAM_RESULTS: ["[EXAM_RESULT]"],
  ADMISSIONS: ["[ADMISSION]"],
  STAFF: ["[STAFF]"],
  ANNOUNCEMENTS: ["[ANNOUNCEMENT]"],
  EMERGENCY: ["[EMERGENCY]"],
};

export const NAMED_CATEGORY_TYPES: NotificationType[] = [
  "ABSENCE_ALERT",
  "STAFF_ABSENCE_ALERT",
  "PAYMENT_RECEIVED",
  "FEE_REMINDER",
  "GENERAL",
];

export function categoryOf(type: string, title = ""): NotificationCategory {
  if (type === "ABSENCE_ALERT") return "STUDENT_ATTENDANCE";
  if (type === "STAFF_ABSENCE_ALERT") {
    return title.startsWith("[STAFF]") ? "STAFF" : "TEACHER_ATTENDANCE";
  }
  if (type === "PAYMENT_RECEIVED" || type === "FEE_REMINDER") return "SCHOOL_FEES";
  if (type === "LIBRARY_DUE") return "OTHER";
  if (type === "GENERAL") {
    if (title.startsWith("[EXAM_PAYMENT]")) return "EXAM_PAYMENTS";
    if (title.startsWith("[EXAM_RESULT]")) return "EXAM_RESULTS";
    if (title.startsWith("[ADMISSION]")) return "ADMISSIONS";
    if (title.startsWith("[STAFF]")) return "STAFF";
    if (title.startsWith("[ANNOUNCEMENT]")) return "ANNOUNCEMENTS";
    if (title.startsWith("[EMERGENCY]")) return "EMERGENCY";
  }
  return "OTHER";
}


/** Remove internal routing markers before showing a notification title to a user. */
export function displayNotificationTitle(title: string): string {
  return title.replace(/^\\[(?:EXAM_PAYMENT|EXAM_RESULT|ADMISSION|STAFF|ANNOUNCEMENT|EMERGENCY)\\]\\s*/, "");
}

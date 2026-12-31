// Explicit destinations the voice agent may open. Every destination is
// checked against the same role-filtered navigation menu used by the sidebar.
export const VOICE_PAGES = {
  dashboard: "/dashboard",
  users: "/dashboard/users",
  parent_management: "/dashboard/parent-management",
  student_logins: "/dashboard/student-logins",
  classes: "/dashboard/classes",
  subjects: "/dashboard/subjects",
  work_hub: "/dashboard/work-hub",
  students: "/dashboard/students",
  staff: "/dashboard/staff",
  attendance: "/dashboard/attendance",
  fees: "/dashboard/fees",
  term_setup: "/dashboard/term-setup",
  exam_payments: "/dashboard/exam-payments",
  exams: "/dashboard/exams",
  academic_results: "/dashboard/academic-results",
  learning_hub: "/dashboard/learning-hub",
  notifications: "/dashboard/notifications",
  two_step: "/dashboard/two-step",
  change_password: "/dashboard/change-password",
  storage: "/dashboard/storage",
  settings: "/dashboard/settings",
} as const;

export type VoicePage = keyof typeof VOICE_PAGES;

export function resolveVoicePage(
  page: unknown,
  role: string,
  items: ReadonlyArray<{ href: string; roles: readonly string[] }>
): string | null {
  if (typeof page !== "string") return null;
  if (!Object.prototype.hasOwnProperty.call(VOICE_PAGES, page)) return null;
  const href = VOICE_PAGES[page as VoicePage];
  const allowed = items.some(
    (item) => item.href === href && item.roles.includes(role)
  );
  return allowed ? href : null;
}

// Pages the voice assistant may open, and the rule for who may open them.

export const VOICE_PAGES = {
  dashboard: "/dashboard",
  fees: "/dashboard/fees",
  materials: "/dashboard/materials",
  users: "/dashboard/users",
  attendance: "/dashboard/attendance",
  exams: "/dashboard/exams",
} as const;

export type VoicePage = keyof typeof VOICE_PAGES;

// Returns the address to open, or null when the page is unknown or this role
// does not have it in its own menu. It reuses the app's menu rules (the same
// list the sidebar uses) so voice can never open more than a click could.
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

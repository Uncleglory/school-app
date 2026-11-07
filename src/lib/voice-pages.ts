import type { Role } from "@prisma/client";

// The pages the voice assistant may open on the person's screen (the agent's
// `open_page` tool lists exactly these names).
//
// The roles below mirror the menu in src/config/navigation.ts. The sign-in
// middleware (src/auth.config.ts) is what really blocks a page; this list only
// lets the assistant say "you can't open that" instead of bouncing the person
// to another page without explanation.
const VOICE_PAGES = {
  dashboard: {
    href: "/dashboard",
    label: "the dashboard",
    roles: ["ADMIN", "MANAGER", "TEACHER", "LIBRARIAN", "ACCOUNTANT", "STAFF", "REGISTRAR"],
  },
  fees: {
    href: "/dashboard/fees",
    label: "the fees page",
    roles: ["ADMIN", "ACCOUNTANT"],
  },
  materials: {
    href: "/dashboard/materials",
    label: "the materials page",
    roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "PARENT"],
  },
  users: {
    href: "/dashboard/users",
    label: "the users page",
    roles: ["ADMIN"],
  },
  attendance: {
    href: "/dashboard/attendance",
    label: "the attendance page",
    roles: ["ADMIN", "MANAGER", "TEACHER", "REGISTRAR"],
  },
  exams: {
    href: "/dashboard/exams",
    label: "the exams page",
    roles: ["ADMIN", "MANAGER", "TEACHER"],
  },
} satisfies Record<string, { href: string; label: string; roles: Role[] }>;

export type VoicePageName = keyof typeof VOICE_PAGES;

export type VoicePageResult =
  | { ok: true; href: string; label: string }
  | { ok: false; message: string };

export function resolveVoicePage(page: unknown, role: string): VoicePageResult {
  const name = typeof page === "string" ? page.trim().toLowerCase() : "";
  if (!Object.prototype.hasOwnProperty.call(VOICE_PAGES, name)) {
    return { ok: false, message: "I can't open that page." };
  }

  const entry = VOICE_PAGES[name as VoicePageName];
  if (!(entry.roles as readonly string[]).includes(role)) {
    return {
      ok: false,
      message: `Your account is not allowed to open ${entry.label}.`,
    };
  }

  return { ok: true, href: entry.href, label: entry.label };
}

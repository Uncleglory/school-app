import type { Role } from "@prisma/client";

// Who may use each voice command. Fee data follows the same rule as the
// dashboard: only the admin and the accountant.
//
// This file has no server-only imports, so the mic widget (browser code) and
// the /api/voice routes (server code) read the very same lists.
export const VOICE_FEE_ROLES: Role[] = ["ADMIN", "ACCOUNTANT"];
export const VOICE_ATTENDANCE_ROLES: Role[] = ["ADMIN", "MANAGER"];

// Anyone who can use at least one command may open the assistant. Each command
// still checks its own list on the server, so a role listed here can only do
// what that command allows.
export const VOICE_ASSISTANT_ROLES: Role[] = Array.from(
  new Set<Role>([...VOICE_FEE_ROLES, ...VOICE_ATTENDANCE_ROLES])
);

export function canUseVoiceAssistant(role: string | null | undefined) {
  return VOICE_ASSISTANT_ROLES.includes(role as Role);
}

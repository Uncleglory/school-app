import { NextResponse } from "next/server";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { verifyVoiceSession } from "@/lib/voice-agent-token";

// Who may use each voice command. Fee data follows the same rule as the
// dashboard: only the admin and the accountant.
export const VOICE_FEE_ROLES: Role[] = ["ADMIN", "ACCOUNTANT"];
export const VOICE_ATTENDANCE_ROLES: Role[] = ["ADMIN", "MANAGER"];

function fail(status: number, error: string) {
  return { error: NextResponse.json({ error }, { status }) };
}

// Every /api/voice route requires a short-lived, cryptographically signed
// session minted only after normal School Hub login. The token is bound to
// the user, expires after 30 minutes, and the current database role and active
// status are rechecked for every command. This avoids a second long-lived
// shared secret that would have to be copied into both ElevenLabs and Vercel.
export async function authorizeVoiceRequest(req: Request, allowed: Role[]) {
  const session = verifyVoiceSession(req.headers.get("x-voice-session") ?? "");
  if (!session) {
    return fail(401, "Your voice session has expired. Please reopen the assistant.");
  }

  // Use the role stored now, not the one saved in the token, so a changed role
  // or a deactivated account takes effect straight away.
  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) {
    return fail(403, "This account is not active.");
  }
  if (!allowed.includes(user.role)) {
    return fail(403, "Your role is not allowed to use this command.");
  }

  return { caller: { userId: user.id, role: user.role } };
}

// Today's date in Nigeria, shaped the same way the QR sign-in route does it so
// attendance rows line up.
export function lagosToday() {
  const parts = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value || "";
  const iso = `${get("year")}-${get("month")}-${get("day")}`;
  return { iso, date: new Date(`${iso}T00:00:00`) };
}

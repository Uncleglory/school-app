import crypto from "crypto";
import { NextResponse } from "next/server";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { verifyVoiceSession } from "@/lib/voice-agent-token";

// Who may use each voice command. Fee data follows the same rule as the
// dashboard: only the admin and the accountant.
export const VOICE_FEE_ROLES: Role[] = ["ADMIN", "ACCOUNTANT"];
export const VOICE_ATTENDANCE_ROLES: Role[] = ["ADMIN", "MANAGER"];

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function fail(status: number, error: string) {
  return { error: NextResponse.json({ error }, { status }) };
}

// Every /api/voice route calls this first. It needs BOTH:
//  1. the shared key the ElevenLabs agent sends (x-voice-agent-key), and
//  2. a valid, unexpired voice session for a logged-in user (x-voice-session)
//     whose current role is allowed for that command.
export async function authorizeVoiceRequest(req: Request, allowed: Role[]) {
  const expectedKey = process.env.VOICE_AGENT_API_KEY;
  if (!expectedKey || expectedKey.length < 24) {
    return fail(503, "The voice assistant is not set up yet.");
  }

  const givenKey = req.headers.get("x-voice-agent-key") ?? "";
  if (!givenKey || !safeEqual(givenKey, expectedKey)) {
    return fail(401, "Not allowed.");
  }

  const session = verifyVoiceSession(req.headers.get("x-voice-session") ?? "");
  if (!session) {
    return fail(401, "Your voice session has expired. Please reopen the assistant.");
  }

  // Use the role stored now, not the one in the token, so a changed role or a
  // deactivated account takes effect straight away.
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

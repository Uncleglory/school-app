import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  authorizeVoiceRequest,
  lagosToday,
  VOICE_ATTENDANCE_ROLES,
} from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_ATTENDANCE_ROLES);
  if ("error" in gate) return gate.error;

  const today = lagosToday();

  const staff = await db.staff.findMany({
    where: { user: { isActive: true } },
    select: {
      user: { select: { firstName: true, lastName: true } },
      attendance: {
        where: { date: today.date },
        select: { status: true, checkIn: true },
        take: 1,
      },
    },
    orderBy: { user: { firstName: "asc" } },
  });

  const timeLabel = (value: Date | null) =>
    value
      ? new Intl.DateTimeFormat("en-NG", {
          timeZone: "Africa/Lagos",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        }).format(value)
      : null;

  const signedIn: { name: string; status: string; time: string | null }[] = [];
  const notYet: string[] = [];
  const counts: Record<string, number> = {};

  for (const member of staff) {
    const name = `${member.user.firstName} ${member.user.lastName}`.trim();
    const record = member.attendance[0];
    if (!record) {
      notYet.push(name);
      continue;
    }
    counts[record.status] = (counts[record.status] ?? 0) + 1;
    signedIn.push({
      name,
      status: record.status,
      time: timeLabel(record.checkIn),
    });
  }

  return NextResponse.json({
    date: today.iso,
    totalStaff: staff.length,
    signedInCount: signedIn.length,
    notSignedInCount: notYet.length,
    countsByStatus: counts,
    signedIn,
    notSignedIn: notYet,
    message:
      "Give the counts first, then offer to read the names of those not yet signed in.",
  });
}

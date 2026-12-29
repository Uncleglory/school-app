import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  authorizeVoiceRequest,
  lagosToday,
  VOICE_ATTENDANCE_ROLES,
} from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

// Read-only executive snapshot. No student names, contacts or financial
// records are returned by this endpoint.
export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_ATTENDANCE_ROLES);
  if ("error" in gate) return gate.error;

  const today = lagosToday();
  const [activeTerm, activeStudents, activeStaff, classes, subjects, materials, libraryItems, present, absent, late] =
    await Promise.all([
      db.term.findFirst({
        where: { isActive: true },
        select: { id: true, name: true, academicYear: { select: { name: true } } },
      }),
      db.student.count({ where: { status: "ACTIVE" } }),
      db.staff.count({ where: { user: { isActive: true } } }),
      db.class.count(),
      db.subject.count(),
      db.teachingMaterial.count(),
      db.libraryItem.count(),
      db.studentAttendance.count({ where: { date: today.date, status: "PRESENT" } }),
      db.studentAttendance.count({ where: { date: today.date, status: "ABSENT" } }),
      db.studentAttendance.count({ where: { date: today.date, status: "LATE" } }),
    ]);

  const publishedExams = activeTerm
    ? await db.exam.count({ where: { termId: activeTerm.id, isPublished: true } })
    : 0;

  return NextResponse.json({
    date: today.iso,
    academicYear: activeTerm?.academicYear.name ?? null,
    activeTerm: activeTerm?.name ?? null,
    counts: {
      activeStudents,
      activeStaff,
      classes,
      subjects,
      teachingMaterials: materials,
      libraryItems,
      publishedExams,
    },
    studentAttendanceToday: {
      present,
      absent,
      late,
      totalMarked: present + absent + late,
    },
    readOnly: true,
    message:
      "This is a read-only school overview. Attendance totals count only records marked PRESENT, ABSENT or LATE; unmarked students are not included.",
  });
}

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getClassesForAttendanceUser, getStudentsForAttendance, getStaffForAttendance } from "@/server/actions/attendance";
import { AttendanceClient } from "@/components/attendance/attendance-client";

interface PageProps {
  searchParams: Promise<{ tab?: string; date?: string; classId?: string }>;
}

export default async function AttendancePage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const params = await searchParams;
  const isAdmin = ["ADMIN", "MANAGER", "REGISTRAR"].includes(session.user.role);
  const tab = params.tab === "staff" && isAdmin ? "staff" : "students";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date || "")
    ? params.date!
    : new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  const classId = params.classId || undefined;

  const [classes, students, staff] = await Promise.all([
    getClassesForAttendanceUser(),
    tab === "students" ? getStudentsForAttendance(classId, date) : Promise.resolve([]),
    tab === "staff" ? getStaffForAttendance(date) : Promise.resolve([]),
  ]);

  return (
    <AttendanceClient
      tab={tab}
      date={date}
      classId={classId}
      classes={classes}
      students={students}
      staff={staff}
      userRole={session.user.role}
    />
  );
}

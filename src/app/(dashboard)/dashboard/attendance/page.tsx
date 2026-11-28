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
  const requestedDate = params.date || "";
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? new Date(requestedDate + "T00:00:00Z") : null;
  const isValidDate = !!parsedDate && !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === requestedDate;
  const date = isValidDate ? requestedDate : new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  const classId = params.classId || undefined;

  let loaded;
  try {
    loaded = await Promise.all([
      getClassesForAttendanceUser(),
      tab === "students" ? getStudentsForAttendance(classId, date) : Promise.resolve([]),
      tab === "staff" ? getStaffForAttendance(date) : Promise.resolve([]),
    ]);
  } catch (err) {
    // A teacher opened a class that is not theirs (old link or bookmark): show their own classes instead of a crash.
    if (err instanceof Error && err.message === "You can only view your own class") {
      redirect("/dashboard/attendance");
    }
    throw err;
  }
  const [classes, students, staff] = loaded;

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

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getStudentLoginOverview } from "@/server/actions/student-logins";
import { StudentAccessHubClient } from "@/components/student-logins/student-access-hub-client";

interface PageProps { searchParams: Promise<{ tab?: string }> }

export default async function StudentAccessPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const role = session.user.role;
  const canManageLogins = ["ADMIN", "MANAGER"].includes(role);
  const canViewCards = ["ADMIN", "MANAGER", "REGISTRAR"].includes(role);
  if (!canManageLogins && !canViewCards) redirect("/dashboard");

  const params = await searchParams;
  const initialTab = params.tab === "id-cards" || !canManageLogins ? "id-cards" : "logins";
  const [classes, students] = await Promise.all([
    canManageLogins ? getStudentLoginOverview() : Promise.resolve([]),
    canViewCards ? db.student.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ class: { name: "asc" } }, { lastName: "asc" }, { firstName: "asc" }],
      select: {
        id: true, admissionNo: true, firstName: true, lastName: true, otherName: true,
        photoUrl: true, class: { select: { name: true } }, userId: true,
      },
    }) : Promise.resolve([]),
  ]);

  const cardStudents = students.map((s) => ({
    id: s.id, admissionNo: s.admissionNo, firstName: s.firstName, lastName: s.lastName,
    otherName: s.otherName, photoUrl: s.photoUrl, className: s.class?.name || "Class not assigned",
    hasLogin: Boolean(s.userId),
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Student Login & ID</h1>
        <p className="text-muted-foreground">
          Manage student sign-in accounts and prepare student identity cards from one workspace.
        </p>
      </div>
      <StudentAccessHubClient
        classes={classes}
        students={cardStudents}
        canManageLogins={canManageLogins}
        initialTab={initialTab}
        school={{
          name: "GLORY SCHOOLS",
          motto: "To God Be The Glory",
          address: "Oba Olaosebikan Street, Okuku, Osun State.",
          logoUrl: "",
        }}
      />
    </div>
  );
}

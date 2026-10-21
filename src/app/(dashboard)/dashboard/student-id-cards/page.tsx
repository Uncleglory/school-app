import { auth } from "@/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { StudentIdCardsClient } from "@/components/student-id-cards/student-id-cards-client";

export default async function StudentIdCardsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");
  const [students, settings] = await Promise.all([
    db.student.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ class: { name: "asc" } }, { lastName: "asc" }, { firstName: "asc" }],
      select: {
        id: true, admissionNo: true, firstName: true, lastName: true, otherName: true,
        photoUrl: true, class: { select: { name: true } }, userId: true,
      },
    }),
    db.schoolSettings.findFirst({ orderBy: { updatedAt: "desc" } }),
  ]);
  const data = students.map((s) => ({
    id: s.id, admissionNo: s.admissionNo, firstName: s.firstName, lastName: s.lastName,
    otherName: s.otherName, photoUrl: s.photoUrl, className: s.class?.name || "Class not assigned",
    hasLogin: Boolean(s.userId),
  }));
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Student ID Cards</h1>
        <p className="text-muted-foreground">Upload the existing student-login CSV from your computer to match temporary passwords to admission numbers. The file is read in this browser and is not uploaded to the school app.</p>
      </div>
      <StudentIdCardsClient students={data} school={{
        name: settings?.name || "GLORY SCHOOLS",
        motto: settings?.motto || "To God Be the Glory",
        address: settings?.address || "Oba Olaosebikan Street, Okuku, Osun State",
        logoUrl: settings?.logoUrl || "",
      }} />
    </div>
  );
}

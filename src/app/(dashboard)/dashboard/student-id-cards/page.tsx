import { auth } from "@/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { StudentIdCardsClient } from "@/components/student-id-cards/student-id-cards-client";

export default async function StudentIdCardsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "REGISTRAR"].includes(session.user.role)) redirect("/dashboard");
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
        <p className="text-muted-foreground">
          Print navy-and-gold student identity cards (front and back). Upload a student-logins CSV to show temporary PINs on the front.
        </p>
      </div>
      <StudentIdCardsClient students={data} school={{
        name: settings?.name || "GLORY SCHOOLS",
        motto: settings?.motto || "To God Be The Glory",
        address: settings?.address || "Oba Olaosebikan Street, Okuku, Osun State.",
        logoUrl: settings?.logoUrl || "",
        phone: settings?.phone || undefined,
        email: settings?.email || undefined,
      }} />
    </div>
  );
}

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getStudents } from "@/server/actions/students";
import { getClasses } from "@/server/actions/attendance";
import { StudentsClient } from "@/components/students/students-client";

interface PageProps {
  searchParams: Promise<{ classId?: string }>;
}

export default async function StudentsPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const params = await searchParams;
  const [students, classes] = await Promise.all([getStudents(), getClasses()]);
  const initialClassId = params.classId && classes.some((item) => item.id === params.classId)
    ? params.classId
    : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Students</h1>
        <p className="text-muted-foreground">Manage student records, classes and status.</p>
      </div>
      <StudentsClient
        students={JSON.parse(JSON.stringify(students))}
        classes={classes}
        userRole={session.user.role}
        initialClassId={initialClassId}
      />
    </div>
  );
}

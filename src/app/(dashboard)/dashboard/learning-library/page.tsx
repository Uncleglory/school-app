import { auth } from "@/auth";
import { redirect } from "next/navigation";
import {
  getLearningLibraryBrowseData,
  getLearningLibraryClasses,
} from "@/server/actions/learning-library";
import { getSubjects } from "@/server/actions/exams";
import { LearningLibraryClient } from "@/components/learning-library/learning-library-client";

export default async function LearningLibraryPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const isAdmin = session.user.role === "ADMIN";
  const [initialBrowseData, classes, subjects] = await Promise.all([
    getLearningLibraryBrowseData({}),
    getLearningLibraryClasses(),
    isAdmin ? getSubjects() : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">GLORY SCHOOLS Digital Library</h1>
        <p className="text-muted-foreground">
          Browse materials for every class. Choose a class, then filter by videos,
          e-books, textbooks or other learning resources. Only the administrator
          can add, edit or delete library materials.
        </p>
      </div>
      <LearningLibraryClient
        initialBrowseData={JSON.parse(JSON.stringify(initialBrowseData))}
        classes={classes.map((c) => ({ id: c.id, name: c.name }))}
        subjects={subjects.map((s) => ({ id: s.id, name: s.name }))}
        userRole={session.user.role}
        studentClass={initialBrowseData.studentClass}
      />
    </div>
  );
}

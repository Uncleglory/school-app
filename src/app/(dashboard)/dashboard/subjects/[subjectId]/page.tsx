import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getSubjectHub } from "@/server/actions/subject-hub";
import { SubjectHubClient } from "@/components/subjects/subject-hub-client";

export default async function SubjectHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ subjectId: string }>;
  searchParams: Promise<{ class?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  const { subjectId } = await params;
  const { class: classId } = await searchParams;

  let data;
  try {
    data = await getSubjectHub(subjectId);
  } catch {
    redirect(session.user.role === "TEACHER" ? "/dashboard/my-subjects" : "/dashboard/subjects");
  }
  if (!data) redirect("/dashboard/subjects");

  return <SubjectHubClient data={JSON.parse(JSON.stringify(data))} initialClassId={classId} />;
}

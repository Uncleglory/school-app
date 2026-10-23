import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getWorkHub } from "@/server/actions/work-hub";
import { WorkHubClient } from "@/components/work-hub/work-hub-client";

export const dynamic = "force-dynamic";

export default async function WorkHubPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");

  const data = await getWorkHub();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Work Hub</h1>
        <p className="text-muted-foreground">
          One place for what needs doing: tasks, the projects they belong to, and the routines that repeat.
        </p>
      </div>
      <WorkHubClient {...data} />
    </div>
  );
}

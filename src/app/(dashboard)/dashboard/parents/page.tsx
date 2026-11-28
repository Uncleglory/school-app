import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getParentDirectory } from "@/server/actions/parent-directory";
import { ParentManagementClient } from "@/components/parents/parent-management-client";

export default async function ParentsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "REGISTRAR"].includes(session.user.role)) redirect("/dashboard");

  const families = await getParentDirectory();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Parent Management</h1>
        <p className="text-muted-foreground">A searchable register of parent contacts, linked children and parent login status.</p>
      </div>
      <ParentManagementClient families={families} />
    </div>
  );
}

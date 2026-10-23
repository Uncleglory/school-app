import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getParentLoginOverview } from "@/server/actions/parent-logins";
import { ParentLoginsClient } from "@/components/parent-logins/parent-logins-client";

export default async function ParentLoginsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");

  const overview = await getParentLoginOverview();

  return (
    <div className="space-y-6">
      <div className="rc-screen-only">
        <h1 className="text-2xl font-bold tracking-tight">Parent Logins</h1>
        <p className="text-muted-foreground">
          Give each parent a login so they can see their children&apos;s fees, attendance and school notices. Parents sign
          in with the phone number saved on the child&apos;s record.
        </p>
      </div>
      <ParentLoginsClient overview={overview} />
    </div>
  );
}

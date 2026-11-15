import { auth } from "@/auth";
import { redirect } from "next/navigation";
import CliTokenPanel from "@/components/cli/cli-token-panel";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = new Set(["ADMIN", "MANAGER", "REGISTRAR", "ACCOUNTANT", "LIBRARIAN"]);

export default async function CliAccessPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.mustChangePassword) redirect("/dashboard/change-password");

  const role = (session.user as { role?: string }).role;
  if (!role || !ALLOWED_ROLES.has(role)) redirect("/dashboard");

  return <CliTokenPanel role={role} />;
}

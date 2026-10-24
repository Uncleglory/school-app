import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getTermSetup } from "@/server/actions/term-setup";
import { TermSetupClient } from "@/components/term-setup/term-setup-client";

export const dynamic = "force-dynamic";

export default async function TermSetupPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const data = await getTermSetup();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Start of Term</h1>
        <p className="text-muted-foreground">
          Set up a new term in order: dates, fees, then invoices. Nothing is billed until you review and confirm.
        </p>
      </div>
      <TermSetupClient data={data} />
    </div>
  );
}

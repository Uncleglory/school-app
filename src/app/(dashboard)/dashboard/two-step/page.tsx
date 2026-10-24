import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getTwoStepStatus } from "@/server/actions/two-step";
import { TwoStepClient } from "@/components/two-step/two-step-client";

export const dynamic = "force-dynamic";

export default async function TwoStepPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");

  const status = await getTwoStepStatus();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Two-Step Login</h1>
        <p className="text-muted-foreground">
          An extra lock on your account. After your password, the app asks for a 6-digit code from an authenticator app
          on your phone.
        </p>
      </div>
      <TwoStepClient {...status} />
    </div>
  );
}

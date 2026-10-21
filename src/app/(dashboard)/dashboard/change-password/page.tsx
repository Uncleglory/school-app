import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/auth/change-password-form";

export default async function ChangePasswordPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  return (
    <main className="mx-auto max-w-xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Change your password</h1>
        <p className="mt-2 text-muted-foreground">
          For your security, change the temporary password before continuing to your student account.
          Choose a private password of at least 8 characters.
        </p>
      </div>
      <ChangePasswordForm />
    </main>
  );
}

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
          {session.user.mustChangePassword
            ? "For your security, change the temporary password before continuing. "
            : "Enter your current password, then choose a new one. "}
          Choose a private password of at least 8 characters. You will be signed out and can sign in again with the new password.
        </p>
      </div>
      <ChangePasswordForm />
    </main>
  );
}

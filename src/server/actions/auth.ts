"use server";

import { signIn } from "@/auth";
import { LoginSchema } from "@/lib/schemas";
import { AuthError } from "next-auth";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { findLoginUser, minutesLocked } from "@/lib/login-lock";
import { revalidatePath } from "next/cache";

export type LoginState = { error?: string; success?: boolean };

export async function loginAction(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const validated = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!validated.success) return { error: "Please check your login details and try again" };

  try {
    const existing = await findLoginUser(validated.data.email);
    const wait = minutesLocked(existing?.lockedUntil);
    if (wait > 0) {
      return { error: `Too many wrong password attempts. This account is paused for about ${wait} minute${wait === 1 ? "" : "s"}. Please wait and try again, or ask the school admin to help.` };
    }
  } catch (error) {
    console.error("[login] lock check failed", error);
  }

  try {
    await signIn("credentials", {
      email: validated.data.email,
      password: validated.data.password,
      redirectTo: "/dashboard",
    });
    return { success: true };
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin") return { error: "Wrong email/admission number or password. Please check and try again." };
      if (error.type === "CallbackRouteError") {
        console.error("[login] system error during sign-in", error.cause);
        return { error: "The school system is having a problem right now. Please try again in a few minutes, and tell the school admin if it continues." };
      }
      console.error("[login] unexpected auth error", error.type);
      return { error: "Something went wrong. Please try again." };
    }
    throw error;
  }
}

export async function logoutAction() {
  const { signOut } = await import("@/auth");
  await signOut({ redirectTo: "/login" });
}

export async function changePasswordAction(formData: FormData): Promise<{ success: true }> {
  const { auth } = await import("@/auth");
  const session = await auth();
  if (!session?.user?.id) throw new Error("Please sign in again.");
  const currentPassword = String(formData.get("currentPassword") || "");
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");
  if (newPassword.length < 8) throw new Error("Your new password must be at least 8 characters.");
  if (newPassword !== confirmPassword) throw new Error("The new passwords do not match.");
  if (currentPassword === newPassword) throw new Error("Choose a new password different from your temporary password.");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, passwordHash: true },
  });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new Error("Your current password is incorrect.");
  }

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false },
  });
  revalidatePath("/dashboard");
  return { success: true };
}

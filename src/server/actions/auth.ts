"use server";

import { auth, signIn, signOut } from "@/auth";
import { LoginSchema } from "@/lib/schemas";
import { AuthError } from "next-auth";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { findLoginUser, minutesLocked } from "@/lib/login-lock";
import { revalidatePath } from "next/cache";

export type LoginState = { error?: string; success?: boolean; needCode?: boolean };

export type ChangePasswordState = {
  success?: boolean;
  error?: string;
};

export async function loginAction(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const validated = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!validated.success)
    return { error: "Please check your login details and try again" };

  const code = String(formData.get("code") || "").trim();
  let twoStep = false;

  try {
    const existing = await findLoginUser(validated.data.email);
    const wait = minutesLocked(existing?.lockedUntil);
    if (wait > 0) {
      return {
        error: `Too many wrong password attempts. This account is paused for about ${wait} minute${wait === 1 ? "" : "s"}. Please wait and try again, or ask the school admin to help.`,
      };
    }
    twoStep = Boolean(existing?.totpEnabled);
    // Password right but no code yet: ask for the code (the real check is done inside the sign-in itself).
    if (existing?.totpEnabled && !code && (await bcrypt.compare(validated.data.password, existing.passwordHash))) {
      return { needCode: true };
    }
  } catch (error) {
    console.error("[login] lock check failed", error);
  }

  try {
    await signIn("credentials", {
      email: validated.data.email,
      password: validated.data.password,
      code,
      redirectTo: "/dashboard",
    });
    return { success: true };
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin" && twoStep && code)
        return {
          needCode: true,
          error:
            "That did not work. Check your password and the code. The code changes every 30 seconds, and your phone's time must be set to automatic. You can also use a recovery code.",
        };
      if (error.type === "CredentialsSignin")
        return {
          error:
            "Wrong email/admission number or password. Please check and try again.",
        };
      if (error.type === "CallbackRouteError") {
        console.error("[login] system error during sign-in", error.cause);
        return {
          error:
            "The school system is having a problem right now. Please try again in a few minutes, and tell the school admin if it continues.",
        };
      }
      console.error("[login] unexpected auth error", error.type);
      return { error: "Something went wrong. Please try again." };
    }
    throw error;
  }
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}

// Used right after a successful password change: ends the session on the
// server (reliable) and sends the person to the login page.
export async function logoutAfterPasswordChange() {
  await signOut({ redirectTo: "/login?passwordChanged=1" });
}

export async function changePasswordAction(
  formData: FormData,
): Promise<ChangePasswordState> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { error: "Please sign in again." };
    }

    const currentPassword = String(formData.get("currentPassword") || "");
    const newPassword = String(formData.get("newPassword") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    if (newPassword.length < 8) {
      return { error: "Your new password must be at least 8 characters." };
    }
    if (newPassword !== confirmPassword) {
      return { error: "The new passwords do not match." };
    }
    if (currentPassword === newPassword) {
      return {
        error: "Choose a new password different from your current one.",
      };
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, passwordHash: true },
    });

    if (
      !user ||
      !(await bcrypt.compare(currentPassword, user.passwordHash))
    ) {
      return { error: "Your current password is incorrect." };
    }

    await db.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(newPassword, 12),
        mustChangePassword: false,
      },
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("[change-password] failed", error);
    return {
      error:
        "Could not change the password right now. Please try again in a moment.",
    };
  }
}

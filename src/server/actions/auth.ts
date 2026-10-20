"use server";

import { signIn, signOut } from "@/auth";
import { LoginSchema } from "@/lib/schemas";
import { AuthError } from "next-auth";

export type LoginState = {
  error?: string;
  success?: boolean;
};

export async function loginAction(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const validated = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!validated.success) {
    return { error: "Please check your login details and try again" };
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
      switch (error.type) {
        case "CredentialsSignin":
          return {
            error:
              "Wrong email/admission number or password. Please check and try again.",
          };
        case "CallbackRouteError":
          // The login itself crashed (for example the database could not be
          // reached). This is NOT the user's fault, so say so clearly.
          console.error("[login] system error during sign-in", error.cause);
          return {
            error:
              "The school system is having a problem right now. Your password is probably fine. Please try again in a few minutes, and tell the school admin if it keeps happening.",
          };
        default:
          console.error("[login] unexpected auth error", error.type);
          return { error: "Something went wrong. Please try again." };
      }
    }
    throw error; // Next.js redirect throws
  }
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}

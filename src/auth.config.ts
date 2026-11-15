import type { NextAuthConfig } from "next-auth";

const RESTRICTED_ROLES = ["STUDENT", "PARENT"];
const RESTRICTED_ALLOWED_PREFIXES = [
  "/dashboard/my-children",
  "/dashboard/my-results",
  "/dashboard/materials",
  "/dashboard/learning-library",
  "/dashboard/notifications",
  "/dashboard/change-password",
];

// The Registrar may only reach these pages (no fees, users, staff records, etc.)
const REGISTRAR_ALLOWED_PREFIXES = [
  "/dashboard/students",
  "/dashboard/student-id-cards",
  "/dashboard/learning-library",
  "/dashboard/classes",
  "/dashboard/attendance",
  "/dashboard/notifications",
  "/dashboard/change-password",
];

const MANAGER_BLOCKED_PREFIXES = [
  "/dashboard/fees",
  "/dashboard/reset-fees",
  "/dashboard/users",
];

function isUnder(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = (user as any).role;
        if (typeof user.id === "string") token.id = user.id;
        token.mustChangePassword = Boolean((user as any).mustChangePassword);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).id = token.id;
        (session.user as any).mustChangePassword = Boolean(token.mustChangePassword);
      }
      return session;
    },
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = Boolean(auth?.user);
      const role = (auth?.user as any)?.role as string | undefined;
      const mustChangePassword = Boolean((auth?.user as any)?.mustChangePassword);
      const pathname = nextUrl.pathname;
      const isDashboard = pathname.startsWith("/dashboard");
      const isLogin = pathname.startsWith("/login");
      const isChangePassword = pathname === "/dashboard/change-password";

      if (isDashboard) {
        if (!isLoggedIn) return false;
        if (mustChangePassword && !isChangePassword) {
          return Response.redirect(new URL("/dashboard/change-password", nextUrl));
        }
        if (isChangePassword) return true;
        if (role && RESTRICTED_ROLES.includes(role) &&
          !RESTRICTED_ALLOWED_PREFIXES.some((prefix) => isUnder(pathname, prefix))) {
          return Response.redirect(new URL(role === "PARENT" ? "/dashboard/my-children" : "/dashboard/my-results", nextUrl));
        }
        if (role === "REGISTRAR" && pathname !== "/dashboard" &&
          !REGISTRAR_ALLOWED_PREFIXES.some((prefix) => isUnder(pathname, prefix))) {
          return Response.redirect(new URL("/dashboard", nextUrl));
        }
        if (role === "MANAGER" &&
          MANAGER_BLOCKED_PREFIXES.some((prefix) => isUnder(pathname, prefix))) {
          return Response.redirect(new URL("/dashboard", nextUrl));
        }
        return true;
      }
      if (isLogin && isLoggedIn) {
        return Response.redirect(new URL(
          mustChangePassword ? "/dashboard/change-password" : "/dashboard",
          nextUrl,
        ));
      }
      return true;
    },
  },
  providers: [],
} satisfies NextAuthConfig;

import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { authConfig } from "./auth.config";
import { LoginSchema } from "@/lib/schemas";
import { findLoginUser, minutesLocked, recordFailedLogin } from "@/lib/login-lock";
import { checkSecondFactor } from "@/lib/two-step";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      async authorize(credentials) {
        const parsed = LoginSchema.safeParse(credentials);
        if (!parsed.success) return null;
        const { email: identifier, password } = parsed.data;
        const user = await findLoginUser(identifier);
        if (!user || !user.isActive) return null;
        if (minutesLocked(user.lockedUntil) > 0) return null;
        const matches = await bcrypt.compare(password, user.passwordHash);
        if (!matches) {
          await recordFailedLogin(user.id);
          return null;
        }
        // Two-step login: with it switched on, a password alone is never enough.
        if (user.totpEnabled) {
          const code = typeof credentials?.code === "string" ? credentials.code : "";
          if (!(await checkSecondFactor(user, code))) {
            await recordFailedLogin(user.id);
            return null;
          }
        }
        try {
          await db.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
          });
        } catch (error) {
          console.error("[login] could not save last login time", error);
        }
        return {
          id: user.id,
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
          image: user.avatarUrl,
          role: user.role,
          mustChangePassword: user.mustChangePassword,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        if (typeof user.id === "string") token.id = user.id;
        token.mustChangePassword = user.mustChangePassword;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role as typeof session.user.role;
        session.user.id = token.id as string;
        session.user.mustChangePassword = Boolean(token.mustChangePassword);
      }
      return session;
    },
  },
});

import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { authConfig } from "./auth.config";
import { LoginSchema } from "@/lib/schemas";
import {
  findLoginUser,
  minutesLocked,
  recordFailedLogin,
} from "@/lib/login-lock";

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

        // Paused after too many wrong passwords: do not even check the password
        if (minutesLocked(user.lockedUntil) > 0) return null;

        const passwordsMatch = await bcrypt.compare(password, user.passwordHash);
        if (!passwordsMatch) {
          await recordFailedLogin(user.id);
          return null;
        }

        // Correct password: record the login and clear any wrong-password count.
        // This is only record-keeping, so if it fails it must never stop a
        // correct password from signing in.
        try {
          await db.user.update({
            where: { id: user.id },
            data: {
              lastLoginAt: new Date(),
              failedLoginCount: 0,
              lockedUntil: null,
            },
          });
        } catch (error) {
          console.error("[login] could not save last login time", error);
        }

        return {
          id: user.id,
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
          role: user.role,
          image: user.avatarUrl,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.role = token.role as any;
        session.user.id = token.id as string;
      }
      return session;
    },
  },
});

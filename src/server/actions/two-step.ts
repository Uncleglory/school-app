"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { decryptSecret, encryptSecret, generateSecret, otpauthUri, verifyTotp } from "@/lib/totp";
import { checkSecondFactor, makeRecoveryCodes } from "@/lib/two-step";
import { otpChannels } from "@/lib/otp";

async function requireUser() {
  const session = await auth();
  if (!session?.user?.id || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Two-step login is for the proprietor and the school manager");
  }
  return session;
}

export async function getTwoStepStatus() {
  const session = await requireUser();
  const u = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, phone: true, totpEnabled: true, recoveryCodes: true },
  });
  if (!u) throw new Error("Account not found");
  return { email: u.email, enabled: u.totpEnabled, recoveryLeft: u.recoveryCodes.length, channels: otpChannels(u) };
}

/** Step 1 of turning it on: make a key for the authenticator app. Nothing is switched on until a code is confirmed. */
export async function beginTwoStepSetup() {
  const session = await requireUser();
  const u = await db.user.findUnique({ where: { id: session.user.id }, select: { email: true, totpEnabled: true } });
  if (!u) throw new Error("Account not found");
  if (u.totpEnabled) throw new Error("Two-step login is already on");
  const secret = generateSecret();
  await db.user.update({ where: { id: session.user.id }, data: { totpSecret: encryptSecret(secret) } });
  return { secret, uri: otpauthUri(secret, u.email) };
}

/** Step 2: the person types the code their app shows. If it matches, two-step login is switched on. */
export async function confirmTwoStepSetup(code: string) {
  const session = await requireUser();
  const u = await db.user.findUnique({
    where: { id: session.user.id },
    select: { totpSecret: true, totpEnabled: true },
  });
  if (!u || u.totpEnabled || !u.totpSecret) throw new Error("Please start the setup again");
  const secret = decryptSecret(u.totpSecret);
  if (!secret) throw new Error("Please start the setup again");
  const step = verifyTotp(secret, (code || "").replace(/\s/g, ""));
  if (step === null) {
    throw new Error("That code is not right. Check that your phone's time is set to automatic, then type the new code.");
  }
  const { codes, hashes } = await makeRecoveryCodes();
  await db.user.update({
    where: { id: session.user.id },
    data: { totpEnabled: true, totpLastStep: step, recoveryCodes: hashes },
  });
  revalidatePath("/dashboard/two-step");
  return { recoveryCodes: codes };
}

/** Turning it off needs the password and a current code (or a recovery code). */
export async function disableTwoStep(data: { password: string; code: string }) {
  const session = await requireUser();
  const u = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, passwordHash: true, totpEnabled: true, totpSecret: true, totpLastStep: true, recoveryCodes: true },
  });
  if (!u || !u.totpEnabled) throw new Error("Two-step login is not on");
  if (!(await bcrypt.compare(data.password || "", u.passwordHash))) throw new Error("Your password is not right");
  if (!(await checkSecondFactor(u, data.code))) throw new Error("That code is not right or was already used");
  await db.user.update({
    where: { id: u.id },
    data: { totpEnabled: false, totpSecret: null, totpLastStep: null, recoveryCodes: [] },
  });
  revalidatePath("/dashboard/two-step");
  return { ok: true };
}

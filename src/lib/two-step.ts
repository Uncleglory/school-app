import bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import { db } from "@/lib/db";
import { decryptSecret, verifyTotp } from "@/lib/totp";
import { hashOtp, sameHash } from "@/lib/otp";

const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function normalizeRecovery(input: string) {
  return input.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Eight one-time recovery codes like "k4m9x-p2q7w". Only their hashes are stored. */
export async function makeRecoveryCodes() {
  const codes: string[] = [];
  for (let i = 0; i < 8; i++) {
    let c = "";
    for (let j = 0; j < 10; j++) c += RECOVERY_ALPHABET[randomInt(0, RECOVERY_ALPHABET.length)];
    codes.push(`${c.slice(0, 5)}-${c.slice(5)}`);
  }
  const hashes = await Promise.all(codes.map((c) => bcrypt.hash(normalizeRecovery(c), 10)));
  return { codes, hashes };
}

type FactorUser = {
  id: string;
  totpSecret: string | null;
  totpLastStep: number | null;
  recoveryCodes: string[];
  otpHash?: string | null;
  otpExpires?: Date | null;
};

/**
 * Checks the second step of a sign-in: a 6-digit authenticator code (each code works once) or an unused recovery
 * code (used up when accepted). Returns true only when the code is good.
 */
export async function checkSecondFactor(user: FactorUser, raw: string | undefined | null): Promise<boolean> {
  const code = (raw ?? "").trim();
  if (!code) return false;

  const digits = code.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    // A code sent by SMS or email: valid once, for a few minutes.
    if (user.otpHash && user.otpExpires && user.otpExpires.getTime() > Date.now()) {
      const h = hashOtp(user.id, digits);
      if (sameHash(h, user.otpHash)) {
        const res = await db.user.updateMany({
          where: { id: user.id, otpHash: user.otpHash },
          data: { otpHash: null, otpExpires: null },
        });
        if (res.count === 1) return true;
      }
    }
    const secret = user.totpSecret ? decryptSecret(user.totpSecret) : null;
    if (!secret) return false;
    const step = verifyTotp(secret, digits);
    if (step === null) return false;
    // A code can only be used once: the step must be newer than the last one accepted.
    const res = await db.user.updateMany({
      where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step },
    });
    return res.count === 1;
  }

  const normalized = normalizeRecovery(code);
  if (normalized.length !== 10) return false;
  for (const hash of user.recoveryCodes) {
    if (await bcrypt.compare(normalized, hash)) {
      const res = await db.user.updateMany({
        where: { id: user.id, recoveryCodes: { has: hash } },
        data: { recoveryCodes: user.recoveryCodes.filter((h) => h !== hash) },
      });
      return res.count === 1;
    }
  }
  return false;
}

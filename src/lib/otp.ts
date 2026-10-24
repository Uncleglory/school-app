import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { normalizeNgPhone, sendEmail, sendSms } from "@/lib/notify";

export const OTP_MINUTES = 10;
export const OTP_RESEND_SECONDS = 60;

export function hashOtp(userId: string, code: string) {
  const key = process.env.AUTH_SECRET || "";
  return createHmac("sha256", key).update(`${userId}:${code}`).digest("hex");
}

export function sameHash(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

type OtpUser = { id: string; email: string; phone: string | null };

export function otpChannels(user: OtpUser) {
  const phone = normalizeNgPhone(user.phone);
  const emailOk = user.email.includes("@") && !user.email.endsWith(".local");
  return {
    sms: phone ? `${phone.slice(0, 7)}***${phone.slice(-3)}` : undefined,
    email: emailOk ? `${user.email.slice(0, 2)}***@${user.email.split("@")[1]}` : undefined,
  };
}

/** Makes a fresh 6-digit code, stores only its hash, and sends it. Returns an error message or null. */
export async function sendOtp(user: OtpUser, channel: "sms" | "email"): Promise<string | null> {
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const text = `Glory Schools sign-in code: ${code}. It works once and expires in ${OTP_MINUTES} minutes. Never share it.`;

  let ok = false;
  if (channel === "sms") {
    const phone = normalizeNgPhone(user.phone);
    if (!phone) return "No valid phone number is saved on this account.";
    ok = (await sendSms({ to: phone, message: text })).ok === true;
  } else {
    if (!otpChannels(user).email) return "No email address is saved on this account.";
    ok = (
      await sendEmail({
        to: user.email,
        subject: "Your Glory Schools sign-in code",
        html: `<p>${text}</p>`,
        text,
      })
    ).ok === true;
  }
  if (!ok) {
    return channel === "sms"
      ? "The text message could not be sent right now. Try email, or use your authenticator app or a recovery code."
      : "The email could not be sent right now. Try SMS, or use your authenticator app or a recovery code.";
  }

  await db.user.update({
    where: { id: user.id },
    data: {
      otpHash: hashOtp(user.id, code),
      otpExpires: new Date(Date.now() + OTP_MINUTES * 60000),
      otpSentAt: new Date(),
    },
  });
  return null;
}

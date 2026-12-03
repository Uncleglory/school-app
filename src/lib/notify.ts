/**
 * Notification delivery layer
 * - Email: Gmail (GMAIL_USER + GMAIL_APP_PASSWORD) first, Resend as fallback
 * - SMS: Africa's Talking or Twilio (optional – enable via env)
 *
 * In-app Notification records are always created by the calling actions.
 * This module only handles external delivery (email / SMS).
 */

import { Resend } from "resend";
import nodemailer from "nodemailer";
import { getTermiiConfig, sendTermiiSms, sendTermiiBulkSms } from "@/lib/termii-sms";
import { estimateSmsSegments, reserveSmsBudget } from "@/lib/sms-budget";
import { recordNotificationDelivery } from "@/lib/notification-delivery-log";
import { db } from "@/lib/db";

function estimateSmsSegments(message: string): number {
  const unicode = /[^\u0000-\u007F]/.test(message);
  const singleLimit = unicode ? 70 : 160;
  const multipartLimit = unicode ? 67 : 153;
  return message.length <= singleLimit ? 1 : Math.ceil(message.length / multipartLimit);
}

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

const FROM_EMAIL =
  process.env.EMAIL_FROM || "School App <onboarding@resend.dev>";

// Gmail sending (no domain needed). Used first when GMAIL_USER and
// GMAIL_APP_PASSWORD are set in Vercel; Resend is the fallback.
// Gmail always sends "from" the signed-in Gmail address.
const GMAIL_USER = process.env.GMAIL_USER?.trim();
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
const gmail =
  GMAIL_USER && GMAIL_APP_PASSWORD
    ? nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
      })
    : null;
const GMAIL_FROM = `${process.env.SCHOOL_NAME || "Glory Schools"} <${GMAIL_USER}>`;

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "http://localhost:3000";

async function channelEnabled(userId: string | undefined, category: string | undefined, channel: "EMAIL" | "SMS") {
  if (!userId || !category || category === "EMERGENCY") return true;
  try {
    const preference = await db.notificationPreference.findUnique({
      where: { userId_category_channel: { userId, category, channel } },
      select: { enabled: true },
    });
    return preference?.enabled !== false;
  } catch (error) {
    // Preference lookup failure must not silently suppress an existing school alert.
    console.error("[notification preference lookup error]", error);
    return true;
  }
}

// ─────────────────────────────────────────────
// EMAIL
// ─────────────────────────────────────────────

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  category?: string;
  userId?: string;
}) {
  if (!(await channelEnabled(opts.userId, opts.category, "EMAIL"))) {
    await recordNotificationDelivery({ channel: "EMAIL", category: opts.category, recipient: opts.to, provider: "preferences", status: "SKIPPED", error: "Recipient disabled email notifications" });
    return { ok: false, skipped: true, error: "Email notifications are disabled by the recipient." };
  }
  // Parent logins made from a phone number get a placeholder address such as
  // parent-234...@parents.school.local. It is not a real mailbox, so sending only
  // produces a bounce message in the school inbox. Skip it quietly.
  if (/\.local\s*$/i.test(opts.to.trim())) {
    return { ok: false, skipped: true, error: "placeholder address" };
  }
  let gmailError: unknown = null;
  if (gmail) {
    try {
      const info = await gmail.sendMail({
        from: GMAIL_FROM,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      });
      await recordNotificationDelivery({ channel: "EMAIL", category: opts.category, recipient: opts.to, provider: "gmail", status: "ACCEPTED", providerMessageId: info.messageId });
      return { ok: true, id: info.messageId, provider: "gmail" as const };
    } catch (err) {
      // Gmail is the primary route; continue to Resend below when configured.
      // Returning here would silently disable the documented fallback.
      gmailError = err;
      await recordNotificationDelivery({ channel: "EMAIL", category: opts.category, recipient: opts.to, provider: "gmail", status: "FAILED", error: err });
      console.error("[email error – gmail; trying Resend fallback]", err);
    }
  }

  if (!resend) {
    if (gmailError) return { ok: false, error: gmailError };
    await recordNotificationDelivery({ channel: "EMAIL", category: opts.category, recipient: opts.to, provider: "none", status: "SKIPPED", error: "Email provider not configured" });
    console.log("[email skipped – no GMAIL_USER/GMAIL_APP_PASSWORD or RESEND_API_KEY]", opts.to, opts.subject);
    return { ok: false, skipped: true };
  }

  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    });

    if (error) {
      await recordNotificationDelivery({ channel: "EMAIL", category: opts.category, recipient: opts.to, provider: "resend", status: "FAILED", error });
      console.error("[email error]", error);
      return { ok: false, error };
    }
    await recordNotificationDelivery({ channel: "EMAIL", category: opts.category, recipient: opts.to, provider: "resend", status: "ACCEPTED", providerMessageId: data?.id });
    return { ok: true, id: data?.id, provider: "resend" as const };
  } catch (err) {
    await recordNotificationDelivery({ channel: "EMAIL", category: opts.category, recipient: opts.to, provider: "resend", status: "FAILED", error: err });
    console.error("[email exception]", err);
    return { ok: false, error: err };
  }
}

// ─────────────────────────────────────────────
// SMS (Africa's Talking – popular in Africa)
// Set AT_API_KEY + AT_USERNAME to enable
// ─────────────────────────────────────────────

export async function sendSms(opts: { to: string; message: string; category?: string; userId?: string }) {
  if (!(await channelEnabled(opts.userId, opts.category, "SMS"))) {
    await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "preferences", status: "SKIPPED", error: "Recipient disabled SMS notifications" });
    return { ok: false, skipped: true, error: "SMS notifications are disabled by the recipient." };
  }
  const smsProvider = (process.env.SMS_PROVIDER || "africastalking").trim().toLowerCase();
  if (smsProvider === "termii") {
    const termiiConfig = getTermiiConfig();
    if (!termiiConfig.config) {
      await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "termii", status: "SKIPPED", error: termiiConfig.error });
      return { ok: false, skipped: true, error: termiiConfig.error };
    }
    const segments = estimateSmsSegments(opts.message);
    const reservation = await reserveSmsBudget(1, segments);
    if (!reservation.allowed) {
      const error = `Monthly SMS budget reached. Required ₦${(reservation.requiredKobo / 100).toFixed(2)}; remaining ₦${(reservation.remainingKobo / 100).toFixed(2)}.`;
      await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "sms-budget", status: "SKIPPED", error, segments });
      return { ok: false, skipped: true, budgetExceeded: true, error };
    }
    const result = await sendTermiiSms(opts, termiiConfig);
    await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "termii", status: result.ok ? "ACCEPTED" : result.skipped ? "SKIPPED" : "FAILED", providerMessageId: result.id, error: result.error, segments });
    return result;
  }
  if (smsProvider !== "africastalking") {
    await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: smsProvider, status: "SKIPPED", error: "Unsupported SMS provider" });
    return { ok: false, skipped: true, error: `Unsupported SMS_PROVIDER: ${smsProvider}` };
  }
  const apiKey = process.env.AT_API_KEY;
  const username = process.env.AT_USERNAME;

  if (!apiKey || !username) {
    await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "africastalking", status: "SKIPPED", error: "SMS provider not configured" });
    console.log("[sms skipped – no AT_API_KEY/AT_USERNAME]", opts.to);
    return { ok: false, skipped: true };
  }

  const segments = estimateSmsSegments(opts.message);
  const reservation = await reserveSmsBudget(1, segments);
  if (!reservation.allowed) {
    const error = `Monthly SMS budget reached. Required ₦${(reservation.requiredKobo / 100).toFixed(2)}; remaining ₦${(reservation.remainingKobo / 100).toFixed(2)}.`;
    await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "sms-budget", status: "SKIPPED", error, segments });
    return { ok: false, skipped: true, budgetExceeded: true, error };
  }

  // Normalize phone to international format if needed
  let phone = opts.to.replace(/\s+/g, "");
  if (phone.startsWith("0")) phone = "234" + phone.slice(1); // Nigeria example
  if (!phone.startsWith("+")) phone = "+" + phone;

  try {
    const res = await fetch("https://api.africastalking.com/version1/messaging", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        apiKey,
      },
      body: new URLSearchParams({
        username,
        to: phone,
        message: opts.message,
        ...(process.env.AT_SENDER_ID ? { from: process.env.AT_SENDER_ID } : {}),
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "africastalking", status: "FAILED", error: data, segments: estimateSmsSegments(opts.message) });
      console.error("[sms error]", data);
      return { ok: false, error: data };
    }
    await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "africastalking", status: "ACCEPTED", segments: estimateSmsSegments(opts.message) });
    return { ok: true, data };
  } catch (err) {
    await recordNotificationDelivery({ channel: "SMS", category: opts.category, recipient: opts.to, provider: "africastalking", status: "FAILED", error: err, segments: estimateSmsSegments(opts.message) });
    console.error("[sms exception]", err);
    return { ok: false, error: err };
  }
}

// ─────────────────────────────────────────────
// Nigerian phone numbers + bulk SMS
// ─────────────────────────────────────────────

/**
 * Turns 0806 302 1584, 08063021584, 2348063021584 or +2348063021584 into
 * +2348063021584. Returns null when it is not a valid Nigerian mobile number.
 */
export function normalizeNgPhone(raw?: string | null): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("0")) d = "234" + d.slice(1);
  return /^234(70|80|81|90|91)\d{8}$/.test(d) ? "+" + d : null;
}

/**
 * Sends one message to many numbers (Africa's Talking accepts up to 1000 per
 * request; we use batches of 100). If AT_SENDER_ID is set (after the sender ID is
 * approved) it is used as the sender name.
 */
export async function sendBulkSms(opts: { numbers: string[]; message: string }) {
  if (!opts.numbers.length) return { ok: false as const, skipped: true, sent: 0, failed: 0, errors: ["No recipients supplied."] };
  const smsProvider = (process.env.SMS_PROVIDER || "africastalking").trim().toLowerCase();
  if (smsProvider === "termii") {
    const termiiConfig = getTermiiConfig();
    if (!termiiConfig.config) {
      return { ok: false as const, skipped: true, sent: 0, failed: opts.numbers.length, errors: [termiiConfig.error || "Termii is not configured."] };
    }
    const uniqueRecipients = Array.from(new Set(opts.numbers.map((number) => number.trim()).filter(Boolean)));
    const reservation = await reserveSmsBudget(uniqueRecipients.length, estimateSmsSegments(opts.message));
    if (!reservation.allowed) {
      return { ok: false as const, skipped: true, budgetExceeded: true, sent: 0, failed: opts.numbers.length, errors: [`Monthly SMS budget reached. Remaining ₦${(reservation.remainingKobo / 100).toFixed(2)}.`] };
    }
    return sendTermiiBulkSms(opts, termiiConfig);
  }
  if (smsProvider !== "africastalking") {
    return { ok: false as const, skipped: true, sent: 0, failed: opts.numbers.length, errors: [`Unsupported SMS_PROVIDER: ${smsProvider}`] };
  }
  const apiKey = process.env.AT_API_KEY;
  const username = process.env.AT_USERNAME;
  if (!apiKey || !username) {
    return { ok: false as const, skipped: true, sent: 0, failed: opts.numbers.length, errors: ["SMS is not set up (AT_API_KEY / AT_USERNAME missing)."] };
  }

  const reservation = await reserveSmsBudget(opts.numbers.length, estimateSmsSegments(opts.message));
  if (!reservation.allowed) {
    return { ok: false as const, skipped: true, budgetExceeded: true, sent: 0, failed: opts.numbers.length, errors: [`Monthly SMS budget reached. Remaining ₦${(reservation.remainingKobo / 100).toFixed(2)}.`] };
  }

  let sent = 0;
  let failed = 0;
  const errors: string[] = [];

  for (let i = 0; i < opts.numbers.length; i += 100) {
    const batch = opts.numbers.slice(i, i + 100);
    const body = new URLSearchParams({ username, to: batch.join(","), message: opts.message });
    if (process.env.AT_SENDER_ID) body.set("from", process.env.AT_SENDER_ID);

    try {
      const res = await fetch("https://api.africastalking.com/version1/messaging", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", apiKey },
        body,
      });
      const text = await res.text();
      let data: any = null;
      try { data = JSON.parse(text); } catch { /* not JSON */ }

      if (!res.ok || !data?.SMSMessageData) {
        failed += batch.length;
        errors.push(`Batch ${i / 100 + 1}: ${data?.SMSMessageData?.Message || text.slice(0, 120) || res.status}`);
        continue;
      }
      const recipients: any[] = data.SMSMessageData.Recipients || [];
      const ok = recipients.filter((r) => r.status === "Success" || r.statusCode === 100 || r.statusCode === 101 || r.statusCode === 102).length;
      sent += ok;
      failed += batch.length - ok;
      const firstBad = recipients.find((r) => !(r.status === "Success" || [100, 101, 102].includes(r.statusCode)));
      if (firstBad) errors.push(`Some numbers were refused (for example: ${firstBad.status || firstBad.statusCode}).`);
    } catch (err: any) {
      failed += batch.length;
      errors.push(`Batch ${i / 100 + 1}: ${err?.message || "network error"}`);
    }
  }

  return { ok: sent > 0, skipped: false, sent, failed, errors: Array.from(new Set(errors)) };
}

// ─────────────────────────────────────────────
// HIGH-LEVEL HELPERS used by attendance / fees
// ─────────────────────────────────────────────

export async function notifyAbsence(opts: {
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  studentName: string;
  status: string; // absent | late
  date: string;
  note?: string;
  // true = message goes to a parent's phone/email saved on the student record.
  // Those parents have no login, so the message has no dashboard link.
  forParent?: boolean;
  recipientUserId?: string;
}) {
  if (opts.forParent) {
    const school = process.env.SCHOOL_NAME || "Glory Schools";
    const text = `${school}: ${opts.studentName} was marked ${opts.status} on ${opts.date}.${opts.note ? ` Note: ${opts.note}.` : ""} Please contact the school if this is unexpected.`;
    const html = `
      <div style="font-family:sans-serif;max-width:480px">
        <h2 style="color:#1e293b">${school}</h2>
        <p><strong>${opts.studentName}</strong> was marked <strong style="color:#dc2626">${opts.status}</strong> on ${opts.date}.</p>
        ${opts.note ? `<p>Note: ${opts.note}</p>` : ""}
        <p>Please contact the school if this is unexpected.</p>
      </div>
    `;
    const sent = [];
    if (opts.recipientEmail) {
      sent.push(
        await sendEmail({
          to: opts.recipientEmail,
          subject: `${school}: ${opts.studentName} marked ${opts.status}`,
          html,
          text,
          category: "STUDENT_ATTENDANCE",
          userId: opts.recipientUserId,
        })
      );
    }
    if (opts.recipientPhone) {
      sent.push(await sendSms({ to: opts.recipientPhone, message: text, category: "STUDENT_ATTENDANCE", userId: opts.recipientUserId }));
    }
    return sent;
  }

  // Subject starts with the school name, exactly like the Friday summary email
  // ("Glory Schools weekly summary"), so the proprietor's phone voice alert
  // (which reads Gmail notifications that start with the school name) speaks it.
  const school = process.env.SCHOOL_NAME || "Glory Schools";
  const subject = `${school}: ${opts.studentName} marked ${opts.status}`;
  const text = `${opts.studentName} was marked ${opts.status} on ${opts.date}.${opts.note ? ` Note: ${opts.note}` : ""}

View details: ${APP_URL}/dashboard/attendance`;
  const html = `
    <div style="font-family:sans-serif;max-width:480px">
      <h2 style="color:#1e293b">Attendance Alert</h2>
      <p><strong>${opts.studentName}</strong> was marked <strong style="color:#dc2626">${opts.status}</strong> on ${opts.date}.</p>
      ${opts.note ? `<p>Note: ${opts.note}</p>` : ""}
      <p><a href="${APP_URL}/dashboard/attendance">Open attendance</a></p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0"/>
      <p style="color:#64748b;font-size:12px">This is an automated message from your school management system.</p>
    </div>
  `;

  const results = [];
  if (opts.recipientEmail) {
    results.push(await sendEmail({ to: opts.recipientEmail, subject, html, text, category: "STUDENT_ATTENDANCE", userId: opts.recipientUserId }));
  }
  if (opts.recipientPhone) {
    results.push(
      await sendSms({
        to: opts.recipientPhone,
        message: `${opts.studentName} marked ${opts.status} on ${opts.date}. ${APP_URL}/dashboard/attendance`,
        category: "STUDENT_ATTENDANCE",
        userId: opts.recipientUserId,
      })
    );
  }
  return results;
}

export async function notifyPayment(opts: {
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  studentName: string;
  amount: string;
  receiptNo: string;
  balance: string;
  recipientUserId?: string;
}) {
  const subject = `Payment received — ${opts.receiptNo}`;
  const text = `Payment of ${opts.amount} received for ${opts.studentName}. Receipt: ${opts.receiptNo}. Balance: ${opts.balance}.

${APP_URL}/dashboard/fees`;
  const html = `
    <div style="font-family:sans-serif;max-width:480px">
      <h2 style="color:#1e293b">Payment Received</h2>
      <p>A payment of <strong>${opts.amount}</strong> was recorded for <strong>${opts.studentName}</strong>.</p>
      <p>Receipt No: <code>${opts.receiptNo}</code></p>
      <p>Outstanding balance: <strong>${opts.balance}</strong></p>
      <p><a href="${APP_URL}/dashboard/fees">View fees</a></p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0"/>
      <p style="color:#64748b;font-size:12px">This is an automated message from your school management system.</p>
    </div>
  `;

  const results = [];
  if (opts.recipientEmail) {
    results.push(await sendEmail({ to: opts.recipientEmail, subject, html, text, category: "SCHOOL_FEES", userId: opts.recipientUserId }));
  }
  if (opts.recipientPhone) {
    results.push(
      await sendSms({
        to: opts.recipientPhone,
        message: `Payment of ${opts.amount} received for ${opts.studentName}. Receipt ${opts.receiptNo}. Balance: ${opts.balance}`,
        category: "SCHOOL_FEES",
        userId: opts.recipientUserId,
      })
    );
  }
  return results;
}

export async function notifyStaffAbsence(opts: {
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  staffName: string;
  status: string;
  date: string;
  recipientUserId?: string;
}) {
  const subject = `Staff alert: ${opts.staffName} marked ${opts.status}`;
  const text = `${opts.staffName} was marked ${opts.status} on ${opts.date}.`;
  const html = `
    <div style="font-family:sans-serif;max-width:480px">
      <h2 style="color:#1e293b">Staff Attendance Alert</h2>
      <p><strong>${opts.staffName}</strong> was marked <strong>${opts.status}</strong> on ${opts.date}.</p>
      <p><a href="${APP_URL}/dashboard/attendance?tab=staff">Open attendance</a></p>
    </div>
  `;

  if (opts.recipientEmail) {
    await sendEmail({ to: opts.recipientEmail, subject, html, text, category: "TEACHER_ATTENDANCE", userId: opts.recipientUserId });
  }
  if (opts.recipientPhone) {
    await sendSms({
      to: opts.recipientPhone,
      message: `Staff ${opts.staffName} marked ${opts.status} on ${opts.date}`,
      category: "TEACHER_ATTENDANCE",
      userId: opts.recipientUserId,
    });
  }
}

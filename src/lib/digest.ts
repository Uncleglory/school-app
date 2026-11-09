import { db } from "@/lib/db";
import { sendEmail } from "@/lib/notify";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const naira = (n: number) => "N" + Math.round(n).toLocaleString("en-US");
const lagosDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const pretty = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Builds the weekly summary the proprietor receives: tasks, routines, absentees and fees owed. */
export async function buildWeeklyDigest() {
  const today = lagosDay();
  const todayDate = new Date(`${today}T00:00:00.000Z`);

  const [tasks, programs, absent, invoices, activeStudents, noPhone, school] = await Promise.all([
    db.workTask.findMany({
      where: { status: { not: "DONE" } },
      orderBy: [{ dueDate: "asc" }],
      select: { title: true, priority: true, dueDate: true, assignee: true },
    }),
    db.workProgram.findMany({ where: { nextDueAt: { lte: todayDate } }, select: { name: true, nextDueAt: true } }),
    db.studentAttendance.findMany({
      where: { date: todayDate, status: "ABSENT", student: { status: "ACTIVE" } },
      select: { student: { select: { class: { select: { name: true } } } } },
    }),
    db.invoice.findMany({
      where: { status: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] }, student: { status: "ACTIVE" } },
      select: { studentId: true, amount: true, amountPaid: true },
    }),
    db.student.count({ where: { status: "ACTIVE" } }),
    db.student.count({ where: { status: "ACTIVE", OR: [{ parentPhone: null }, { parentPhone: "" }] } }),
    db.schoolSettings.findFirst({ select: { name: true } }),
  ]);

  const overdue = tasks.filter((t) => t.dueDate && t.dueDate < todayDate);
  const high = tasks.filter((t) => t.priority === "HIGH" && !overdue.includes(t));

  const owedBy = new Map<string, number>();
  for (const i of invoices) {
    const b = Number(i.amount) - Number(i.amountPaid);
    if (b > 0) owedBy.set(i.studentId, (owedBy.get(i.studentId) ?? 0) + b);
  }
  const totalOwed = Array.from(owedBy.values()).reduce((a, b) => a + b, 0);

  const absentByClass = new Map<string, number>();
  for (const a of absent) {
    const c = a.student.class?.name ?? "No class";
    absentByClass.set(c, (absentByClass.get(c) ?? 0) + 1);
  }

  const name = school?.name || "Glory Schools";
  const li = (items: string[]) =>
    items.length ? `<ul style="margin:4px 0 12px;padding-left:18px">${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : `<p style="margin:4px 0 12px;color:#64748b">None</p>`;

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:560px;color:#0f172a;font-size:14px;line-height:1.5">
    <h2 style="color:#14532d;margin:0 0 2px">${esc(name)} - weekly summary</h2>
    <p style="margin:0 0 14px;color:#64748b">${pretty(todayDate)}</p>

    <h3 style="margin:12px 0 0">Needs attention</h3>
    ${li([
      ...overdue.map((t) => `<b>Overdue</b>: ${esc(t.title)}${t.dueDate ? ` (was due ${pretty(t.dueDate)})` : ""}`),
      ...programs.map((g) => `<b>Routine due</b>: ${esc(g.name)}${g.nextDueAt ? ` (since ${pretty(g.nextDueAt)})` : ""}`),
    ])}

    <h3 style="margin:12px 0 0">High priority tasks</h3>
    ${li(high.map((t) => `${esc(t.title)}${t.dueDate ? ` - due ${pretty(t.dueDate)}` : ""}`))}
    <p style="margin:0 0 12px;color:#64748b">${tasks.length} open task${tasks.length === 1 ? "" : "s"} in all.</p>

    <h3 style="margin:12px 0 0">Fees</h3>
    <p style="margin:4px 0 12px"><b>${owedBy.size}</b> student${owedBy.size === 1 ? "" : "s"} still owe fees, <b>${naira(totalOwed)}</b> in all.</p>

    <h3 style="margin:12px 0 0">Absent today</h3>
    ${absent.length === 0 ? `<p style="margin:4px 0 12px;color:#64748b">Nobody marked absent (or attendance not marked yet).</p>` : li(Array.from(absentByClass.entries()).map(([c, n]) => `${esc(c)}: ${n}`))}

    <h3 style="margin:12px 0 0">Parent contacts</h3>
    <p style="margin:4px 0 12px">${noPhone} of ${activeStudents} active students still have no parent phone number.</p>

    <p style="margin-top:18px"><a href="${process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || ""}/dashboard/work-hub">Open the Work Hub</a></p>
  </div>`;

  return { subject: `${name} weekly summary - ${pretty(todayDate)}`, html };
}

/** Who gets the digest: DIGEST_EMAIL (comma separated) if set, otherwise every active admin with a real email. */
export async function digestRecipients() {
  const fromEnv = (process.env.DIGEST_EMAIL || "")
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e.includes("@"));
  if (fromEnv.length) return fromEnv;
  const admins = await db.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { email: true } });
  return admins.map((a) => a.email).filter((e) => e.includes("@") && !e.endsWith(".local"));
}

export async function sendWeeklyDigest(to?: string[]) {
  const recipients = to?.length ? to : await digestRecipients();
  if (recipients.length === 0) return { sent: 0, failed: 0, error: "No recipient email found" };
  const { subject, html } = await buildWeeklyDigest();
  let sent = 0;
  let failed = 0;
  let error = "";
  for (const r of recipients) {
    const res: any = await sendEmail({ to: r, subject, html });
    if (res?.ok) sent++;
    else {
      failed++;
      error = res?.skipped ? "Email is not set up (GMAIL_USER and GMAIL_APP_PASSWORD missing)" : "Email service refused the message (check the Gmail app password, or the Resend domain)";
    }
  }
  return { sent, failed, error };
}

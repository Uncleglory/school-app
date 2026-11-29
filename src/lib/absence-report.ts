import { db } from "@/lib/db";
import { sendEmail } from "@/lib/notify";
import { digestRecipients } from "@/lib/digest";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const lagosDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });

/** Today's absent students, grouped by class, with parent contact. Sent to the proprietor (admins) only, never to parents. */
export async function buildDailyAbsenteeReport() {
  const today = lagosDay();
  const todayDate = new Date(`${today}T00:00:00.000Z`);

  const rows = await db.studentAttendance.findMany({
    where: { date: todayDate, status: "ABSENT", student: { status: "ACTIVE" } },
    select: {
      note: true,
      student: {
        select: {
          firstName: true,
          lastName: true,
          admissionNo: true,
          parentName: true,
          parentPhone: true,
          class: { select: { name: true } },
          guardians: { select: { parent: { select: { user: { select: { firstName: true, lastName: true, phone: true } } } } } },
        },
      },
    },
  });

  const byClass = new Map<string, string[]>();
  const textLines: string[] = [];
  for (const r of rows) {
    const s = r.student;
    const g = s.guardians.map((x) => x.parent.user).find((u) => u.phone);
    const phone = s.parentPhone?.trim() || g?.phone || "no phone saved";
    const parent = s.parentName?.trim() || (g ? `${g.firstName} ${g.lastName}` : "parent not saved");
    const cls = s.class?.name ?? "No class";
    const name = `${s.lastName} ${s.firstName}`;
    const line = `<li><b>${esc(name)}</b> (${esc(s.admissionNo)}) - parent: ${esc(parent)}, <b>${esc(phone)}</b>${r.note ? ` - note: ${esc(r.note)}` : ""}</li>`;
    byClass.set(cls, [...(byClass.get(cls) ?? []), line]);
    textLines.push(`${cls}: ${name} - ${parent} ${phone}`);
  }

  const classes = Array.from(byClass.entries()).sort(([a], [b]) => a.localeCompare(b));
  const total = rows.length;
  const school = process.env.SCHOOL_NAME || "Glory Schools";
  const body = total
    ? classes
        .map(([c, items]) => `<h3 style="margin:14px 0 2px">${esc(c)} (${items.length})</h3><ul style="margin:4px 0;padding-left:18px">${items.join("")}</ul>`)
        .join("")
    : `<p>Nobody is marked absent today (or attendance has not been marked yet).</p>`;

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;font-size:14px;line-height:1.5">
    <h2 style="color:#14532d;margin:0 0 2px">${esc(school)} - absent today</h2>
    <p style="margin:0 0 10px;color:#64748b">${today} - ${total} student${total === 1 ? "" : "s"} marked absent as at 2pm</p>
    ${body}
    <p style="margin-top:16px"><a href="${process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || ""}/dashboard/attendance">Open attendance</a></p>
  </div>`;

  const subject = `${school}: ${total} absent today (${today})`;
  const text = total ? `${subject}\n\n${textLines.join("\n")}` : `${subject}\n\nNobody marked absent yet.`;
  return { subject, html, text, total };
}

export async function sendDailyAbsenteeReport() {
  const recipients = await digestRecipients();
  if (recipients.length === 0) return { sent: 0, failed: 0, error: "No recipient email found" };
  const { subject, html, text, total } = await buildDailyAbsenteeReport();
  let sent = 0;
  let failed = 0;
  for (const to of recipients) {
    const res: any = await sendEmail({ to, subject, html, text });
    if (res?.ok) sent++;
    else failed++;
  }
  return { sent, failed, absent: total };
}

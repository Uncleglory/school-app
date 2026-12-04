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

  // ---- Day summary: students, staff, money ----
  const dayStart = new Date(`${today}T00:00:00+01:00`);
  const dayEnd = new Date(`${today}T23:59:59.999+01:00`);
  const [activeStudents, studentMarks, staffRows, staffTotal, collected, invoiceTotals] = await Promise.all([
    db.student.count({ where: { status: "ACTIVE" } }),
    db.studentAttendance.groupBy({
      by: ["status"],
      where: { date: todayDate, student: { status: "ACTIVE" } },
      _count: { _all: true },
    }),
    db.staffAttendance.findMany({
      where: { date: todayDate },
      select: { status: true, staff: { select: { isTeaching: true, user: { select: { firstName: true, lastName: true } } } } },
    }),
    db.staff.count({ where: { user: { isActive: true } } }),
    db.payment.aggregate({ _sum: { amount: true }, _count: { _all: true }, where: { paidAt: { gte: dayStart, lte: dayEnd } } }),
    db.invoice.aggregate({ _sum: { amount: true, amountPaid: true }, where: { status: { not: "WAIVED" } } }),
  ]);
  const countOf = (st: string) => studentMarks.find((m) => m.status === st)?._count._all ?? 0;
  const studentsPresent = countOf("PRESENT") + countOf("LATE") + countOf("HALF_DAY");
  const studentsExcused = countOf("EXCUSED");
  const studentsMarked = studentMarks.reduce((n, m) => n + m._count._all, 0);
  const studentsNotMarked = Math.max(0, activeStudents - studentsMarked);

  const isStaffPresent = (st: string) => st === "PRESENT" || st === "LATE" || st === "HALF_DAY";
  const staffPresent = staffRows.filter((r) => isStaffPresent(r.status)).length;
  const staffAbsentRows = staffRows.filter((r) => r.status === "ABSENT");
  const teachersPresent = staffRows.filter((r) => r.staff.isTeaching && isStaffPresent(r.status)).length;
  const teachersAbsent = staffAbsentRows.filter((r) => r.staff.isTeaching).length;
  const staffNotMarked = Math.max(0, staffTotal - staffRows.length);
  const staffAbsentNames = staffAbsentRows.map((r) => `${r.staff.user.firstName} ${r.staff.user.lastName}`);

  const naira = (n: number) => "\u20A6" + Math.round(n).toLocaleString("en-NG");
  const collectedToday = Number(collected._sum.amount ?? 0);
  const paymentsToday = collected._count._all;
  const stillOwing = Math.max(0, Number(invoiceTotals._sum.amount ?? 0) - Number(invoiceTotals._sum.amountPaid ?? 0));

  const box = "display:inline-block;vertical-align:top;min-width:130px;margin:0 8px 8px 0;padding:8px 10px;border:1px solid #e2e8f0;border-radius:6px";
  const summaryHtml = `
    <div style="margin:6px 0 14px">
      <div style="${box}"><div style="color:#64748b;font-size:12px">Students present</div><b style="font-size:18px">${studentsPresent}</b></div>
      <div style="${box}"><div style="color:#64748b;font-size:12px">Students absent</div><b style="font-size:18px;color:#b91c1c">${rows.length}</b></div>
      <div style="${box}"><div style="color:#64748b;font-size:12px">Not marked yet</div><b style="font-size:18px">${studentsNotMarked}</b></div>
      <div style="${box}"><div style="color:#64748b;font-size:12px">Teachers present / absent</div><b style="font-size:18px">${teachersPresent} / ${teachersAbsent}</b></div>
      <div style="${box}"><div style="color:#64748b;font-size:12px">All staff present / absent</div><b style="font-size:18px">${staffPresent} / ${staffAbsentRows.length}</b></div>
      <div style="${box}"><div style="color:#64748b;font-size:12px">Money collected today</div><b style="font-size:18px;color:#14532d">${naira(collectedToday)}</b><div style="color:#64748b;font-size:11px">${paymentsToday} payment${paymentsToday === 1 ? "" : "s"}</div></div>
      <div style="${box}"><div style="color:#64748b;font-size:12px">Still owed (all fees)</div><b style="font-size:18px;color:#b45309">${naira(stillOwing)}</b></div>
    </div>
    ${staffAbsentNames.length ? `<p style="margin:0 0 10px"><b>Staff absent:</b> ${esc(staffAbsentNames.join(", "))}</p>` : ""}
    ${studentsExcused ? `<p style="margin:0 0 10px;color:#64748b">${studentsExcused} student${studentsExcused === 1 ? "" : "s"} excused.</p>` : ""}
    ${staffNotMarked ? `<p style="margin:0 0 10px;color:#64748b">${staffNotMarked} staff not marked yet.</p>` : ""}`;
  const summaryText = [
    `Students: ${studentsPresent} present, ${rows.length} absent, ${studentsNotMarked} not marked`,
    `Teachers: ${teachersPresent} present, ${teachersAbsent} absent. All staff: ${staffPresent} present, ${staffAbsentRows.length} absent`,
    staffAbsentNames.length ? `Staff absent: ${staffAbsentNames.join(", ")}` : "",
    `Money collected today: ${naira(collectedToday)} (${paymentsToday} payments)`,
    `Still owed (all fees): ${naira(stillOwing)}`,
  ].filter(Boolean).join("\n");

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
    <h2 style="color:#14532d;margin:0 0 2px">${esc(school)} - today at a glance</h2>
    <p style="margin:0 0 10px;color:#64748b">${today} - as at 2pm</p>
    ${summaryHtml}
    <h3 style="margin:14px 0 2px">Absent students${total ? ` (${total})` : ""}</h3>
    ${body}
    <p style="margin-top:16px"><a href="${process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || ""}/dashboard/attendance">Open attendance</a></p>
  </div>`;

  const subject = `${school} today: ${total} students absent, ${naira(collectedToday)} collected (${today})`;
  const text = `${subject}\n\n${summaryText}\n\n` + (total ? textLines.join("\n") : "Nobody marked absent yet.");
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

"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { CollectionPeriod, CollectionRow, CollectionSummary } from "@/lib/fee-collections";

const DAY = 86_400_000;
const LAGOS = 3_600_000; // Nigeria is UTC+1 all year

// Money received per day, week, month and term, plus how far fee collection has gone.
// "Days" are Nigerian calendar days; day number 0 is 1 Jan 1970.
export async function getCollectionSummary(): Promise<CollectionSummary> {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const now = Date.now();
  const todayIdx = Math.floor((now + LAGOS) / DAY);
  const local = new Date(now + LAGOS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const monthStart = (yy: number, mm: number) => Math.floor(Date.UTC(yy, mm, 1) / DAY);

  const dow = new Date(todayIdx * DAY).getUTCDay(); // 0 = Sunday
  const weekStart = todayIdx - ((dow + 6) % 7); // weeks run Monday to Sunday
  const lastWeekStart = weekStart - 7;

  const term = await db.term.findFirst({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
  });
  const termStartIdx = term ? Math.floor(term.startDate.getTime() / DAY) : null;
  const termEndIdx = term ? Math.floor(term.endDate.getTime() / DAY) : null;

  const fetchFromIdx = Math.min(
    monthStart(y, m - 5),
    weekStart - 49,
    todayIdx - 13,
    termStartIdx ?? Infinity
  );

  const [payments, allTime, invoices, waivedInvoices] = await Promise.all([
    db.payment.findMany({
      where: { paidAt: { gte: new Date(fetchFromIdx * DAY - LAGOS) } },
      select: { paidAt: true, amount: true },
    }),
    db.payment.aggregate({ _sum: { amount: true }, _count: { _all: true } }),
    db.invoice.findMany({
      where: { status: { not: "WAIVED" } },
      select: { studentId: true, amount: true, amountPaid: true },
    }),
    // Scholarship (waived) fees: not money, so kept out of the pie, but pupils are counted
    db.invoice.findMany({
      where: { status: "WAIVED" },
      select: { studentId: true, amount: true },
    }),
  ]);
  const scholarshipIds = new Set(waivedInvoices.map((i) => i.studentId));
  const scholarshipValue = waivedInvoices.reduce((t, i) => t + i.amount.toNumber(), 0);

  const dayMap = new Map<number, CollectionPeriod>();
  for (const p of payments) {
    const idx = Math.floor((p.paidAt.getTime() + LAGOS) / DAY);
    const entry = dayMap.get(idx) ?? { total: 0, count: 0 };
    entry.total += p.amount.toNumber();
    entry.count += 1;
    dayMap.set(idx, entry);
  }

  const sumRange = (from: number, to: number): CollectionPeriod => {
    const out = { total: 0, count: 0 };
    for (let i = from; i <= to; i++) {
      const e = dayMap.get(i);
      if (e) {
        out.total += e.total;
        out.count += e.count;
      }
    }
    return out;
  };

  const dayFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const shortFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
  const monthFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });

  const daily: CollectionRow[] = [];
  for (let i = 0; i < 14; i++) {
    const idx = todayIdx - i;
    daily.push({ label: dayFmt.format(new Date(idx * DAY)), ...sumRange(idx, idx), current: i === 0 });
  }

  const weekly: CollectionRow[] = [];
  for (let i = 0; i < 8; i++) {
    const ws = weekStart - 7 * i;
    weekly.push({
      label: `Week of ${shortFmt.format(new Date(ws * DAY))}`,
      ...sumRange(ws, Math.min(ws + 6, todayIdx)),
      current: i === 0,
    });
  }

  const monthly: CollectionRow[] = [];
  for (let i = 0; i < 6; i++) {
    const start = monthStart(y, m - i);
    const end = monthStart(y, m - i + 1) - 1;
    monthly.push({
      label: monthFmt.format(new Date(start * DAY)),
      ...sumRange(start, Math.min(end, todayIdx)),
      current: i === 0,
    });
  }

  // How far collection has gone, per student (all invoices except waived ones)
  const byStudent = new Map<string, { billed: number; paid: number }>();
  for (const inv of invoices) {
    const row = byStudent.get(inv.studentId) ?? { billed: 0, paid: 0 };
    row.billed += inv.amount.toNumber();
    row.paid += inv.amountPaid.toNumber();
    byStudent.set(inv.studentId, row);
  }
  const activeStudents = await db.student.findMany({
    where: { status: "ACTIVE" },
    select: { id: true },
  });
  // Every enrolled (ACTIVE) pupil, including those with no invoice, so the headcount adds up
  const pupils = { enrolled: activeStudents.length, full: 0, part: 0, none: 0, unbilled: 0, scholarship: 0 };
  for (const s of activeStudents) {
    const r = byStudent.get(s.id);
    if (!r || r.billed <= 0) {
      if (scholarshipIds.has(s.id)) pupils.scholarship += 1;
      else pupils.unbilled += 1;
    }
    else if (r.billed - r.paid <= 0) pupils.full += 1;
    else if (r.paid > 0) pupils.part += 1;
    else pupils.none += 1;
  }

  const pie = {
    pupils,
    expected: 0,
    collected: 0,
    owing: 0,
    full: { students: 0, collected: 0 },
    part: { students: 0, collected: 0, owing: 0 },
    none: { students: 0, owing: 0 },
    scholarship: {
      students: activeStudents.filter((s) => scholarshipIds.has(s.id)).length,
      value: scholarshipValue,
    },
  };
  byStudent.forEach((r) => {
    if (r.billed <= 0) return;
    const owing = Math.max(r.billed - r.paid, 0);
    pie.expected += r.billed;
    pie.collected += r.paid;
    pie.owing += owing;
    if (owing <= 0) {
      pie.full.students += 1;
      pie.full.collected += r.paid;
    } else if (r.paid > 0) {
      pie.part.students += 1;
      pie.part.collected += r.paid;
      pie.part.owing += owing;
    } else {
      pie.none.students += 1;
      pie.none.owing += owing;
    }
  });

  return {
    termName: term?.name ?? null,
    periods: {
      today: sumRange(todayIdx, todayIdx),
      yesterday: sumRange(todayIdx - 1, todayIdx - 1),
      thisWeek: sumRange(weekStart, todayIdx),
      lastWeek: sumRange(lastWeekStart, weekStart - 1),
      thisMonth: sumRange(monthStart(y, m), todayIdx),
      lastMonth: sumRange(monthStart(y, m - 1), monthStart(y, m) - 1),
      thisTerm:
        termStartIdx !== null && termEndIdx !== null
          ? sumRange(termStartIdx, Math.min(termEndIdx, todayIdx))
          : null,
      allTime: { total: allTime._sum.amount?.toNumber() ?? 0, count: allTime._count._all },
    },
    daily,
    weekly,
    monthly,
    pie,
  };
}

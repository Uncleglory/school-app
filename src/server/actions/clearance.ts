"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";

// One row per fully-paid student, with everything a printed clearance slip needs.
export type ClearanceRow = {
  id: string; // student id
  studentName: string;
  admissionNo: string;
  className: string;
  classId: string;
  termName: string;
  sessionName: string;
  totalFees: number;
  clearanceNo: string;
  completedAt: string | null; // ISO date of the last payment
};

export type ClearanceTerm = { id: string; name: string; sessionName: string };

const CLASS_ORDER = ["creche", "kg", "nursery", "primary", "jss", "sss", "ss"];
function classRank(name: string) {
  const n = name.toLowerCase();
  const i = CLASS_ORDER.findIndex((p) => n.startsWith(p));
  return i === -1 ? 99 : i;
}

// A student is CLEARED for a term when they have at least one invoice for it and
// every invoice is fully paid (or waived by the school). Part payment never clears.
export async function getClearances(opts: { termId?: string; classId?: string; q?: string } = {}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const terms = await db.term.findMany({
    include: { academicYear: { select: { name: true, startDate: true } } },
    orderBy: [{ academicYear: { startDate: "desc" } }, { startDate: "asc" }],
  });
  const termList: ClearanceTerm[] = terms.map((t) => ({
    id: t.id,
    name: t.name,
    sessionName: t.academicYear.name,
  }));

  let term = terms.find((t) => t.id === opts.termId);
  if (!term) {
    term = terms.find((t) => t.isActive);
  }
  if (!term) {
    // No term marked active: use the newest term that actually has invoices
    for (const t of terms) {
      if ((await db.invoice.count({ where: { termId: t.id } })) > 0) {
        term = t;
        break;
      }
    }
  }
  if (!term) return { terms: termList, term: null, rows: [] as ClearanceRow[], totalStudents: 0 };

  const invoices = await db.invoice.findMany({
    where: {
      termId: term.id,
      student: {
        status: "ACTIVE",
        ...(opts.classId ? { classId: opts.classId } : {}),
      },
    },
    include: {
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          otherName: true,
          admissionNo: true,
          class: { select: { id: true, name: true } },
        },
      },
      payments: { select: { paidAt: true } },
    },
    orderBy: { number: "asc" },
  });

  const byStudent = new Map<string, typeof invoices>();
  for (const inv of invoices) {
    const list = byStudent.get(inv.studentId) ?? [];
    list.push(inv);
    byStudent.set(inv.studentId, list);
  }

  const q = (opts.q ?? "").trim().toLowerCase();
  const rows: ClearanceRow[] = [];
  for (const list of byStudent.values()) {
    if (!list.every((i) => i.status === "PAID" || i.status === "WAIVED")) continue;
    const s = list[0].student;
    const studentName = `${s.lastName} ${s.firstName}${s.otherName ? " " + s.otherName : ""}`
      .replace(/\s+/g, " ")
      .trim();
    if (q && !`${studentName} ${s.admissionNo}`.toLowerCase().includes(q)) continue;
    const paidDates = list.flatMap((i) => i.payments.map((p) => p.paidAt.getTime()));
    rows.push({
      id: s.id,
      studentName,
      admissionNo: s.admissionNo,
      className: s.class?.name ?? "No class",
      classId: s.class?.id ?? "",
      termName: term.name,
      sessionName: term.academicYear.name,
      totalFees: list.reduce((sum, i) => sum + Number(i.amount), 0),
      // Same number every time it is reprinted: built from the first invoice number
      clearanceNo: "CLR-" + list[0].number.replace(/^INV-/, ""),
      completedAt: paidDates.length ? new Date(Math.max(...paidDates)).toISOString() : null,
    });
  }

  rows.sort(
    (a, b) =>
      classRank(a.className) - classRank(b.className) ||
      a.className.localeCompare(b.className) ||
      a.studentName.localeCompare(b.studentName)
  );

  return {
    terms: termList,
    term: { id: term.id, name: term.name, sessionName: term.academicYear.name },
    rows,
    totalStudents: byStudent.size,
  };
}

export async function getClearanceClasses() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) return [];
  const classes = await db.class.findMany({ select: { id: true, name: true } });
  return classes.sort((a, b) => classRank(a.name) - classRank(b.name) || a.name.localeCompare(b.name));
}

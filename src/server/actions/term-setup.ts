"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";

async function requireFeeStaff() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return session;
}

function parseDate(value: string, label: string) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) throw new Error(`${label} is not a valid date.`);
  return d;
}

export type TermSetupData = {
  years: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    terms: {
      id: string;
      name: string;
      startDate: string;
      endDate: string;
      isActive: boolean;
      feeStructures: number;
      invoices: number;
      exams: number;
      outstanding: number;
    }[];
  }[];
  checklist: {
    activeStudents: number;
    classesWithoutSubjects: number;
    classesTotal: number;
  };
};

export async function getTermSetup(): Promise<TermSetupData> {
  await requireFeeStaff();

  const [years, outstandingRows, classes, activeStudents] = await Promise.all([
    db.academicYear.findMany({
      orderBy: { startDate: "desc" },
      include: {
        terms: {
          orderBy: { startDate: "asc" },
          include: { _count: { select: { feeStructures: true, invoices: true, exams: true } } },
        },
      },
    }),
    db.invoice.groupBy({
      by: ["termId"],
      where: { status: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] } },
      _sum: { amount: true, amountPaid: true },
    }),
    db.class.findMany({ select: { id: true, _count: { select: { subjects: true } } } }),
    db.student.count({ where: { status: "ACTIVE" } }),
  ]);

  const owed = new Map<string, number>();
  for (const row of outstandingRows) {
    if (!row.termId) continue;
    owed.set(row.termId, Number(row._sum.amount ?? 0) - Number(row._sum.amountPaid ?? 0));
  }

  return {
    years: years.map((y) => ({
      id: y.id,
      name: y.name,
      startDate: y.startDate.toISOString().slice(0, 10),
      endDate: y.endDate.toISOString().slice(0, 10),
      isActive: y.isActive,
      terms: y.terms.map((t) => ({
        id: t.id,
        name: t.name,
        startDate: t.startDate.toISOString().slice(0, 10),
        endDate: t.endDate.toISOString().slice(0, 10),
        isActive: t.isActive,
        feeStructures: t._count.feeStructures,
        invoices: t._count.invoices,
        exams: t._count.exams,
        outstanding: owed.get(t.id) ?? 0,
      })),
    })),
    checklist: {
      activeStudents,
      classesTotal: classes.length,
      classesWithoutSubjects: classes.filter((c) => c._count.subjects === 0).length,
    },
  };
}

export async function saveAcademicYear(data: { id?: string; name: string; startDate: string; endDate: string }) {
  await requireFeeStaff();
  const name = data.name.trim();
  if (!name) throw new Error("Give the year a name, like 2026/2027.");
  const startDate = parseDate(data.startDate, "Start date");
  const endDate = parseDate(data.endDate, "End date");
  if (endDate <= startDate) throw new Error("The end date must come after the start date.");

  if (data.id) {
    await db.academicYear.update({ where: { id: data.id }, data: { name, startDate, endDate } });
  } else {
    await db.academicYear.create({ data: { name, startDate, endDate } });
  }
  revalidatePath("/dashboard/term-setup");
}

export async function saveTerm(data: {
  id?: string;
  academicYearId: string;
  name: string;
  startDate: string;
  endDate: string;
}) {
  await requireFeeStaff();
  const name = data.name.trim();
  if (!name) throw new Error("Give the term a name, like 1st Term.");
  const startDate = parseDate(data.startDate, "Start date");
  const endDate = parseDate(data.endDate, "End date");
  if (endDate <= startDate) throw new Error("The end date must come after the start date.");

  if (data.id) {
    await db.term.update({ where: { id: data.id }, data: { name, startDate, endDate } });
  } else {
    const exists = await db.term.findFirst({ where: { academicYearId: data.academicYearId, name } });
    if (exists) throw new Error("That year already has a term with this name.");
    await db.term.create({ data: { academicYearId: data.academicYearId, name, startDate, endDate } });
  }
  revalidatePath("/dashboard/term-setup");
}

// Makes one term the current term (and its year the current year). Only one is active at a time.
export async function setActiveTerm(termId: string) {
  await requireFeeStaff();
  const term = await db.term.findUnique({ where: { id: termId } });
  if (!term) throw new Error("Term not found.");

  await db.$transaction([
    db.term.updateMany({ data: { isActive: false } }),
    db.academicYear.updateMany({ data: { isActive: false } }),
    db.term.update({ where: { id: termId }, data: { isActive: true } }),
    db.academicYear.update({ where: { id: term.academicYearId }, data: { isActive: true } }),
  ]);

  revalidatePath("/dashboard", "layout");
}

// Copies the fee list of one term into another. Creates fee structures only: no invoice is made here.
export async function copyFeeStructures(data: { fromTermId: string; toTermId: string; dueDate: string }) {
  await requireFeeStaff();
  if (data.fromTermId === data.toTermId) throw new Error("Choose two different terms.");
  const dueDate = parseDate(data.dueDate, "Due date");

  const [source, target] = await Promise.all([
    db.feeStructure.findMany({ where: { termId: data.fromTermId } }),
    db.term.findUnique({ where: { id: data.toTermId } }),
  ]);
  if (!target) throw new Error("Target term not found.");
  if (source.length === 0) throw new Error("The term you are copying from has no fees.");

  const existing = await db.feeStructure.findMany({
    where: { termId: target.id },
    select: { name: true, classId: true },
  });
  const have = new Set(existing.map((e) => `${e.classId ?? ""}|${e.name}`));

  let created = 0;
  for (const s of source) {
    if (have.has(`${s.classId ?? ""}|${s.name}`)) continue;
    await db.feeStructure.create({
      data: {
        name: s.name,
        academicYearId: target.academicYearId,
        termId: target.id,
        classId: s.classId,
        amount: s.amount,
        dueDate,
        autoGenerate: s.autoGenerate,
      },
    });
    created++;
  }

  revalidatePath("/dashboard/term-setup");
  revalidatePath("/dashboard/fees");
  return { created, skipped: source.length - created };
}

export type InvoicePreviewRow = {
  feeStructureId: string;
  name: string;
  className: string;
  amount: number;
  students: number;
  alreadyInvoiced: number;
  toCreate: number;
  needsClass: boolean;
};

// Read-only: shows what generating invoices would do. Nothing is written.
export async function previewTermInvoices(termId: string): Promise<{ rows: InvoicePreviewRow[]; totalInvoices: number; totalAmount: number }> {
  await requireFeeStaff();

  const structures = await db.feeStructure.findMany({
    where: { termId },
    include: { class: true, _count: { select: { invoices: true } } },
    orderBy: { name: "asc" },
  });

  const rows: InvoicePreviewRow[] = [];
  for (const s of structures) {
    const amount = Number(s.amount);
    if (!s.classId) {
      rows.push({
        feeStructureId: s.id,
        name: s.name,
        className: "All classes",
        amount,
        students: 0,
        alreadyInvoiced: s._count.invoices,
        toCreate: 0,
        needsClass: true,
      });
      continue;
    }
    const students = await db.student.count({ where: { status: "ACTIVE", classId: s.classId } });
    const invoiced = await db.invoice.count({
      where: { feeStructureId: s.id, student: { status: "ACTIVE", classId: s.classId } },
    });
    rows.push({
      feeStructureId: s.id,
      name: s.name,
      className: s.class?.name ?? "",
      amount,
      students,
      alreadyInvoiced: invoiced,
      toCreate: Math.max(students - invoiced, 0),
      needsClass: false,
    });
  }

  return {
    rows,
    totalInvoices: rows.reduce((a, r) => a + r.toCreate, 0),
    totalAmount: rows.reduce((a, r) => a + r.toCreate * r.amount, 0),
  };
}

"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import type { ExamBody } from "@prisma/client";
import {
  examPaymentBreakdown,
  WAEC_NECO_TOTAL_FEE,
  type ExamRegRow,
} from "@/lib/exam-payments";

const EXAMS = ["WAEC", "NECO", "BECE", "PRIMARY", "NAPPS"];

async function guard() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return session;
}

function money(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

function cleanExam(exam: string): ExamBody {
  if (!EXAMS.includes(exam)) throw new Error("Unknown exam");
  return exam as ExamBody;
}

function cleanYear(year: string) {
  const y = String(year).trim();
  if (!/^\d{4}$/.test(y)) throw new Error("Year must look like 2026");
  return y;
}

export async function getExamRegistrations(exam: string, year: string): Promise<ExamRegRow[]> {
  await guard();
  const rows = await db.examRegistration.findMany({
    where: { exam: cleanExam(exam), examYear: cleanYear(year) },
    orderBy: [{ className: "asc" }, { candidateName: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    candidateName: r.candidateName.toUpperCase(),
    className: r.className,
    examNumber: r.examNumber,
    amountDue: r.amountDue.toNumber(),
    paid1: r.paid1.toNumber(),
    paid2: r.paid2.toNumber(),
    paid3: r.paid3.toNumber(),
    paid1At: r.paid1At?.toISOString() ?? null,
    paid2At: r.paid2At?.toISOString() ?? null,
    paid3At: r.paid3At?.toISOString() ?? null,
  }));
}

export async function getExamOverview() {
  await guard();
  const rows = await db.examRegistration.findMany({
    select: { exam: true, examYear: true, amountDue: true, paid1: true, paid2: true, paid3: true },
  });
  const out: Record<string, {
    candidates: number;
    due: number;
    paid: number;
    examFeeDue: number;
    examFeePaid: number;
    logisticsDue: number;
    logisticsPaid: number;
    fullyPaid: number;
    partPaid: number;
    unpaid: number;
  }> = {};

  for (const r of rows) {
    const k = `${r.exam}|${r.examYear}`;
    const e = (out[k] ??= {
      candidates: 0,
      due: 0,
      paid: 0,
      examFeeDue: 0,
      examFeePaid: 0,
      logisticsDue: 0,
      logisticsPaid: 0,
      fullyPaid: 0,
      partPaid: 0,
      unpaid: 0,
    });
    e.candidates += 1;
    const amountDue = r.amountDue.toNumber();
    const paid = r.paid1.toNumber() + r.paid2.toNumber() + r.paid3.toNumber();
    const breakdown = examPaymentBreakdown(r.exam, amountDue, paid);
    e.due += amountDue;
    e.paid += paid;
    e.examFeeDue += breakdown.examFeeDue;
    e.examFeePaid += breakdown.examFeePaid;
    e.logisticsDue += breakdown.logisticsDue;
    e.logisticsPaid += breakdown.logisticsPaid;

    if (paid <= 0) e.unpaid += 1;
    else if (amountDue > 0 && paid >= amountDue) e.fullyPaid += 1;
    else e.partPaid += 1;
  }
  return out;
}

export async function addExamRegistration(input: {
  exam: string;
  year: string;
  studentId?: string | null;
  candidateName?: string;
  amountDue: number;
  examNumber?: string;
}): Promise<{ error?: string }> {
  await guard();
  const exam = cleanExam(input.exam);
  const examYear = cleanYear(input.year);
  let candidateName = (input.candidateName ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  let className: string | null = null;
  let studentId: string | null = null;

  if (input.studentId) {
    const s = await db.student.findUnique({
      where: { id: input.studentId },
      select: { id: true, firstName: true, lastName: true, otherName: true, class: { select: { name: true } } },
    });
    if (!s) return { error: "Student not found" };
    studentId = s.id;
    className = s.class?.name ?? null;
    candidateName = [s.lastName, s.firstName, s.otherName].filter(Boolean).join(" ").toUpperCase();
    const dup = await db.examRegistration.findFirst({ where: { exam, examYear, studentId } });
    if (dup) return { error: `${candidateName} is already registered for ${exam} ${examYear}` };
  }
  if (!candidateName) return { error: "Enter the candidate's name or pick a student" };

  await db.examRegistration.create({
    data: {
      exam,
      examYear,
      studentId,
      candidateName,
      className,
      examNumber: input.examNumber?.trim() || null,
      amountDue: exam === "WAEC" || exam === "NECO" ? WAEC_NECO_TOTAL_FEE : money(input.amountDue),
    },
  });
  revalidatePath("/dashboard/exam-payments", "layout");
  return {};
}

// Register every active student of a class in one go (skips anyone already registered)
export async function addExamClass(input: {
  exam: string;
  year: string;
  classId: string;
  amountDue: number;
}): Promise<{ error?: string; added?: number }> {
  await guard();
  const exam = cleanExam(input.exam);
  const examYear = cleanYear(input.year);
  const cls = await db.class.findUnique({ where: { id: input.classId }, select: { name: true } });
  if (!cls) return { error: "Class not found" };

  const students = await db.student.findMany({
    where: { classId: input.classId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, otherName: true },
  });
  if (!students.length) return { error: `No active students in ${cls.name}` };

  const existing = await db.examRegistration.findMany({
    where: { exam, examYear, studentId: { in: students.map((s) => s.id) } },
    select: { studentId: true },
  });
  const have = new Set(existing.map((e) => e.studentId));
  const fresh = students.filter((s) => !have.has(s.id));
  if (!fresh.length) return { error: `Everyone in ${cls.name} is already registered`, added: 0 };

  await db.examRegistration.createMany({
    data: fresh.map((s) => ({
      exam,
      examYear,
      studentId: s.id,
      candidateName: [s.lastName, s.firstName, s.otherName].filter(Boolean).join(" ").toUpperCase(),
      className: cls.name,
      amountDue: exam === "WAEC" || exam === "NECO" ? WAEC_NECO_TOTAL_FEE : money(input.amountDue),
    })),
  });
  revalidatePath("/dashboard/exam-payments", "layout");
  return { added: fresh.length };
}

export async function saveExamRegistration(input: {
  id: string;
  candidateName?: string;
  examNumber?: string;
  amountDue: number;
  paid1: number;
  paid2: number;
  paid3: number;
}): Promise<{ error?: string }> {
  const session = await guard();
  const cur = await db.examRegistration.findUnique({ where: { id: input.id } });
  if (!cur) return { error: "Registration not found" };

  // The name is editable. If it is left out, keep the current one.
  const candidateName = (input.candidateName ?? cur.candidateName).trim().replace(/\s+/g, " ").toUpperCase();
  if (!candidateName) return { error: "The candidate's name cannot be empty" };

  const amountDue = cur.exam === "WAEC" || cur.exam === "NECO" ? WAEC_NECO_TOTAL_FEE : money(input.amountDue);
  const next = [money(input.paid1), money(input.paid2), money(input.paid3)];
  const total = next[0] + next[1] + next[2];
  if (amountDue > 0 && total > amountDue + 0.001) {
    return { error: "Installments add up to more than the amount due" };
  }

  const old = [cur.paid1.toNumber(), cur.paid2.toNumber(), cur.paid3.toNumber()];
  // Only the Admin (proprietor) may lower or erase a recorded instalment, to correct a mistake.
  // The Accountant can still add or increase payments.
  if (next.some((value, index) => value < old[index]) && session.user.role !== "ADMIN") {
    return { error: "Only the Admin can reduce or erase a recorded instalment." };
  }
  const oldAt = [cur.paid1At, cur.paid2At, cur.paid3At];
  const now = new Date();
  const at = next.map((v, i) => (v === old[i] ? oldAt[i] : v > 0 ? now : null));

  await db.examRegistration.update({
    where: { id: input.id },
    data: {
      candidateName,
      examNumber: input.examNumber?.trim() || null,
      amountDue,
      paid1: next[0],
      paid2: next[1],
      paid3: next[2],
      paid1At: at[0],
      paid2At: at[1],
      paid3At: at[2],
    },
  });

  // Notification delivery is secondary to the financial write. A notification
  // outage must never make a successfully saved payment appear to have failed.
  const previousPaid = old.reduce((sum, value) => sum + value, 0);
  if (total > previousPaid) {
    try {
      const recipients = await db.user.findMany({
        where: { role: { in: ["ADMIN", "ACCOUNTANT"] }, isActive: true },
        select: { id: true },
      });
      const delta = total - previousPaid;
      const message = candidateName + " recorded an examination payment of ₦" +
        delta.toLocaleString("en-NG") + " for " + cur.exam + " " + cur.examYear +
        ". Total paid: ₦" + total.toLocaleString("en-NG") + ".";
      if (recipients.length) {
        await db.notification.createMany({
          data: recipients.map((user) => ({
            userId: user.id,
            type: "GENERAL",
            title: "[EXAM_PAYMENT] Examination payment received — " + candidateName,
            message,
            link: "/dashboard/exam-payments",
          })),
        });
      }
    } catch (error) {
      console.error("[exam-payment-notification] Delivery failed after payment was saved", error);
    }
  }

  revalidatePath("/dashboard/exam-payments", "layout");
  return {};
}

export async function deleteExamRegistration(id: string): Promise<{ error?: string }> {
  await guard();
  const current = await db.examRegistration.findUnique({
    where: { id },
    select: { paid1: true, paid2: true, paid3: true },
  });
  if (!current) return { error: "Registration not found" };
  const totalPaid =
    current.paid1.toNumber() + current.paid2.toNumber() + current.paid3.toNumber();
  if (totalPaid > 0) {
    return { error: "This candidate has recorded payments. Keep the financial record; do not delete it." };
  }
  await db.examRegistration.delete({ where: { id } });
  revalidatePath("/dashboard/exam-payments", "layout");
  return {};
}


export type ExamPaymentActivityRow = {
  id: string;
  candidateName: string;
  className: string | null;
  exam: string;
  examYear: string;
  installment: string;
  amount: number;
  paidAt: string | null;
};

export async function getExamPaymentActivity(): Promise<ExamPaymentActivityRow[]> {
  await guard();
  const rows = await db.examRegistration.findMany({
    where: {
      OR: [
        { paid1: { gt: 0 } },
        { paid2: { gt: 0 } },
        { paid3: { gt: 0 } },
      ],
    },
    select: {
      id: true,
      candidateName: true,
      className: true,
      exam: true,
      examYear: true,
      paid1: true,
      paid2: true,
      paid3: true,
      paid1At: true,
      paid2At: true,
      paid3At: true,
    },
  });

  return rows.flatMap((r) =>
    [
      { installment: "1st instalment", amount: r.paid1.toNumber(), paidAt: r.paid1At },
      { installment: "2nd instalment", amount: r.paid2.toNumber(), paidAt: r.paid2At },
      { installment: "3rd instalment", amount: r.paid3.toNumber(), paidAt: r.paid3At },
    ]
      .filter((p) => p.amount > 0)
      .map((p) => ({
        id: `${r.id}-${p.installment}`,
        candidateName: r.candidateName.toUpperCase(),
        className: r.className,
        exam: r.exam,
        examYear: r.examYear,
        installment: p.installment,
        amount: p.amount,
        paidAt: p.paidAt?.toISOString() ?? null,
      }))
  ).sort((a, b) => {
    if (!a.paidAt) return 1;
    if (!b.paidAt) return -1;
    return new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime();
  });
}

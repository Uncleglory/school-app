"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { ExamBody } from "@prisma/client";
import type { ExamRegRow } from "@/lib/exam-payments";
import { summaryExamBySlug } from "@/lib/exam-payment-summary";

async function guard() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return session;
}

// Same rule as regStatus() in src/lib/exam-payments.ts
function statusOf(due: number, paid: number): "PAID" | "PART" | "UNPAID" {
  if (paid <= 0) return "UNPAID";
  if (due > 0 && paid >= due) return "PAID";
  return "PART";
}

function cleanYear(year: string) {
  const y = String(year).trim();
  if (!/^\d{4}$/.test(y)) throw new Error("Year must look like 2026");
  return y;
}

export type ExamSummaryCounts = {
  candidates: number;
  full: number;
  part: number;
  unpaid: number;
  paid: number;
  due: number;
};

export async function getExamSummaryOverview(year: string): Promise<Record<string, ExamSummaryCounts>> {
  await guard();
  const rows = await db.examRegistration.findMany({
    where: { examYear: cleanYear(year) },
    select: { exam: true, amountDue: true, paid1: true, paid2: true, paid3: true },
  });
  const out: Record<string, ExamSummaryCounts> = {};
  for (const r of rows) {
    const e = (out[r.exam] ??= { candidates: 0, full: 0, part: 0, unpaid: 0, paid: 0, due: 0 });
    const due = r.amountDue.toNumber();
    const paid = r.paid1.toNumber() + r.paid2.toNumber() + r.paid3.toNumber();
    e.candidates += 1;
    e.due += due;
    e.paid += paid;
    const st = statusOf(due, paid);
    if (st === "PAID") e.full += 1;
    else if (st === "PART") e.part += 1;
    else e.unpaid += 1;
  }
  return out;
}

export async function getExamSummaryLists(
  examSlug: string,
  year: string
): Promise<{ full: ExamRegRow[]; part: ExamRegRow[]; unpaid: number }> {
  await guard();
  const meta = summaryExamBySlug(examSlug);
  if (!meta) throw new Error("Unknown exam");
  const rows = await db.examRegistration.findMany({
    where: { exam: meta.key as ExamBody, examYear: cleanYear(year) },
    orderBy: [{ className: "asc" }, { candidateName: "asc" }],
  });

  const full: ExamRegRow[] = [];
  const part: ExamRegRow[] = [];
  let unpaid = 0;
  for (const r of rows) {
    const row: ExamRegRow = {
      id: r.id,
      studentId: r.studentId,
      candidateName: r.candidateName,
      className: r.className,
      examNumber: r.examNumber,
      amountDue: r.amountDue.toNumber(),
      paid1: r.paid1.toNumber(),
      paid2: r.paid2.toNumber(),
      paid3: r.paid3.toNumber(),
      paid1At: r.paid1At?.toISOString() ?? null,
      paid2At: r.paid2At?.toISOString() ?? null,
      paid3At: r.paid3At?.toISOString() ?? null,
    };
    const st = statusOf(row.amountDue, row.paid1 + row.paid2 + row.paid3);
    if (st === "PAID") full.push(row);
    else if (st === "PART") part.push(row);
    else unpaid += 1;
  }
  return { full, part, unpaid };
}

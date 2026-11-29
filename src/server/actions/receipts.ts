"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { MAX_RECEIPTS } from "@/lib/receipt-limits";

// One row per payment, with everything a printed receipt needs.
export type ReceiptRow = {
  id: string;
  receiptNo: string;
  paidAt: string; // ISO date-time
  amount: number;
  method: string;
  reference: string | null;
  note: string | null;
  studentName: string;
  admissionNo: string;
  className: string;
  feeName: string;
  invoiceNo: string;
  termName: string | null;
  invoiceTotal: number;
  // Total paid on this invoice up to and including THIS payment, and what was
  // still owing right after it. (So a receipt reprinted later never changes.)
  paidAfterThis: number;
  balanceAfterThis: number;
  // Every payment on this invoice up to and including THIS one, oldest first
  // (how the fee was paid, bit by bit).
  history: { paidAt: string; amount: number }[];
  receivedBy: string;
};

export type ReceiptFilters = {
  from?: string; // YYYY-MM-DD (Nigerian date)
  to?: string; // YYYY-MM-DD
  classId?: string;
  q?: string;
};


const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function lagosStart(day: string) {
  return new Date(`${day}T00:00:00+01:00`);
}
function lagosEnd(day: string) {
  return new Date(`${day}T23:59:59.999+01:00`);
}

export async function getReceipts(filters: ReceiptFilters = {}) {
  const session = await auth();
  // Fee receipts are for the Admin and the Accountant only
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const and: Prisma.PaymentWhereInput[] = [];

  if (filters.from && DATE_PATTERN.test(filters.from)) {
    and.push({ paidAt: { gte: lagosStart(filters.from) } });
  }
  if (filters.to && DATE_PATTERN.test(filters.to)) {
    and.push({ paidAt: { lte: lagosEnd(filters.to) } });
  }
  if (filters.classId) {
    and.push({ invoice: { student: { classId: filters.classId } } });
  }

  // Every typed word must match the receipt no, invoice no, name or admission no
  const words = (filters.q ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
  for (const word of words) {
    and.push({
      OR: [
        { receiptNo: { contains: word, mode: "insensitive" } },
        { invoice: { number: { contains: word, mode: "insensitive" } } },
        { invoice: { student: { firstName: { contains: word, mode: "insensitive" } } } },
        { invoice: { student: { lastName: { contains: word, mode: "insensitive" } } } },
        { invoice: { student: { admissionNo: { contains: word, mode: "insensitive" } } } },
      ],
    });
  }

  const payments = await db.payment.findMany({
    where: and.length ? { AND: and } : {},
    orderBy: [{ paidAt: "desc" }, { receiptNo: "desc" }],
    take: MAX_RECEIPTS + 1,
    select: {
      id: true,
      receiptNo: true,
      amount: true,
      method: true,
      reference: true,
      note: true,
      paidAt: true,
      invoiceId: true,
      receivedBy: { select: { firstName: true, lastName: true } },
      invoice: {
        select: {
          number: true,
          description: true,
          amount: true,
          feeStructure: { select: { name: true } },
          term: { select: { name: true } },
          student: {
            select: {
              firstName: true,
              lastName: true,
              admissionNo: true,
              class: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const truncated = payments.length > MAX_RECEIPTS;
  const shown = truncated ? payments.slice(0, MAX_RECEIPTS) : payments;

  // All payments on the same invoices, to work out "paid so far" at each receipt
  const invoiceIds = Array.from(new Set(shown.map((p) => p.invoiceId)));
  const siblings = invoiceIds.length
    ? await db.payment.findMany({
        where: { invoiceId: { in: invoiceIds } },
        select: { id: true, invoiceId: true, amount: true, paidAt: true, receiptNo: true },
      })
    : [];

  const byInvoice = new Map<string, typeof siblings>();
  for (const s of siblings) {
    const list = byInvoice.get(s.invoiceId) ?? [];
    list.push(s);
    byInvoice.set(s.invoiceId, list);
  }

  const receipts: ReceiptRow[] = shown.map((p) => {
    const mine = p.paidAt.getTime();
    let paidAfterThis = 0;
    const earlier: typeof siblings = [];
    for (const s of byInvoice.get(p.invoiceId) ?? []) {
      const theirs = s.paidAt.getTime();
      const isEarlierOrSame =
        theirs < mine || (theirs === mine && s.receiptNo <= p.receiptNo);
      if (isEarlierOrSame) {
        paidAfterThis += Number(s.amount);
        earlier.push(s);
      }
    }
    earlier.sort(
      (a, b) =>
        a.paidAt.getTime() - b.paidAt.getTime() ||
        a.receiptNo.localeCompare(b.receiptNo)
    );
    const invoiceTotal = Number(p.invoice.amount);
    const student = p.invoice.student;

    return {
      id: p.id,
      receiptNo: p.receiptNo,
      paidAt: p.paidAt.toISOString(),
      amount: Number(p.amount),
      method: String(p.method),
      reference: p.reference,
      note: p.note,
      studentName: `${student.lastName} ${student.firstName}`,
      admissionNo: student.admissionNo,
      className: student.class?.name ?? "—",
      feeName: p.invoice.description || p.invoice.feeStructure?.name || p.invoice.number,
      invoiceNo: p.invoice.number,
      termName: p.invoice.term?.name ?? null,
      invoiceTotal,
      paidAfterThis,
      balanceAfterThis: Math.max(0, invoiceTotal - paidAfterThis),
      history: earlier.map((e) => ({
        paidAt: e.paidAt.toISOString(),
        amount: Number(e.amount),
      })),
      receivedBy: p.receivedBy
        ? `${p.receivedBy.firstName} ${p.receivedBy.lastName}`
        : "—",
    };
  });

  return { receipts, truncated };
}

// Class list for the receipts filter (and the Fees page). The general
// getClasses() does not allow the Accountant, so fees pages use this one.
export async function getClassesForFees() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) return [];
  return db.class.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

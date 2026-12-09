"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { InvoiceStatus, PaymentMethod } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { Decimal } from "@prisma/client/runtime/library";

// Students, parents and the School Manager must never read school-wide fee data
async function requireNotStudentOrParent() {
  const session = await auth();
  if (!session?.user || ["STUDENT", "PARENT", "MANAGER", "REGISTRAR"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return session;
}

// ─────────────────────────────────────────────
// FEE STRUCTURES
// ─────────────────────────────────────────────

export async function createFeeStructure(data: {
  name: string;
  academicYearId: string;
  termId?: string;
  classId?: string;
  amount: number;
  dueDate: string;
  autoGenerate?: boolean;
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const structure = await db.feeStructure.create({
    data: {
      name: data.name,
      academicYearId: data.academicYearId,
      termId: data.termId || null,
      classId: data.classId || null,
      amount: new Decimal(data.amount),
      dueDate: new Date(data.dueDate),
      autoGenerate: data.autoGenerate ?? true,
    },
  });

  revalidatePath("/dashboard/fees");
  return structure;
}

export async function updateFeeStructure(
  id: string,
  data: { name?: string; amount?: number; dueDate?: string }
) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  await db.feeStructure.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name.trim() }),
      ...(data.amount !== undefined && { amount: new Decimal(data.amount) }),
      ...(data.dueDate !== undefined && { dueDate: new Date(data.dueDate) }),
    },
  });

  revalidatePath("/dashboard/fees");
}

export async function hideFeeStructure(id: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const structure = await db.feeStructure.findUnique({
    where: { id },
    include: { _count: { select: { invoices: true } } },
  });
  if (!structure) throw new Error("Fee not found");

  if (structure._count.invoices > 0) {
    throw new Error(
      "This fee already has invoices. Edit the amount instead of hiding it, or keep it for records."
    );
  }

  await db.feeStructure.delete({ where: { id } });
  revalidatePath("/dashboard/fees");
}

export async function getFeeStructures() {
  await requireNotStudentOrParent();

  return db.feeStructure.findMany({
    include: {
      academicYear: true,
      term: true,
      class: true,
      _count: { select: { invoices: true } },
    },
    orderBy: { dueDate: "desc" },
  });
}

// ─────────────────────────────────────────────
// AUTO-GENERATE INVOICES
// ─────────────────────────────────────────────

export async function generateInvoicesForStructure(
  feeStructureId: string,
  classIds?: string[]
) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const structure = await db.feeStructure.findUnique({
    where: { id: feeStructureId },
    include: { class: true },
  });
  if (!structure) throw new Error("Fee structure not found");

  // Decide which classes receive this fee
  let targetClassIds: string[];

  if (structure.classId) {
    // Fee was created for one specific class
    targetClassIds = [structure.classId];
  } else {
    // Fee is for "All Classes": the person must choose the classes
    targetClassIds = (classIds || []).filter(Boolean);
    if (targetClassIds.length === 0) {
      throw new Error("Please choose at least one class for this fee.");
    }
  }

  const students = await db.student.findMany({
    where: {
      status: "ACTIVE",
      classId: { in: targetClassIds },
    },
  });

  // Students who already have an invoice for this fee
  const existingInvoices = await db.invoice.findMany({
    where: { feeStructureId: structure.id },
    select: { studentId: true },
  });
  const alreadyInvoiced = new Set(existingInvoices.map((i) => i.studentId));

  // Next invoice number, based on the highest number already used
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const last = await db.invoice.findFirst({
    where: { number: { startsWith: prefix } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  let sequence = last ? parseInt(last.number.slice(prefix.length), 10) || 0 : 0;

  let created = 0;

  for (const student of students) {
    if (alreadyInvoiced.has(student.id)) continue;

    sequence += 1;
    const number = `${prefix}${String(sequence).padStart(5, "0")}`;

    await db.invoice.create({
      data: {
        number,
        studentId: student.id,
        feeStructureId: structure.id,
        termId: structure.termId,
        description: structure.name,
        amount: structure.amount,
        amountPaid: 0,
        status: "UNPAID",
        dueDate: structure.dueDate,
      },
    });
    created++;
  }

  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard");
  return { created };
}

// Removes UNPAID invoices of one fee that have no payment recorded.
// Invoices that already received any payment are never touched.
export async function clearUnpaidInvoices(feeStructureId: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const result = await db.invoice.deleteMany({
    where: {
      feeStructureId,
      status: { in: ["UNPAID", "OVERDUE"] },
      payments: { none: {} },
    },
  });

  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard");
  return { deleted: result.count };
}

// ─────────────────────────────────────────────
// INVOICES
// ─────────────────────────────────────────────

export async function getInvoices(filters?: {
  status?: InvoiceStatus;
  studentId?: string;
  classId?: string;
}) {
  await requireNotStudentOrParent();

  return db.invoice.findMany({
    where: {
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.studentId ? { studentId: filters.studentId } : {}),
      ...(filters?.classId
        ? { student: { classId: filters.classId } }
        : {}),
    },
    include: {
      student: { include: { class: true } },
      feeStructure: true,
      term: true,
      payments: true,
    },
    orderBy: { issuedAt: "desc" },
  });
}

export async function getInvoiceById(id: string) {
  await requireNotStudentOrParent();

  return db.invoice.findUnique({
    where: { id },
    include: {
      student: { include: { class: true, guardians: { include: { parent: { include: { user: true } } } } } },
      feeStructure: true,
      term: true,
      payments: { include: { receivedBy: true }, orderBy: { paidAt: "desc" } },
    },
  });
}

// ─────────────────────────────────────────────
// PAYMENTS + RECEIPTS
// ─────────────────────────────────────────────

export async function recordPayment(data: {
  invoiceId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  note?: string;
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const invoice = await db.invoice.findUnique({
    where: { id: data.invoiceId },
    include: {
      student: {
        include: {
          guardians: { include: { parent: { include: { user: true } } } },
        },
      },
    },
  });
  if (!invoice) throw new Error("Invoice not found");

  const payAmount = new Decimal(data.amount);
  const newPaid = new Decimal(invoice.amountPaid).plus(payAmount);
  const total = new Decimal(invoice.amount);

  let newStatus: InvoiceStatus = "PARTIALLY_PAID";
  if (newPaid.greaterThanOrEqualTo(total)) {
    newStatus = "PAID";
  } else if (newPaid.equals(0)) {
    newStatus = "UNPAID";
  }

  // Generate receipt number
  const year = new Date().getFullYear();
  const count = await db.payment.count();
  const receiptNo = `RCP-${year}-${String(count + 1).padStart(5, "0")}`;

  const payment = await db.payment.create({
    data: {
      invoiceId: data.invoiceId,
      receiptNo,
      amount: payAmount,
      method: data.method,
      reference: data.reference || null,
      note: data.note || null,
      receivedById: session.user.id,
    },
  });

  await db.invoice.update({
    where: { id: data.invoiceId },
    data: {
      amountPaid: newPaid,
      status: newStatus,
    },
  });

  // Notify parents + admins (in-app + email + SMS)
  const { notifyPayment, sendSms, normalizeNgPhone } = await import("@/lib/notify");
  const studentName = `${invoice.student.firstName} ${invoice.student.lastName}`;
  const amountStr = `₦${data.amount.toLocaleString()}`;
  const balanceStr = `₦${total.minus(newPaid).toNumber().toLocaleString()}`;

  // Parent SMS: only when the proprietor has turned "text parents when a payment is recorded" on.
  try {
    const settings = await db.schoolSettings.findFirst({ select: { smsOnPayment: true } });
    const phone = normalizeNgPhone(invoice.student.parentPhone);
    if (settings?.smsOnPayment && phone) {
      const plain = (n: number) => "N" + Math.round(n).toLocaleString("en-NG");
      const first = invoice.student.firstName;
      const linkedGuardian = invoice.student.guardians.find((guardian) => normalizeNgPhone(guardian.parent.user.phone) === phone);
      await sendSms({
        to: phone,
        message: `Glory Schools: payment of ${plain(data.amount)} received for ${first}. Receipt ${receiptNo}. Balance: ${plain(total.minus(newPaid).toNumber())}.`,
        category: "SCHOOL_FEES",
        userId: linkedGuardian?.parent.userId,
      });
    }
  } catch (e) {
    console.error("[payment-sms] failed", e);
  }

  for (const g of invoice.student.guardians) {
    await db.notification.create({
      data: {
        userId: g.parent.userId,
        type: "PAYMENT_RECEIVED",
        title: `Payment received — ${receiptNo}`,
        message: `Payment of ${amountStr} received for ${studentName} (${invoice.number}). New balance: ${balanceStr}`,
        link: "/dashboard/my-children",
      },
    });
    notifyPayment({
      recipientEmail: g.parent.user.email,
      recipientUserId: g.parent.userId,
      // No SMS here: parent texts are sent below, only when the owner has switched them on
      recipientPhone: null,
      studentName,
      amount: amountStr,
      receiptNo,
      balance: balanceStr,
    }).catch(() => {});
  }

  const admins = await db.user.findMany({
    where: { role: { in: ["ADMIN", "MANAGER"] }, isActive: true },
    select: { id: true, email: true, phone: true },
  });
  for (const admin of admins) {
    await db.notification.create({
      data: {
        userId: admin.id,
        type: "PAYMENT_RECEIVED",
        title: `Payment received — ${receiptNo}`,
        message: `${studentName} paid ${amountStr} for ${invoice.description || invoice.number}`,
        link: `/dashboard/fees?invoice=${invoice.id}`,
      },
    });
    notifyPayment({
      recipientEmail: admin.email,
      recipientPhone: admin.phone,
      recipientUserId: admin.id,
      studentName,
      amount: amountStr,
      receiptNo,
      balance: balanceStr,
    }).catch(() => {});
  }

  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard");
  return { payment, receiptNo, newStatus };
}

// ─────────────────────────────────────────────
// SCHOLARSHIP (stored as WAIVED: no money is paid, so it never counts as
// collected, never shows as a debtor, and is left out of the pie totals)
// ─────────────────────────────────────────────

export async function grantScholarship(data: { invoiceId: string; note?: string }) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const invoice = await db.invoice.findUnique({ where: { id: data.invoiceId } });
  if (!invoice) throw new Error("Invoice not found");
  // These two are expected refusals, so they are returned (not thrown). In production a
  // thrown server-action error is replaced by a generic message and logged as a crash.
  if (invoice.status === "WAIVED") return { ok: false as const, error: "This fee is already marked as scholarship." };
  if (new Decimal(invoice.amountPaid).greaterThan(0)) {
    return { ok: false as const, error: "Some payment was already recorded on this fee, so it cannot be changed to scholarship." };
  }

  const note = data.note?.trim();
  await db.invoice.update({
    where: { id: data.invoiceId },
    data: {
      status: "WAIVED",
      ...(note ? { description: `${invoice.description || invoice.number} (Scholarship: ${note})` } : {}),
    },
  });

  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard");
  return { ok: true as const };
}

export async function revokeScholarship(invoiceId: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }

  const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw new Error("Invoice not found");
  if (invoice.status !== "WAIVED") throw new Error("This fee is not a scholarship.");

  await db.invoice.update({
    where: { id: invoiceId },
    data: { status: new Decimal(invoice.amountPaid).greaterThan(0) ? "PARTIALLY_PAID" : "UNPAID" },
  });

  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard");
  return { ok: true };
}

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────

export async function getAcademicYears() {
  return db.academicYear.findMany({ orderBy: { startDate: "desc" } });
}

export async function getTerms(academicYearId?: string) {
  return db.term.findMany({
    where: academicYearId ? { academicYearId } : undefined,
    orderBy: { startDate: "asc" },
  });
}

export async function getFeeStats() {
  const feeSession = await auth();
  if (!feeSession?.user || !["ADMIN", "ACCOUNTANT"].includes(feeSession.user.role)) {
    throw new Error("Unauthorized");
  }

  const [totalInvoiced, totalPaid, unpaidCount, overdueCount] = await Promise.all([
    db.invoice.aggregate({ _sum: { amount: true } }),
    db.invoice.aggregate({ _sum: { amountPaid: true } }),
    db.invoice.count({ where: { status: "UNPAID" } }),
    db.invoice.count({ where: { status: "OVERDUE" } }),
  ]);

  return {
    totalInvoiced: totalInvoiced._sum.amount?.toNumber() || 0,
    totalPaid: totalPaid._sum.amountPaid?.toNumber() || 0,
    unpaidCount,
    overdueCount,
  };
}

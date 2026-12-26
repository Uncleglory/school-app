"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { allocatePayment } from "@/lib/term-fees";
import { InvoiceStatus, PaymentMethod, Prisma } from "@prisma/client";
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

  // Oldest debt first: if an earlier term is still owing, the money goes there first.
  const owed = await owedItems(db, invoice.studentId);
  const chosen = owed.find((o) => o.invoiceId === data.invoiceId);
  if (chosen && owed.some((o) => o.termStart < chosen.termStart)) {
    const result = await recordTermPayment({
      studentId: invoice.studentId,
      amount: data.amount,
      method: data.method,
      reference: data.reference,
      note: data.note,
    });
    if (!result.ok) throw new Error(result.error);
    const first = result.receipts[0];
    return { payment: { id: first.paymentId }, receiptNo: first.receiptNo, newStatus: first.status };
  }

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
    where: { role: "ADMIN", isActive: true },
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
// TERM PAYMENT: one amount per student, shared across unpaid fees, oldest term first
// ─────────────────────────────────────────────

async function owedItems(client: Prisma.TransactionClient, studentId: string) {
  const rows = await client.invoice.findMany({
    where: { studentId, status: { not: "WAIVED" } },
    include: { term: true },
  });
  return rows
    .map((r) => ({
      invoiceId: r.id,
      label: `${r.term?.name ?? "Earlier fee"}: ${r.description || r.number}`,
      termStart: r.term?.startDate.toISOString() ?? "",
      issuedAt: r.issuedAt.toISOString(),
      balance: Number(r.amount) - Number(r.amountPaid),
      amount: Number(r.amount),
      amountPaid: Number(r.amountPaid),
    }))
    .filter((r) => r.balance > 0);
}

export async function recordTermPayment(data: {
  studentId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  note?: string;
}) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  const userId = session.user.id;
  if (!Number.isFinite(data.amount) || data.amount <= 0) {
    return { ok: false as const, error: "Please enter the amount paid." };
  }

  let outcome;
  try {
    outcome = await db.$transaction(
      async (tx) => {
        // Stops a double click or retry from recording the same money twice
        const recent = await tx.payment.aggregate({
          where: {
            invoice: { studentId: data.studentId },
            receivedById: userId,
            paidAt: { gte: new Date(Date.now() - 60 * 1000) },
          },
          _sum: { amount: true },
        });
        if (Number(recent._sum.amount ?? 0) === data.amount) {
          return { ok: false as const, error: "This same payment was just recorded. Check the receipts before trying again." };
        }

        const owed = await owedItems(tx, data.studentId);
        const totalOwed = owed.reduce((sum, o) => sum + o.balance, 0);
        const { parts, extra } = allocatePayment(owed, data.amount);
        if (extra > 0) {
          return {
            ok: false as const,
            error: `That is more than the total owing (₦${totalOwed.toLocaleString("en-NG")}). Nothing was recorded.`,
          };
        }

        const year = new Date().getFullYear();
        const prefix = `RCP-${year}-`;
        const last = await tx.payment.findFirst({
          where: { receiptNo: { startsWith: prefix } },
          orderBy: { receiptNo: "desc" },
          select: { receiptNo: true },
        });
        let sequence = Math.max(
          await tx.payment.count(),
          last ? parseInt(last.receiptNo.slice(prefix.length), 10) || 0 : 0
        );

        const receipts: { paymentId: string; receiptNo: string; label: string; amount: number; status: InvoiceStatus }[] = [];
        for (const { item, pay } of parts) {
          sequence += 1;
          const receiptNo = `${prefix}${String(sequence).padStart(5, "0")}`;
          const payment = await tx.payment.create({
            data: {
              invoiceId: item.invoiceId,
              receiptNo,
              amount: new Decimal(pay),
              method: data.method,
              reference: data.reference || null,
              note: data.note || null,
              receivedById: userId,
            },
          });
          const newPaid = new Decimal(item.amountPaid).plus(pay);
          const status: InvoiceStatus = newPaid.greaterThanOrEqualTo(item.amount) ? "PAID" : "PARTIALLY_PAID";
          await tx.invoice.update({ where: { id: item.invoiceId }, data: { amountPaid: newPaid, status } });
          receipts.push({ paymentId: payment.id, receiptNo, label: item.label, amount: pay, status });
        }

        return { ok: true as const, receipts, balance: totalOwed - data.amount };
      },
      { isolationLevel: "Serializable", timeout: 20000 }
    );
  } catch (error) {
    console.error("[term-payment] failed", error);
    return { ok: false as const, error: "The payment could not be recorded. Nothing was saved. Please try again." };
  }

  if (!outcome.ok) return outcome;

  // Alerts must never undo a saved payment
  try {
    await sendTermPaymentAlerts(data.studentId, data.amount, outcome.receipts[0].receiptNo, outcome.balance);
  } catch (error) {
    console.error("[term-payment] alerts failed", error);
  }

  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard/fees/terms");
  revalidatePath("/dashboard");
  return outcome;
}

async function sendTermPaymentAlerts(studentId: string, amount: number, receiptNo: string, balance: number) {
  const student = await db.student.findUnique({
    where: { id: studentId },
    include: { guardians: { include: { parent: { include: { user: true } } } } },
  });
  if (!student) return;

  const { notifyPayment, sendSms, normalizeNgPhone } = await import("@/lib/notify");
  const studentName = `${student.firstName} ${student.lastName}`;
  const amountStr = `₦${amount.toLocaleString()}`;
  const balanceStr = `₦${balance.toLocaleString()}`;

  const settings = await db.schoolSettings.findFirst({ select: { smsOnPayment: true } });
  const phone = normalizeNgPhone(student.parentPhone);
  if (settings?.smsOnPayment && phone) {
    const plain = (n: number) => "N" + Math.round(n).toLocaleString("en-NG");
    const linked = student.guardians.find((g) => normalizeNgPhone(g.parent.user.phone) === phone);
    await sendSms({
      to: phone,
      message: `Glory Schools: payment of ${plain(amount)} received for ${student.firstName}. Receipt ${receiptNo}. Balance: ${plain(balance)}.`,
      category: "SCHOOL_FEES",
      userId: linked?.parent.userId,
    });
  }

  for (const g of student.guardians) {
    await db.notification.create({
      data: {
        userId: g.parent.userId,
        type: "PAYMENT_RECEIVED",
        title: `Payment received — ${receiptNo}`,
        message: `Payment of ${amountStr} received for ${studentName}. New balance: ${balanceStr}`,
        link: "/dashboard/my-children",
      },
    });
    notifyPayment({
      recipientEmail: g.parent.user.email,
      recipientUserId: g.parent.userId,
      recipientPhone: null,
      studentName,
      amount: amountStr,
      receiptNo,
      balance: balanceStr,
    }).catch(() => {});
  }

  const admins = await db.user.findMany({
    where: { role: "ADMIN", isActive: true },
    select: { id: true, email: true, phone: true },
  });
  for (const admin of admins) {
    await db.notification.create({
      data: {
        userId: admin.id,
        type: "PAYMENT_RECEIVED",
        title: `Payment received — ${receiptNo}`,
        message: `${studentName} paid ${amountStr}. Total still owing: ${balanceStr}`,
        link: "/dashboard/fees/terms",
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


// ─────────────────────────────────────────────
// ADMIN INVOICE MAINTENANCE — edits are audited; paid invoices cannot be deleted
// ─────────────────────────────────────────────

export async function adminUpdateInvoice(data: {
  invoiceId: string;
  description: string;
  amount: number;
  issuedAt: string;
  dueDate: string;
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") throw new Error("Only an administrator can edit fee records.");
  if (!Number.isFinite(data.amount) || data.amount < 0) throw new Error("Enter a valid fee amount.");
  const issuedAt = new Date(data.issuedAt);
  const dueDate = new Date(data.dueDate);
  if (!data.issuedAt || Number.isNaN(issuedAt.getTime())) throw new Error("Enter a valid issue date.");
  if (!data.dueDate || Number.isNaN(dueDate.getTime())) throw new Error("Enter a valid due date.");
  const invoice = await db.invoice.findUnique({ where: { id: data.invoiceId }, include: { payments: true } });
  if (!invoice) throw new Error("Fee record not found.");
  if (new Decimal(data.amount).lessThan(invoice.amountPaid)) {
    throw new Error("The fee amount cannot be lower than the payments already received.");
  }
  const oldValue = {
    description: invoice.description,
    amount: invoice.amount.toString(),
    issuedAt: invoice.issuedAt.toISOString(),
    dueDate: invoice.dueDate.toISOString(),
  };
  const nextStatus: InvoiceStatus = invoice.status === "WAIVED"
    ? "WAIVED"
    : new Decimal(data.amount).equals(invoice.amountPaid)
      ? "PAID"
      : new Decimal(invoice.amountPaid).greaterThan(0)
        ? "PARTIALLY_PAID"
        : "UNPAID";
  await db.$transaction(async (tx) => {
    await tx.invoice.update({
      where: { id: data.invoiceId },
      data: {
        description: data.description.trim() || null,
        amount: new Decimal(data.amount),
        issuedAt,
        dueDate,
        status: nextStatus,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "UPDATE",
        entity: "Invoice",
        entityId: invoice.id,
        meta: { invoiceNumber: invoice.number, before: oldValue, after: {
          description: data.description.trim() || null,
          amount: data.amount,
          issuedAt: issuedAt.toISOString(),
          dueDate: dueDate.toISOString(),
        } },
      },
    });
  });
  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard/fees/terms");
  revalidatePath("/dashboard");
  return { ok: true as const };
}

export async function adminDeleteInvoice(invoiceId: string) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") throw new Error("Only an administrator can delete fee records.");
  const invoice = await db.invoice.findUnique({ where: { id: invoiceId }, include: { payments: true } });
  if (!invoice) throw new Error("Fee record not found.");
  if (invoice.payments.length > 0 || new Decimal(invoice.amountPaid).greaterThan(0)) {
    throw new Error("This fee has payment history. It cannot be deleted; edit it or retain it for the financial audit trail.");
  }
  await db.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "DELETE",
        entity: "Invoice",
        entityId: invoice.id,
        meta: {
          invoiceNumber: invoice.number,
          studentId: invoice.studentId,
          termId: invoice.termId,
          description: invoice.description,
          amount: invoice.amount.toString(),
          issuedAt: invoice.issuedAt.toISOString(),
          dueDate: invoice.dueDate.toISOString(),
          reason: "Administrator deleted an unpaid invoice with no payment records.",
        },
      },
    });
    await tx.invoice.delete({ where: { id: invoiceId } });
  });
  revalidatePath("/dashboard/fees");
  revalidatePath("/dashboard/fees/terms");
  revalidatePath("/dashboard");
  return { ok: true as const };
}

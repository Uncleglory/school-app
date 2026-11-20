import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { cliError, cliJson, parsePagination, requireCliReadAccess } from "@/lib/cli-read-auth";

export const dynamic = "force-dynamic";

const INVOICE_STATUSES = new Set(["UNPAID", "PARTIALLY_PAID", "PAID", "OVERDUE", "WAIVED"]);

export async function GET(request: NextRequest) {
  const access = await requireCliReadAccess(["ADMIN", "ACCOUNTANT"]);
  if (!access.ok) return access.response;

  const params = request.nextUrl.searchParams;
  const pagination = parsePagination(params);
  if (!pagination) {
    return cliError("INVALID_QUERY", "page must be positive and pageSize must be between 1 and 50.", 400);
  }

  const q = params.get("q")?.trim() ?? "";
  const status = params.get("status")?.trim().toUpperCase();
  const classId = params.get("classId")?.trim();
  if (q.length > 100 || (status && !INVOICE_STATUSES.has(status)) ||
      (classId && classId.length > 100)) {
    return cliError("INVALID_QUERY", "One or more filters are invalid.", 400);
  }

  const where = {
    ...(status ? { status: status as "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "WAIVED" } : {}),
    ...(classId ? { student: { classId } } : {}),
    ...(q ? {
      OR: [
        { number: { contains: q, mode: "insensitive" as const } },
        { student: { firstName: { contains: q, mode: "insensitive" as const } } },
        { student: { lastName: { contains: q, mode: "insensitive" as const } } },
        { student: { admissionNo: { contains: q, mode: "insensitive" as const } } },
      ],
    } : {}),
  };

  try {
    const [total, invoices, grouped] = await Promise.all([
      db.invoice.count({ where }),
      db.invoice.findMany({
        where,
        orderBy: [{ issuedAt: "desc" }, { number: "desc" }],
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          number: true,
          description: true,
          amount: true,
          amountPaid: true,
          status: true,
          dueDate: true,
          issuedAt: true,
          student: {
            select: {
              id: true,
              admissionNo: true,
              firstName: true,
              lastName: true,
              otherName: true,
              class: { select: { id: true, name: true } },
            },
          },
          payments: {
            orderBy: { paidAt: "desc" },
            select: {
              id: true,
              receiptNo: true,
              amount: true,
              method: true,
              reference: true,
              paidAt: true,
            },
          },
        },
      }),
      db.invoice.groupBy({ by: ["status"], where, _count: { _all: true } }),
    ]);

    const statusCounts = Object.fromEntries(grouped.map((item) => [item.status, item._count._all]));
    const data = invoices.map((invoice) => ({
      ...invoice,
      amount: invoice.amount.toString(),
      amountPaid: invoice.amountPaid.toString(),
      balance: (invoice.amount.minus(invoice.amountPaid)).toString(),
      payments: invoice.payments.map((payment) => ({
        ...payment,
        amount: payment.amount.toString(),
      })),
    }));

    return cliJson({
      data,
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      summary: {
        paid: statusCounts.PAID ?? 0,
        partiallyPaid: statusCounts.PARTIALLY_PAID ?? 0,
        owing: (statusCounts.UNPAID ?? 0) + (statusCounts.OVERDUE ?? 0),
        waived: statusCounts.WAIVED ?? 0,
      },
    });
  } catch {
    return cliError("INTERNAL_ERROR", "Unable to retrieve fee invoices.", 500);
  }
}

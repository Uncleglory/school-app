import { NextResponse } from "next/server";
import { z } from "zod";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, lagosToday } from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

const LIBRARY_ROLES: Role[] = ["ADMIN", "MANAGER", "TEACHER", "STAFF", "LIBRARIAN"];
const querySchema = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  includeLoans: z.coerce.boolean().default(true),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, LIBRARY_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid library search or page." }, { status: 400 });

  const today = lagosToday();
  const bookWhere = parsed.data.search ? {
    OR: [
      { title: { contains: parsed.data.search, mode: "insensitive" as const } },
      { author: { contains: parsed.data.search, mode: "insensitive" as const } },
      { isbn: { contains: parsed.data.search, mode: "insensitive" as const } },
      { category: { contains: parsed.data.search, mode: "insensitive" as const } },
    ],
  } : {};

  const [inventory, totalBooks, books, activeLoans, overdueLoans, loans] = await Promise.all([
    db.book.aggregate({ _sum: { totalCopies: true, availableCopies: true }, _count: { _all: true } }),
    db.book.count({ where: bookWhere }),
    db.book.findMany({
      where: bookWhere,
      select: {
        title: true,
        author: true,
        category: true,
        shelfLocation: true,
        totalCopies: true,
        availableCopies: true,
      },
      orderBy: { title: "asc" },
      skip: (parsed.data.page - 1) * parsed.data.pageSize,
      take: parsed.data.pageSize,
    }),
    db.bookLoan.count({ where: { status: { in: ["ACTIVE", "OVERDUE"] } } }),
    db.bookLoan.count({
      where: { status: { in: ["ACTIVE", "OVERDUE"] }, dueDate: { lt: today.date } },
    }),
    parsed.data.includeLoans
      ? db.bookLoan.findMany({
          where: { status: { in: ["ACTIVE", "OVERDUE"] } },
          select: {
            dueDate: true,
            status: true,
            book: { select: { title: true } },
            borrower: { select: { firstName: true, lastName: true, role: true } },
          },
          orderBy: { dueDate: "asc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    inventory: {
      titles: inventory._count._all,
      totalCopies: inventory._sum.totalCopies ?? 0,
      availableCopies: inventory._sum.availableCopies ?? 0,
      borrowedCopies: (inventory._sum.totalCopies ?? 0) - (inventory._sum.availableCopies ?? 0),
    },
    loans: { activeOrOverdue: activeLoans, overdueByDueDate: overdueLoans },
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    totalBooks,
    totalPages: Math.max(1, Math.ceil(totalBooks / parsed.data.pageSize)),
    hasMore: parsed.data.page * parsed.data.pageSize < totalBooks,
    books: books.map((book) => ({
      title: book.title,
      author: book.author,
      category: book.category,
      shelfLocation: book.shelfLocation,
      totalCopies: book.totalCopies,
      availableCopies: book.availableCopies,
    })),
    activeLoanRegister: loans.map((loan) => ({
      book: loan.book.title,
      borrower: [loan.borrower.firstName, loan.borrower.lastName].join(" "),
      borrowerRole: loan.borrower.role,
      dueDate: loan.dueDate.toISOString().slice(0, 10),
      status: loan.status,
      overdue: loan.dueDate < today.date,
    })),
    readOnly: true,
    message:
      "This report reads library inventory and current loans only. It does not lend, return, mark lost or edit books or loans. Borrower email and contact details are not returned.",
  });
}

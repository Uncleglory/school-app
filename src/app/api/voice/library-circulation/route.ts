import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, lagosToday } from "@/lib/voice-agent";
import { createVoiceLibraryApproval, verifyVoiceLibraryApproval } from "@/lib/voice-library-approval";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

const prepareLoan = z.object({
  action: z.literal("PREPARE_LOAN"),
  bookTitle: z.string().trim().min(2).max(160),
  author: z.string().trim().min(2).max(120).optional(),
  borrowerName: z.string().trim().min(3).max(120),
  dueDate: z.string().datetime({ offset: true }),
});
const prepareReturn = z.object({
  action: z.literal("PREPARE_RETURN"),
  bookTitle: z.string().trim().min(2).max(160),
  borrowerName: z.string().trim().min(3).max(120),
});
const commitSchema = z.object({
  action: z.enum(["COMMIT_LOAN", "COMMIT_RETURN"]),
  approvalToken: z.string().min(30).max(12000),
});

function fullName(user: { firstName: string; lastName: string }) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ");
}

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, ["ADMIN", "MANAGER", "LIBRARIAN"]);
  if ("error" in gate) return gate.error;
  const sessionToken = req.headers.get("x-voice-session") ?? "";
  const raw = await req.json().catch(() => null);

  const commit = commitSchema.safeParse(raw);
  if (commit.success) {
    const approval = verifyVoiceLibraryApproval(commit.data.approvalToken, gate.caller.userId, sessionToken);
    if (!approval || (commit.data.action === "COMMIT_LOAN" ? approval.action !== "LOAN" : approval.action !== "RETURN")) {
      return NextResponse.json({ error: "The library approval is invalid, expired or does not match this action. Nothing was changed." }, { status: 403 });
    }
    try {
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.bookId}))`;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
        const marker = "[voice-library:" + approval.nonce + "]";
        const used = await tx.auditLog.findFirst({
          where: { action: "VOICE_LIBRARY_CIRCULATION", meta: { path: ["marker"], equals: marker } },
          select: { id: true },
        });
        if (used) throw new Error("This library approval has already been used.");

        if (approval.action === "LOAN") {
          const book = await tx.book.findUnique({ where: { id: approval.bookId } });
          const borrower = await tx.user.findUnique({ where: { id: approval.borrowerId! }, select: { id: true, firstName: true, lastName: true, role: true, isActive: true } });
          if (!book || book.title !== approval.bookTitle || book.author !== approval.bookAuthor) throw new Error("The selected book record has changed.");
          if (!borrower || !borrower.isActive || fullName(borrower) !== approval.borrowerName || !["STUDENT", "TEACHER", "STAFF", "LIBRARIAN"].includes(borrower.role)) throw new Error("The borrower account is no longer eligible.");
          const available = await tx.book.updateMany({ where: { id: book.id, availableCopies: { gt: 0 } }, data: { availableCopies: { decrement: 1 } } });
          if (available.count !== 1) throw new Error("No copy is currently available. No loan was created.");
          const loan = await tx.bookLoan.create({ data: { bookId: book.id, borrowerId: borrower.id, dueDate: new Date(approval.dueDate!), status: "ACTIVE" } });
          await tx.auditLog.create({ data: { actorId: gate.caller.userId, action: "VOICE_LIBRARY_CIRCULATION", entity: "BookLoan", entityId: loan.id, meta: { marker, operation: "LOAN", bookTitle: book.title, borrower: approval.borrowerName, dueDate: approval.dueDate } } });
          return { operation: "loan", book: book.title, borrower: approval.borrowerName, dueDate: approval.dueDate };
        }

        const loan = await tx.bookLoan.findUnique({ where: { id: approval.loanId! }, include: { book: { select: { title: true, author: true } }, borrower: { select: { firstName: true, lastName: true } } } });
        if (!loan || loan.bookId !== approval.bookId || loan.status === "RETURNED" || loan.book.title !== approval.bookTitle || fullName(loan.borrower) !== approval.borrowerName) {
          throw new Error("The selected loan has changed or has already been returned.");
        }
        const updated = await tx.bookLoan.updateMany({ where: { id: loan.id, status: { in: ["ACTIVE", "OVERDUE"] } }, data: { status: "RETURNED", returnedAt: new Date() } });
        if (updated.count !== 1) throw new Error("This loan is no longer active.");
        await tx.book.update({ where: { id: loan.bookId }, data: { availableCopies: { increment: 1 } } });
        await tx.auditLog.create({ data: { actorId: gate.caller.userId, action: "VOICE_LIBRARY_CIRCULATION", entity: "BookLoan", entityId: loan.id, meta: { marker, operation: "RETURN", bookTitle: loan.book.title, borrower: approval.borrowerName } } });
        return { operation: "return", book: loan.book.title, borrower: approval.borrowerName };
      }, { isolationLevel: "Serializable" });
      revalidatePath("/dashboard/library");
      return NextResponse.json({ success: true, message: result.operation === "loan"
        ? result.book + " has been issued to " + result.borrower + ". Due date: " + result.dueDate + "."
        : result.book + " has been returned by " + result.borrower + ". One copy is available again." });
    } catch (error) {
      return NextResponse.json({ error: (error instanceof Error ? error.message : "The library action failed.") + " Check the Library page before retrying." }, { status: 409 });
    }
  }

  const loanInput = prepareLoan.safeParse(raw);
  if (loanInput.success) {
    const input = loanInput.data;
    const dueDate = new Date(input.dueDate);
    if (dueDate <= new Date()) return NextResponse.json({ error: "The due date must be in the future." }, { status: 400 });
    const books = await db.book.findMany({
      where: { title: { equals: input.bookTitle, mode: "insensitive" }, ...(input.author ? { author: { equals: input.author, mode: "insensitive" } } : {}) },
      select: { id: true, title: true, author: true, availableCopies: true, shelfLocation: true },
      take: 5,
    });
    if (books.length !== 1) return NextResponse.json({ error: books.length ? "More than one book matches. Give the author as well." : "No exact book title was found." , matches: books.map((b) => ({ title: b.title, author: b.author, availableCopies: b.availableCopies, shelf: b.shelfLocation })) }, { status: 409 });
    const book = books[0];
    if (book.availableCopies < 1) return NextResponse.json({ error: "No copy is currently available." }, { status: 409 });
    const borrowers = await db.user.findMany({
      where: { isActive: true, role: { in: ["STUDENT", "TEACHER", "STAFF", "LIBRARIAN"] },
        AND: input.borrowerName.split(/\s+/).map((part) => ({ OR: [
          { firstName: { contains: part, mode: "insensitive" } }, { lastName: { contains: part, mode: "insensitive" } },
        ] })) },
      select: { id: true, firstName: true, lastName: true, role: true },
      take: 8,
    });
    if (borrowers.length !== 1) return NextResponse.json({
      error: borrowers.length ? "More than one active borrower matches. Specify the borrower's full name." : "No active borrower account matches that name.",
      matches: borrowers.map((u) => ({ name: fullName(u), role: u.role })),
    }, { status: 409 });
    const borrower = borrowers[0];
    const approvalToken = createVoiceLibraryApproval(gate.caller.userId, sessionToken, {
      action: "LOAN", bookId: book.id, borrowerId: borrower.id, bookTitle: book.title, bookAuthor: book.author,
      borrowerName: fullName(borrower), dueDate: dueDate.toISOString(),
    });
    return NextResponse.json({ prepared: true, approvalToken, expiresInSeconds: 180,
      readback: { action: "issue book", book: book.title, author: book.author, borrower: fullName(borrower), borrowerRole: borrower.role, dueDate: dueDate.toISOString().slice(0, 10), copiesCurrentlyAvailable: book.availableCopies, shelfLocation: book.shelfLocation },
      confirmationInstruction: "Read every detail aloud, then ask for a separate clear spoken yes. Only then commit this exact loan." });
  }

  const returnInput = prepareReturn.safeParse(raw);
  if (!returnInput.success) return NextResponse.json({ error: "Provide an exact book title and borrower's full name for a loan or return." }, { status: 400 });
  const input = returnInput.data;
  const loans = await db.bookLoan.findMany({
    where: { status: { in: ["ACTIVE", "OVERDUE"] }, book: { title: { equals: input.bookTitle, mode: "insensitive" } },
      borrower: { AND: input.borrowerName.split(/\s+/).map((part) => ({ OR: [
        { firstName: { contains: part, mode: "insensitive" } }, { lastName: { contains: part, mode: "insensitive" } },
      ] })) } },
    include: { book: { select: { id: true, title: true, author: true } }, borrower: { select: { id: true, firstName: true, lastName: true } } },
    take: 8,
  });
  if (loans.length !== 1) return NextResponse.json({
    error: loans.length ? "More than one active loan matches. Specify the exact title and borrower's full name." : "No active loan matches those details.",
    matches: loans.map((l) => ({ book: l.book.title, author: l.book.author, borrower: fullName(l.borrower), dueDate: l.dueDate.toISOString().slice(0, 10) })),
  }, { status: 409 });
  const loan = loans[0];
  const approvalToken = createVoiceLibraryApproval(gate.caller.userId, sessionToken, {
    action: "RETURN", bookId: loan.book.id, loanId: loan.id, bookTitle: loan.book.title, bookAuthor: loan.book.author, borrowerName: fullName(loan.borrower),
  });
  return NextResponse.json({ prepared: true, approvalToken, expiresInSeconds: 180,
    readback: { action: "return book", book: loan.book.title, author: loan.book.author, borrower: fullName(loan.borrower), dueDate: loan.dueDate.toISOString().slice(0, 10), currentlyOverdue: loan.dueDate < lagosToday().date },
    confirmationInstruction: "Read every detail aloud, then ask for a separate clear spoken yes. Only then commit this exact return." });
}

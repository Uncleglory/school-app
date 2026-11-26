"use client";

import { useMemo, useState, useTransition } from "react";
import { createBook, loanBook, returnBook } from "@/server/actions/library";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatDate } from "@/lib/utils";
import { Plus, BookOpen, Search, LibraryBig, BookCopy, Users, Clock3, AlertTriangle } from "lucide-react";

type Book = {
  id: string; title: string; author: string; isbn: string | null;
  category: string | null; totalCopies: number; availableCopies: number;
  shelfLocation: string | null;
};
type Loan = {
  id: string; dueDate: string; status: string;
  book: { title: string; author: string };
  borrower: { firstName: string; lastName: string; email: string };
};
interface Props {
  books: Book[];
  loans: Loan[];
  borrowers: { id: string; firstName: string; lastName: string; email: string; role: string }[];
  userRole: string;
}

export function LibraryClient({ books, loans, borrowers, userRole }: Props) {
  const [tab, setTab] = useState<"books" | "loans">("books");
  const [isPending, startTransition] = useTransition();
  const [showAdd, setShowAdd] = useState(false);
  const [showLoan, setShowLoan] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const canManage = ["ADMIN", "MANAGER", "LIBRARIAN"].includes(userRole);

  const filteredBooks = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return books;
    return books.filter((book) =>
      [book.title, book.author, book.category ?? "", book.isbn ?? "", book.shelfLocation ?? ""]
        .some((value) => value.toLowerCase().includes(query))
    );
  }, [books, search]);

  const totalCopies = books.reduce((sum, book) => sum + book.totalCopies, 0);
  const availableCopies = books.reduce((sum, book) => sum + book.availableCopies, 0);
  const borrowedCopies = Math.max(0, totalCopies - availableCopies);
  const overdueLoans = loans.filter((loan) => loan.status === "OVERDUE").length;

  function handleAddBook(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await createBook({
          title: fd.get("title") as string,
          author: fd.get("author") as string,
          isbn: (fd.get("isbn") as string) || undefined,
          category: (fd.get("category") as string) || undefined,
          totalCopies: Number(fd.get("totalCopies") || 1),
          shelfLocation: (fd.get("shelfLocation") as string) || undefined,
        });
        setShowAdd(false);
        setMessage("Book added successfully.");
      } catch (err: any) { setMessage(err.message); }
    });
  }

  function handleLoan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await loanBook({
          bookId: fd.get("bookId") as string,
          borrowerId: fd.get("borrowerId") as string,
          dueDate: fd.get("dueDate") as string,
        });
        setShowLoan(false);
        setMessage("Book loaned successfully.");
      } catch (err: any) { setMessage(err.message); }
    });
  }

  function handleReturn(loanId: string) {
    startTransition(async () => {
      try { await returnBook(loanId); setMessage("Book returned successfully."); }
      catch (err: any) { setMessage(err.message); }
    });
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-2 -top-7 h-36 w-36 rounded-full border border-amber-300/20" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1 text-xs font-medium text-amber-200">
              <LibraryBig className="h-3.5 w-3.5" /> GLORY SCHOOLS · LIBRARY
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Library Management</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/80">
              Keep the school collection organised, track available copies and manage book circulation from one place.
            </p>
          </div>
          {canManage && <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => { setShowLoan(!showLoan); setShowAdd(false); }}>
              <BookCopy className="mr-2 h-4 w-4" /> Loan a book
            </Button>
            <Button className="bg-amber-400 text-slate-950 hover:bg-amber-300" onClick={() => { setShowAdd(!showAdd); setShowLoan(false); }}>
              <Plus className="mr-2 h-4 w-4" /> Add book
            </Button>
          </div>}
        </div>
        <div className="relative mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Book titles", value: books.length, icon: LibraryBig },
            { label: "Total copies", value: totalCopies, icon: BookCopy },
            { label: "Available now", value: availableCopies, icon: BookOpen },
            { label: "Currently borrowed", value: borrowedCopies, icon: Users },
          ].map((metric) => {
            const Icon = metric.icon;
            return <div key={metric.label} className="rounded-xl border border-white/10 bg-white/[0.08] p-3 backdrop-blur-sm sm:p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-blue-100/75"><span>{metric.label}</span><Icon className="h-4 w-4 text-amber-300" /></div>
              <p className="mt-2 text-2xl font-bold tabular-nums sm:text-3xl">{metric.value.toLocaleString()}</p>
            </div>;
          })}
        </div>
      </section>

      {message && <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
        <span>{message}</span><button className="font-medium underline" onClick={() => setMessage("")}>Dismiss</button>
      </div>}

      {overdueLoans > 0 && <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <AlertTriangle className="h-4 w-4 shrink-0" /> {overdueLoans} overdue {overdueLoans === 1 ? "loan needs" : "loans need"} attention.
      </div>}

      <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, author, category, ISBN or shelf…" className="h-11 rounded-xl bg-background pl-9" />
        </div>
        <div className="flex rounded-xl border bg-muted/40 p-1">
          <button onClick={() => setTab("books")} className={cn("rounded-lg px-4 py-2 text-sm font-medium transition", tab === "books" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            <BookOpen className="mr-2 inline h-4 w-4" /> Books ({books.length})
          </button>
          <button onClick={() => setTab("loans")} className={cn("rounded-lg px-4 py-2 text-sm font-medium transition", tab === "loans" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            <Clock3 className="mr-2 inline h-4 w-4" /> Active loans ({loans.length})
          </button>
        </div>
      </div>

      {showAdd && canManage && <Card className="rounded-2xl border-indigo-100 shadow-sm">
        <CardHeader><CardTitle className="text-base">Add a book to the collection</CardTitle></CardHeader>
        <CardContent><form onSubmit={handleAddBook} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5"><Label>Book title</Label><Input name="title" required placeholder="Enter book title" /></div>
          <div className="space-y-1.5"><Label>Author</Label><Input name="author" required placeholder="Author's name" /></div>
          <div className="space-y-1.5"><Label>ISBN</Label><Input name="isbn" placeholder="Optional ISBN" /></div>
          <div className="space-y-1.5"><Label>Category</Label><Input name="category" placeholder="Fiction / Science" /></div>
          <div className="space-y-1.5"><Label>Number of copies</Label><Input name="totalCopies" type="number" min="1" defaultValue={1} /></div>
          <div className="space-y-1.5"><Label>Shelf location</Label><Input name="shelfLocation" placeholder="e.g. A-12" /></div>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-3"><Button type="submit" disabled={isPending}>{isPending ? "Saving…" : "Save book"}</Button><Button type="button" variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button></div>
        </form></CardContent>
      </Card>}

      {showLoan && canManage && <Card className="rounded-2xl border-indigo-100 shadow-sm">
        <CardHeader><CardTitle className="text-base">Issue a library book</CardTitle></CardHeader>
        <CardContent><form onSubmit={handleLoan} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5"><Label>Select book</Label><select name="bookId" required className="flex h-10 w-full rounded-md border bg-background px-3 text-sm">
            {books.filter((b) => b.availableCopies > 0).map((b) => <option key={b.id} value={b.id}>{b.title} ({b.availableCopies} available)</option>)}
          </select></div>
          <div className="space-y-1.5"><Label>Borrower</Label><select name="borrowerId" required className="flex h-10 w-full rounded-md border bg-background px-3 text-sm">
            {borrowers.map((b) => <option key={b.id} value={b.id}>{b.lastName} {b.firstName} ({b.role})</option>)}
          </select></div>
          <div className="space-y-1.5"><Label>Return due date</Label><Input name="dueDate" type="date" required /></div>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-3"><Button type="submit" disabled={isPending || books.every((b) => b.availableCopies < 1)}>{isPending ? "Processing…" : "Confirm loan"}</Button><Button type="button" variant="outline" onClick={() => setShowLoan(false)}>Cancel</Button></div>
        </form></CardContent>
      </Card>}

      {tab === "books" && <Card className="overflow-hidden rounded-2xl shadow-sm">
        <CardHeader className="border-b bg-muted/20"><div className="flex items-center justify-between gap-3"><CardTitle className="text-base">School book register</CardTitle><span className="text-xs text-muted-foreground">{filteredBooks.length} of {books.length} titles</span></div></CardHeader>
        <CardContent className="p-0">
          {filteredBooks.length === 0 ? <div className="px-5 py-14 text-center"><BookOpen className="mx-auto h-9 w-9 text-muted-foreground/50" /><p className="mt-3 font-medium">{books.length ? "No matching books" : "Your library is ready for its first book"}</p><p className="mt-1 text-sm text-muted-foreground">{books.length ? "Try a different search term." : canManage ? "Add books to start building the school collection." : "No books have been added yet."}</p></div> :
          <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm">
            <thead><tr className="border-b bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-5 py-3 font-semibold">Book / Author</th><th className="px-4 py-3 font-semibold">Category</th><th className="px-4 py-3 font-semibold">Availability</th><th className="px-4 py-3 font-semibold">Shelf</th>
            </tr></thead>
            <tbody>{filteredBooks.map((b) => {
              const percent = b.totalCopies > 0 ? Math.round((b.availableCopies / b.totalCopies) * 100) : 0;
              return <tr key={b.id} className="border-b last:border-0 hover:bg-muted/20">
                <td className="px-5 py-4"><p className="font-semibold">{b.title}</p><p className="mt-0.5 text-xs text-muted-foreground">{b.author}{b.isbn ? ` · ISBN ${b.isbn}` : ""}</p></td>
                <td className="px-4 py-4 text-muted-foreground">{b.category || "Uncategorised"}</td>
                <td className="px-4 py-4"><div className="flex items-center gap-2"><span className={cn("min-w-12 font-semibold tabular-nums", b.availableCopies === 0 ? "text-red-600" : "text-emerald-700")}>{b.availableCopies}/{b.totalCopies}</span><div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", b.availableCopies === 0 ? "bg-red-500" : "bg-emerald-500")} style={{ width: `${percent}%` }} /></div></div><p className="mt-1 text-[11px] text-muted-foreground">{b.availableCopies === 0 ? "All copies issued" : `${percent}% available`}</p></td>
                <td className="px-4 py-4 text-muted-foreground">{b.shelfLocation || "—"}</td>
              </tr>;
            })}</tbody>
          </table></div>}
        </CardContent>
      </Card>}

      {tab === "loans" && <Card className="overflow-hidden rounded-2xl shadow-sm">
        <CardHeader className="border-b bg-muted/20"><div className="flex items-center justify-between gap-3"><CardTitle className="text-base">Book circulation register</CardTitle><span className="text-xs text-muted-foreground">{loans.length} active records</span></div></CardHeader>
        <CardContent className="p-0">
          {loans.length === 0 ? <div className="px-5 py-14 text-center"><BookCopy className="mx-auto h-9 w-9 text-muted-foreground/50" /><p className="mt-3 font-medium">No active loans</p><p className="mt-1 text-sm text-muted-foreground">Issued books will appear here for tracking.</p></div> :
          <div className="divide-y">{loans.map((loan) => <div key={loan.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><p className="font-semibold">{loan.book.title}</p><p className="mt-0.5 text-sm text-muted-foreground">{loan.book.author}</p><p className="mt-2 text-xs text-muted-foreground">Borrower: <span className="font-medium text-foreground">{loan.borrower.lastName} {loan.borrower.firstName}</span> · Due {formatDate(loan.dueDate)}</p></div>
            <div className="flex items-center gap-3"><span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", loan.status === "OVERDUE" ? "bg-red-100 text-red-800" : "bg-blue-100 text-blue-800")}>{loan.status}</span>{canManage && <Button size="sm" variant="outline" disabled={isPending} onClick={() => handleReturn(loan.id)}>Mark returned</Button>}</div>
          </div>)}</div>}
        </CardContent>
      </Card>}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { recordTermPayment } from "@/server/actions/fees";
import { allocatePayment, oldestFirst } from "@/lib/term-fees";
import { cn, formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Term = { id: string; name: string; start: string; active: boolean };
type Row = {
  invoiceId: string;
  studentId: string;
  name: string;
  className: string;
  admissionNo: string;
  termId: string | null;
  termName: string;
  termStart: string;
  issuedAt: string;
  amount: number;
  paid: number;
  waived: boolean;
};
type Receipt = { paymentId: string; receiptNo: string; label: string; amount: number };

const owing = (r: Row) => (r.waived ? 0 : Math.max(0, r.amount - r.paid));
const sum = (rows: Row[], f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);

export function TermFeesClient({ terms, rows }: { terms: Term[]; rows: Row[] }) {
  const router = useRouter();
  const [termId, setTermId] = useState((terms.find((t) => t.active) ?? terms[0])?.id ?? "");
  const [search, setSearch] = useState("");
  const [cls, setCls] = useState("");
  const [owingOnly, setOwingOnly] = useState(true);
  const [studentId, setStudentId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [error, setError] = useState("");
  const [done, setDone] = useState<Receipt[]>([]);
  const [pending, start] = useTransition();

  const term = terms.find((t) => t.id === termId);
  if (!term) return <p>No term has been set up yet.</p>;

  const earlier = (r: Row) => r.termStart < term.start;
  const inTerm = (r: Row) => r.termId === term.id;

  const byStudent = new Map<string, Row[]>();
  for (const r of rows) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r]);

  const students = Array.from(byStudent.entries())
    .map(([id, list]) => ({
      id,
      list,
      name: list[0].name,
      className: list[0].className,
      admissionNo: list[0].admissionNo,
      carried: sum(list.filter(earlier), owing),
      current: sum(list.filter(inTerm), owing),
      paid: sum(list.filter(inTerm), (r) => r.paid),
      billed: list.some(inTerm),
      waived: list.filter(inTerm).some((r) => r.waived),
    }))
    .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }) || a.name.localeCompare(b.name));

  const classes = Array.from(new Set(students.map((s) => s.className)));
  const shown = students.filter(
    (s) =>
      (!cls || s.className === cls) &&
      (!owingOnly || s.carried + s.current > 0 || s.id === studentId) &&
      `${s.name} ${s.admissionNo}`.toLowerCase().includes(search.toLowerCase())
  );

  function plan(list: Row[]) {
    const items = oldestFirst(list.filter((r) => owing(r) > 0).map((r) => ({ ...r, balance: owing(r) })));
    const total = items.reduce((a, r) => a + r.balance, 0);
    return { items, total, parts: allocatePayment(items, Number(amount) || 0).parts };
  }

  function submit(e: React.FormEvent<HTMLFormElement>, id: string, total: number) {
    e.preventDefault();
    const value = Number(amount);
    if (!value || value <= 0) return setError("Enter the amount paid.");
    if (value > total) return setError(`That is more than the total owing (${formatCurrency(total)}).`);
    setError("");
    start(async () => {
      try {
        const result = await recordTermPayment({ studentId: id, amount: value, method: method as any });
        if (!result.ok) return setError(result.error);
        setDone(result.receipts);
        setAmount("");
        router.refresh();
      } catch {
        setError("The payment may not have saved. Check the receipts before trying again.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
        {terms.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === term.id}
            onClick={() => {
              setTermId(t.id);
              setStudentId("");
              setDone([]);
            }}
            className={cn(
              "rounded-lg px-2 py-2 text-sm font-medium",
              t.id === term.id ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground"
            )}
          >
            {t.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <p className="text-xs">Owed from earlier terms</p>
          <p className="text-xl font-bold">{formatCurrency(sum(rows.filter(earlier), owing))}</p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-900">
          <p className="text-xs">{term.name} balance</p>
          <p className="text-xl font-bold">{formatCurrency(sum(rows.filter(inTerm), owing))}</p>
        </div>
      </div>

      {!rows.some(inTerm) && (
        <p className="rounded-lg border border-dashed p-3 text-sm">
          No {term.name} fees have been billed yet. Set the amounts and create invoices in{" "}
          <Link href="/dashboard/term-setup" className="font-medium underline">
            Term setup
          </Link>
          .
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label="Search student" placeholder="Search name or admission number" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Class" className="h-10 rounded-md border bg-background px-3 text-sm" value={cls} onChange={(e) => setCls(e.target.value)}>
          <option value="">All classes</option>
          {classes.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={owingOnly} onChange={(e) => setOwingOnly(e.target.checked)} />
        Show only students who owe ({shown.length} shown)
      </label>

      <ul className="space-y-2">
        {shown.map((s) => {
          const open = s.id === studentId;
          const p = open ? plan(s.list) : null;
          return (
            <li key={s.id} className={cn("rounded-xl border bg-card p-3", open && "border-primary")}>
              <button
                type="button"
                aria-expanded={open}
                className="w-full text-left"
                onClick={() => {
                  setStudentId(open ? "" : s.id);
                  setAmount("");
                  setError("");
                  setDone([]);
                }}
              >
                <span className="flex justify-between gap-3 font-medium">
                  <span>{s.name}</span>
                  <span>{formatCurrency(s.carried + s.current)}</span>
                </span>
                <span className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
                  <span>
                    {s.className} · {s.admissionNo}
                  </span>
                  <span className={s.carried > 0 ? "font-medium text-amber-700" : ""}>
                    {s.carried > 0 ? `Carried over ${formatCurrency(s.carried)}` : "Nothing carried over"}
                  </span>
                </span>
                <span className="block text-xs text-muted-foreground">
                  {s.waived
                    ? "Scholarship"
                    : s.billed
                      ? `This term: paid ${formatCurrency(s.paid)}, owing ${formatCurrency(s.current)}`
                      : "This term: not billed yet"}
                </span>
              </button>

              {p && (
                <div className="mt-3 space-y-3 border-t pt-3">
                  {done.length > 0 && (
                    <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                      <p className="font-medium">Payment recorded</p>
                      {done.map((r) => (
                        <Link key={r.paymentId} className="flex justify-between gap-3 underline" href={`/dashboard/fees/receipt/${r.paymentId}`}>
                          <span>
                            {r.receiptNo} · {r.label}
                          </span>
                          <span>{formatCurrency(r.amount)}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {p.total === 0 ? (
                    <p className="text-sm">Nothing is owing.</p>
                  ) : (
                    <form className="space-y-3" onSubmit={(e) => submit(e, s.id, p.total)}>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          aria-label="Amount paid"
                          placeholder="Amount paid (₦)"
                          value={amount}
                          onChange={(e) => {
                            setAmount(e.target.value);
                            setError("");
                            setDone([]);
                          }}
                        />
                        <select aria-label="Payment method" className="h-10 rounded-md border bg-background px-3 text-sm" value={method} onChange={(e) => setMethod(e.target.value)}>
                          <option value="CASH">Cash</option>
                          <option value="BANK_TRANSFER">Bank transfer</option>
                          <option value="CARD">Card</option>
                          <option value="MOBILE_MONEY">Mobile money</option>
                          <option value="CHEQUE">Cheque</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        {p.items.map((item) => {
                          const pay = p.parts.find((x) => x.item.invoiceId === item.invoiceId)?.pay ?? 0;
                          return (
                            <div key={item.invoiceId}>
                              <div className="flex justify-between gap-3 text-xs">
                                <span>{item.termName}</span>
                                <span>
                                  {formatCurrency(pay)} of {formatCurrency(item.balance)}
                                </span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                <div className="h-full bg-emerald-600" style={{ width: `${(pay / item.balance) * 100}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {error && (
                        <p role="alert" className="text-sm text-red-600">
                          {error}
                        </p>
                      )}
                      <Button type="submit" className="w-full" disabled={pending}>
                        {pending ? "Saving…" : "Record payment"}
                      </Button>
                    </form>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

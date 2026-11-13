"use client";

import { Fragment, useMemo, useState } from "react";
import { PrintArea } from "@/components/print/print-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/utils";

type RegisterPayment = {
  id: string;
  receiptNo: string;
  amount: number | string | { toString(): string };
  method?: string;
  note?: string | null;
  paidAt: string | Date;
};

type RegisterInvoice = {
  number?: string;
  description?: string | null;
  payments?: RegisterPayment[];
  amount: number | string | { toString(): string };
  amountPaid: number | string | { toString(): string };
  status: string;
  student: {
    firstName: string;
    lastName: string;
    admissionNo: string;
    class: { name: string } | null;
  };
};

type RegisterRow = {
  key: string;
  student: string;
  admissionNo: string;
  className: string;
  billed: number;
  paid: number;
  balance: number;
  scholarship: number;
  waived: boolean;
  status: "FULLY PAID" | "PARTIALLY PAID" | "NOT PAID" | "SCHOLARSHIP";
  // Every payment made, oldest first, each with the running total after it
  history: HistoryItem[];
};

type HistoryItem = {
  id: string;
  receiptNo: string;
  amount: number;
  paidAt: string | Date;
  method?: string;
  note?: string | null;
  feeName: string;
  runningTotal: number;
  balanceAfter: number;
};

const classSort = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export function FeesRegister({ invoices }: { invoices: RegisterInvoice[] }) {
  const [selectedClass, setSelectedClass] = useState("ALL");
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  const rows = useMemo(() => {
    const grouped = new Map<string, RegisterRow>();
    const rawPayments = new Map<string, (Omit<HistoryItem, "runningTotal" | "balanceAfter">)[]>();
    for (const invoice of invoices) {
      const student = invoice.student;
      const key = student.admissionNo;
      const row = grouped.get(key) ?? {
        key,
        student: [student.firstName, student.lastName].filter(Boolean).join(" "),
        admissionNo: student.admissionNo,
        className: student.class?.name || "Unassigned",
        billed: 0,
        paid: 0,
        balance: 0,
        scholarship: 0,
        waived: false,
        status: "NOT PAID" as RegisterRow["status"],
        history: [] as HistoryItem[],
      };
      if (invoice.status === "WAIVED") {
        // Scholarship: fees waived by the school. Not money paid, kept apart from billed/paid.
        row.waived = true;
        row.scholarship += Number(invoice.amount) || 0;
      } else {
        row.billed += Number(invoice.amount) || 0;
        row.paid += Number(invoice.amountPaid) || 0;
        const list = rawPayments.get(key) ?? [];
        for (const p of invoice.payments ?? []) {
          list.push({
            id: p.id,
            receiptNo: p.receiptNo,
            amount: Number(p.amount) || 0,
            paidAt: p.paidAt,
            method: p.method,
            note: p.note,
            feeName: invoice.description || invoice.number || "Fees",
          });
        }
        rawPayments.set(key, list);
      }
      grouped.set(key, row);
    }

    return Array.from(grouped.values()).map((row) => {
      row.balance = Math.max(row.billed - row.paid, 0);
      // Build the payment progression: oldest first, with running total and balance after each
      const sorted = (rawPayments.get(row.key) ?? [])
        .slice()
        .sort((a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime());
      let running = 0;
      row.history = sorted.map((p) => {
        running += p.amount;
        return { ...p, runningTotal: running, balanceAfter: Math.max(row.billed - running, 0) };
      });
      row.status =
        row.waived && row.billed <= 0
          ? "SCHOLARSHIP"
          : row.balance <= 0
          ? "FULLY PAID"
          : row.paid > 0
            ? "PARTIALLY PAID"
            : "NOT PAID";
      return row;
    });
  }, [invoices]);

  const classes = useMemo(
    () => Array.from(new Set(rows.map((row) => row.className))).sort(classSort),
    [rows]
  );

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows
      .filter((row) => selectedClass === "ALL" || row.className === selectedClass)
      .filter(
        (row) =>
          selectedStatus === "ALL" ||
          (selectedStatus === "SCHOLARSHIP" ? row.waived : row.status === selectedStatus)
      )
      .filter(
        (row) =>
          !term ||
          row.student.toLowerCase().includes(term) ||
          row.admissionNo.toLowerCase().includes(term)
      )
      .sort((a, b) => classSort(a.className, b.className) || a.student.localeCompare(b.student));
  }, [rows, selectedClass, selectedStatus, search]);

  const classGroups = useMemo(() => {
    const groups = new Map<string, RegisterRow[]>();
    for (const row of filteredRows) {
      const group = groups.get(row.className) ?? [];
      group.push(row);
      groups.set(row.className, group);
    }
    return Array.from(groups.entries());
  }, [filteredRows]);

  const allTotals = rows.reduce(
    (sum, row) => {
      sum.billed += row.billed;
      sum.paid += row.paid;
      sum.balance += row.balance;
      if (row.waived) sum.scholar += 1;
      if (row.status === "FULLY PAID") sum.full += 1;
      else if (row.status === "PARTIALLY PAID") sum.part += 1;
      else if (row.status === "NOT PAID") sum.none += 1;
      return sum;
    },
    { billed: 0, paid: 0, balance: 0, full: 0, part: 0, none: 0, scholar: 0 }
  );

  const totals = filteredRows.reduce(
    (sum, row) => {
      sum.billed += row.billed;
      sum.paid += row.paid;
      sum.balance += row.balance;
      if (row.waived) sum.scholar += 1;
      if (row.status === "FULLY PAID") sum.full += 1;
      else if (row.status === "PARTIALLY PAID") sum.part += 1;
      else if (row.status === "NOT PAID") sum.none += 1;
      return sum;
    },
    { billed: 0, paid: 0, balance: 0, full: 0, part: 0, none: 0, scholar: 0 }
  );

  const statusClass = (status: RegisterRow["status"]) =>
    status === "FULLY PAID"
      ? "bg-emerald-100 text-emerald-800"
      : status === "SCHOLARSHIP"
        ? "bg-sky-100 text-sky-800"
        : status === "PARTIALLY PAID"
        ? "bg-amber-100 text-amber-800"
        : "bg-red-100 text-red-800";

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">School Fees Payment Register</h2>
        <p className="text-sm text-muted-foreground">
          One consolidated register, arranged class by class. Amounts combine all non-waived invoices recorded for each student; scholarship students are shown separately.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs font-medium">Students listed</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{filteredRows.length}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs font-medium">Fully paid</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold text-emerald-700">{totals.full}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs font-medium">Partially paid</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold text-amber-700">{totals.part}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs font-medium">Not paid</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold text-red-700">{totals.none}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs font-medium">Scholarship</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold text-sky-700">{totals.scholar}</div></CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3 rounded-lg border bg-card p-3 print:hidden">
        <label className="grid min-w-[180px] flex-1 gap-1 text-sm">
          <span className="font-medium">Class</span>
          <select value={selectedClass} onChange={(event) => setSelectedClass(event.target.value)} className="h-9 rounded-md border bg-background px-3">
            <option value="ALL">All classes</option>
            {classes.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="grid min-w-[180px] flex-1 gap-1 text-sm">
          <span className="font-medium">Payment status</span>
          <select value={selectedStatus} onChange={(event) => setSelectedStatus(event.target.value)} className="h-9 rounded-md border bg-background px-3">
            <option value="ALL">All payment statuses</option>
            <option value="FULLY PAID">Fully paid</option>
            <option value="PARTIALLY PAID">Partially paid</option>
            <option value="NOT PAID">Not paid</option>
            <option value="SCHOLARSHIP">Scholarship</option>
          </select>
        </label>
        <label className="grid min-w-[220px] flex-[2] gap-1 text-sm">
          <span className="font-medium">Find student</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or admission number" className="h-9 rounded-md border bg-background px-3" />
        </label>
      </div>

      <PrintArea title="Comprehensive School Fees Register">
        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold">GLORY SCHOOLS</h3>
              <p className="text-xs text-muted-foreground">School Fees Payment Register · Okuku, Osun State</p>
            </div>
            <p className="text-xs text-muted-foreground">{filteredRows.length} student records</p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            <div className="rounded border p-2"><span className="text-muted-foreground">Total billed</span><div className="font-semibold">{formatCurrency(totals.billed)}</div></div>
            <div className="rounded border p-2"><span className="text-muted-foreground">Total paid</span><div className="font-semibold text-emerald-700">{formatCurrency(totals.paid)}</div></div>
            <div className="rounded border p-2"><span className="text-muted-foreground">Outstanding</span><div className="font-semibold text-red-700">{formatCurrency(totals.balance)}</div></div>
            <div className="rounded border p-2"><span className="text-muted-foreground">Classes shown</span><div className="font-semibold">{classGroups.length}</div></div>
          </div>

          {filteredRows.length === 0 ? (
            <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">No student fee records match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b-2 text-left">
                    <th className="px-2 py-2">S/N</th>
                    <th className="px-2 py-2">Student name</th>
                    <th className="px-2 py-2">Admission no.</th>
                    <th className="px-2 py-2 text-right">Fees billed</th>
                    <th className="px-2 py-2 text-right">Amount paid</th>
                    <th className="px-2 py-2 text-right">Balance</th>
                    <th className="px-2 py-2">Payment status</th>
                  </tr>
                </thead>
                {classGroups.map(([className, group]) => (
                  <tbody key={className}>
                    <tr className="bg-muted/70 font-bold">
                      <td colSpan={7} className="px-2 py-2">{className} <span className="font-normal">({group.length} students)</span></td>
                    </tr>
                    {group.map((row, index) => (
                      <Fragment key={row.key}>
                        <tr
                          className="cursor-pointer border-b hover:bg-muted/40 print:cursor-auto"
                          onClick={() => setOpenKey(openKey === row.key ? null : row.key)}
                          title="Click to see each payment"
                        >
                          <td className="px-2 py-2">{index + 1}</td>
                          <td className="px-2 py-2 font-medium">
                            {row.student}
                            <span className="ml-1 text-xs text-muted-foreground print:hidden">{openKey === row.key ? "▲" : "▼"}</span>
                          </td>
                          <td className="px-2 py-2">{row.admissionNo}</td>
                          <td className="px-2 py-2 text-right">{row.status === "SCHOLARSHIP" ? `${formatCurrency(row.scholarship)} waived` : formatCurrency(row.billed)}</td>
                          <td className="px-2 py-2 text-right font-semibold">
                            {formatCurrency(row.paid)}
                            {row.history.length > 0 && (
                              <div className="text-[11px] font-normal text-muted-foreground">
                                {row.history
                                  .map((h) => `${Math.round(h.amount).toLocaleString("en-NG")} (${new Date(h.paidAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})`)
                                  .join(" + ")}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right">{formatCurrency(row.balance)}</td>
                          <td className="px-2 py-2"><span className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold ${statusClass(row.status)}`}>{row.status}</span></td>
                        </tr>
                        {openKey === row.key && (
                          <tr className="border-b bg-muted/20">
                            <td colSpan={7} className="px-3 py-3">
                              {row.history.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No payment has been recorded for {row.student} yet.</p>
                              ) : (
                                <div className="space-y-2">
                                  <p className="text-sm font-semibold">Payment progression for {row.student}</p>
                                  <table className="w-full max-w-3xl text-xs">
                                    <thead>
                                      <tr className="border-b text-left text-muted-foreground">
                                        <th className="py-1 pr-2">#</th>
                                        <th className="py-1 pr-2">Date</th>
                                        <th className="py-1 pr-2">Receipt</th>
                                        <th className="py-1 pr-2">Fee</th>
                                        <th className="py-1 pr-2 text-right">Paid</th>
                                        <th className="py-1 pr-2 text-right">Total so far</th>
                                        <th className="py-1 text-right">Balance left</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {row.history.map((h, i) => (
                                        <tr key={h.id} className="border-b last:border-0">
                                          <td className="py-1 pr-2">{i + 1}</td>
                                          <td className="py-1 pr-2">{formatDate(h.paidAt)}</td>
                                          <td className="py-1 pr-2">
                                            <a href={`/dashboard/fees/receipt/${h.id}`} className="font-mono underline print:no-underline" onClick={(e) => e.stopPropagation()}>{h.receiptNo}</a>
                                          </td>
                                          <td className="py-1 pr-2">{h.feeName}</td>
                                          <td className="py-1 pr-2 text-right font-semibold">{formatCurrency(h.amount)}</td>
                                          <td className="py-1 pr-2 text-right text-emerald-700">{formatCurrency(h.runningTotal)}</td>
                                          <td className="py-1 text-right text-red-700">{formatCurrency(h.balanceAfter)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                ))}
                <tfoot>
                  <tr className="border-t-2 font-bold">
                    <td colSpan={3} className="px-2 py-3">GRAND TOTAL</td>
                    <td className="px-2 py-3 text-right">{formatCurrency(totals.billed)}</td>
                    <td className="px-2 py-3 text-right text-emerald-700">{formatCurrency(totals.paid)}</td>
                    <td className="px-2 py-3 text-right text-red-700">{formatCurrency(totals.balance)}</td>
                    <td className="px-2 py-3">{totals.full} full · {totals.part} part · {totals.none} unpaid · {totals.scholar} scholarship</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">This report combines every non-waived invoice currently recorded for each listed student. Scholarship (waived) fees are listed separately and are never counted as money paid. It does not alter invoices or payment records.</p>
        </div>
      </PrintArea>
      <div>
        <PrintArea showPrint={false} title="School Fees Payment Register" printAllChildren={
          <div className="space-y-3">
            <div><h3 className="text-lg font-bold">GLORY SCHOOLS</h3><p className="text-xs">School Fees Payment Register · Okuku, Osun State · ALL CLASSES</p></div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded border p-2">Students: <b>{rows.length}</b></div>
              <div className="rounded border p-2">Total billed: <b>{formatCurrency(allTotals.billed)}</b></div>
              <div className="rounded border p-2">Total paid: <b>{formatCurrency(allTotals.paid)}</b></div>
              <div className="rounded border p-2">Outstanding: <b>{formatCurrency(allTotals.balance)}</b></div>
            </div>
            <table className="w-full text-sm"><thead><tr className="border-b-2 text-left">
              <th className="px-2 py-2">S/N</th><th className="px-2 py-2">Student name</th><th className="px-2 py-2">Admission no.</th><th className="px-2 py-2">Class</th><th className="px-2 py-2 text-right">Fees billed</th><th className="px-2 py-2 text-right">Amount paid</th><th className="px-2 py-2 text-right">Balance</th><th className="px-2 py-2">Payment status</th>
            </tr></thead><tbody>
              {rows.slice().sort((a, b) => classSort(a.className, b.className) || a.student.localeCompare(b.student)).map((row, index) => (
                <tr key={row.key} className="border-b"><td className="px-2 py-2">{index + 1}</td><td className="px-2 py-2 font-medium">{row.student}</td><td className="px-2 py-2">{row.admissionNo}</td><td className="px-2 py-2">{row.className}</td><td className="px-2 py-2 text-right">{row.status === "SCHOLARSHIP" ? `${formatCurrency(row.scholarship)} waived` : formatCurrency(row.billed)}</td><td className="px-2 py-2 text-right">{formatCurrency(row.paid)}</td><td className="px-2 py-2 text-right">{formatCurrency(row.balance)}</td><td className="px-2 py-2">{row.status}</td></tr>
              ))}
            </tbody><tfoot><tr className="border-t-2 font-bold"><td colSpan={4} className="px-2 py-3">GRAND TOTAL</td><td className="px-2 py-3 text-right">{formatCurrency(allTotals.billed)}</td><td className="px-2 py-3 text-right">{formatCurrency(allTotals.paid)}</td><td className="px-2 py-3 text-right">{formatCurrency(allTotals.balance)}</td><td className="px-2 py-3">{allTotals.full} full · {allTotals.part} part · {allTotals.none} unpaid · {allTotals.scholar} scholarship</td></tr></tfoot></table>
            <p className="text-[11px]">Complete register across all classes and payment statuses. No filters applied.</p>
          </div>
        }><span /></PrintArea>
      </div>
    </div>
  );
}

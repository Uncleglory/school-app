"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import {
  buildRegisterRows,
  PaymentProgression,
  type RegisterInvoice,
  type RegisterRow,
} from "@/components/fees/fees-register";

// School order: Creche, KG, Nursery, Primary, JSS, SSS, then anything else
const CLASS_ORDER = ["creche", "kg", "nursery", "primary", "jss", "sss", "ss"];
function classRank(name: string) {
  const n = name.toLowerCase();
  const i = CLASS_ORDER.findIndex((p) => n.startsWith(p));
  return i === -1 ? 99 : i;
}
const bySchoolOrder = (a: string, b: string) =>
  classRank(a) - classRank(b) || a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

const statusClass = (status: RegisterRow["status"]) =>
  status === "FULLY PAID"
    ? "bg-emerald-100 text-emerald-800"
    : status === "SCHOLARSHIP"
      ? "bg-sky-100 text-sky-800"
      : status === "PARTIALLY PAID"
        ? "bg-amber-100 text-amber-800"
        : "bg-red-100 text-red-800";

type ClassSummary = {
  name: string;
  students: RegisterRow[];
  billed: number;
  paid: number;
  balance: number;
  full: number;
  part: number;
  none: number;
  scholar: number;
};

const installmentTotal = (row: RegisterRow, from: number, to?: number) =>
  row.history.slice(from, to).reduce((total, payment) => total + payment.amount, 0);

export function FeesClasses({
  invoices,
  classes,
}: {
  invoices: RegisterInvoice[];
  classes: { id: string; name: string }[];
}) {
  const [openClass, setOpenClass] = useState<string | null>(null);
  const [openStudent, setOpenStudent] = useState<string | null>(null);

  const summaries = useMemo(() => {
    const rows = buildRegisterRows(invoices);
    const map = new Map<string, ClassSummary>();
    const ensure = (name: string) => {
      let c = map.get(name);
      if (!c) {
        c = { name, students: [], billed: 0, paid: 0, balance: 0, full: 0, part: 0, none: 0, scholar: 0 };
        map.set(name, c);
      }
      return c;
    };
    // Every class appears, even before it has any fee records
    for (const c of classes) ensure(c.name);
    for (const row of rows) {
      const c = ensure(row.className);
      c.students.push(row);
      c.billed += row.billed;
      c.paid += row.paid;
      c.balance += row.balance;
      if (row.status === "FULLY PAID") c.full += 1;
      else if (row.status === "PARTIALLY PAID") c.part += 1;
      else if (row.status === "NOT PAID") c.none += 1;
      else if (row.status === "SCHOLARSHIP") c.scholar += 1;
    }
    const list = Array.from(map.values());
    for (const c of list) c.students.sort((a, b) => a.student.localeCompare(b.student));
    return list.sort((a, b) => bySchoolOrder(a.name, b.name));
  }, [invoices, classes]);

  const grand = summaries.reduce(
    (t, c) => ({ billed: t.billed + c.billed, paid: t.paid + c.paid, balance: t.balance + c.balance }),
    { billed: 0, paid: 0, balance: 0 }
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Fees by Class</h2>
        <p className="text-sm text-muted-foreground">
          Every class from Creche upwards. Open a class to see each student&apos;s three instalment columns and total payment; open a student to inspect the full receipt history.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 text-sm">
        <div className="rounded border p-2"><span className="text-muted-foreground">Total billed</span><div className="font-semibold">{formatCurrency(grand.billed)}</div></div>
        <div className="rounded border p-2"><span className="text-muted-foreground">Total paid</span><div className="font-semibold text-emerald-700">{formatCurrency(grand.paid)}</div></div>
        <div className="rounded border p-2"><span className="text-muted-foreground">Outstanding</span><div className="font-semibold text-red-700">{formatCurrency(grand.balance)}</div></div>
      </div>

      <Card>
        <CardContent className="pt-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b-2 text-left">
                  <th className="px-2 py-2">Class</th>
                  <th className="px-2 py-2 text-right">Students</th>
                  <th className="px-2 py-2 text-right">Billed</th>
                  <th className="px-2 py-2 text-right">Paid</th>
                  <th className="px-2 py-2 text-right">Balance</th>
                  <th className="px-2 py-2">Full · Part · Unpaid</th>
                </tr>
              </thead>
              <tbody>
                {summaries.map((c) => {
                  const isOpen = openClass === c.name;
                  return (
                    <Fragment key={c.name}>
                      <tr
                        className="cursor-pointer border-b hover:bg-muted/40"
                        onClick={() => {
                          setOpenClass(isOpen ? null : c.name);
                          setOpenStudent(null);
                        }}
                        title="Click to see the students"
                      >
                        <td className="px-2 py-3 font-semibold">
                          <span className="inline-flex items-center gap-1">
                            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            {c.name}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-right">{c.students.length}</td>
                        <td className="px-2 py-3 text-right">{formatCurrency(c.billed)}</td>
                        <td className="px-2 py-3 text-right font-semibold text-emerald-700">{formatCurrency(c.paid)}</td>
                        <td className="px-2 py-3 text-right text-red-700">{formatCurrency(c.balance)}</td>
                        <td className="px-2 py-3 text-xs">
                          <span className="text-emerald-700">{c.full}</span> · <span className="text-amber-700">{c.part}</span> · <span className="text-red-700">{c.none}</span>
                          {c.scholar > 0 && <span className="text-sky-700"> · {c.scholar} scholarship</span>}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b bg-muted/20">
                          <td colSpan={6} className="px-3 py-3">
                            {c.students.length === 0 ? (
                              <p className="text-sm text-muted-foreground">No fee records for {c.name} yet.</p>
                            ) : (
                              <div className="overflow-x-auto rounded-lg border bg-white">
                                <table className="w-full min-w-[920px] text-xs">
                                  <thead>
                                    <tr className="border-b bg-slate-50 text-left text-[10px] uppercase tracking-wide text-slate-600">
                                      <th className="px-2 py-3">#</th>
                                      <th className="px-2 py-3">Student</th>
                                      <th className="px-2 py-3">Admission no.</th>
                                      <th className="px-2 py-3 text-right">Billed</th>
                                      <th className="bg-sky-50 px-2 py-3 text-right text-sky-900">Installment 1</th>
                                      <th className="bg-violet-50 px-2 py-3 text-right text-violet-900">Installment 2</th>
                                      <th className="bg-amber-50 px-2 py-3 text-right text-amber-950">Installment 3+</th>
                                      <th className="bg-emerald-50 px-2 py-3 text-right text-emerald-900">Total payment</th>
                                      <th className="px-2 py-3 text-right">Balance</th>
                                      <th className="px-2 py-3">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {c.students.map((row, i) => {
                                      const extraCount = Math.max(0, row.history.length - 3);
                                      return (
                                        <Fragment key={row.key}>
                                          <tr
                                            className="cursor-pointer border-b last:border-0 hover:bg-blue-50/60"
                                            onClick={() => setOpenStudent(openStudent === row.key ? null : row.key)}
                                            title="Click to see each payment receipt"
                                          >
                                            <td className="px-2 py-3">{i + 1}</td>
                                            <td className="px-2 py-3 font-semibold text-slate-900">
                                              {row.student}
                                              <span className="ml-1 text-slate-400">{openStudent === row.key ? "▲" : "▼"}</span>
                                            </td>
                                            <td className="px-2 py-3">{row.admissionNo}</td>
                                            <td className="px-2 py-3 text-right font-medium">
                                              {row.status === "SCHOLARSHIP" ? `${formatCurrency(row.scholarship)} waived` : formatCurrency(row.billed)}
                                            </td>
                                            <td className="bg-sky-50/50 px-2 py-3 text-right tabular-nums">{row.history[0] ? formatCurrency(row.history[0].amount) : "—"}</td>
                                            <td className="bg-violet-50/50 px-2 py-3 text-right tabular-nums">{row.history[1] ? formatCurrency(row.history[1].amount) : "—"}</td>
                                            <td className="bg-amber-50/50 px-2 py-3 text-right tabular-nums">
                                              {row.history.length > 2 ? (
                                                <>{formatCurrency(installmentTotal(row, 2))}{extraCount > 0 && <span className="mt-1 block text-[10px] text-slate-500">3rd + {extraCount} later</span>}</>
                                              ) : "—"}
                                            </td>
                                            <td className="bg-emerald-50/50 px-2 py-3 text-right font-bold tabular-nums text-emerald-800">{formatCurrency(row.paid)}</td>
                                            <td className="px-2 py-3 text-right font-semibold tabular-nums text-red-700">{formatCurrency(row.balance)}</td>
                                            <td className="px-2 py-3">
                                              <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-semibold ${statusClass(row.status)}`}>{row.status}</span>
                                            </td>
                                          </tr>
                                          {openStudent === row.key && (
                                            <tr className="border-b bg-background">
                                              <td colSpan={10} className="px-3 py-3">
                                                <PaymentProgression row={row} />
                                              </td>
                                            </tr>
                                          )}
                                        </Fragment>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

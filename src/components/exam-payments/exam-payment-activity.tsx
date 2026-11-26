"use client";

import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";
import type { ExamPaymentActivityRow } from "@/server/actions/exam-payments";

export function ExamPaymentActivity({ rows }: { rows: ExamPaymentActivityRow[] }) {
  const [examFilter, setExamFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) =>
      (examFilter === "ALL" || r.exam === examFilter) &&
      (!q || [r.candidateName, r.className ?? "", r.exam, r.examYear, r.installment]
        .some((v) => v.toLowerCase().includes(q)))
    );
  }, [rows, examFilter, search]);
  const total = filtered.reduce((sum, r) => sum + r.amount, 0);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-900 text-white print:bg-white print:text-black">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Payment Activity Register</CardTitle>
            <p className="mt-1 text-sm text-blue-100 print:text-gray-600">
              Recorded examination payments by candidate, class, examination and date
            </p>
          </div>
          <Button variant="secondary" size="sm" className="print:hidden" onClick={() => window.print()}>
            Print payment register
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <Input
            className="sm:max-w-sm"
            placeholder="Search candidate, class, exam or year…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            aria-label="Filter by examination"
          >
            <option value="ALL">All examinations</option>
            <option value="WAEC">WAEC</option>
            <option value="NECO">NECO</option>
            <option value="BECE">BECE</option>
            <option value="PRIMARY">Primary</option>
            <option value="NAPPS">NAPPS</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <span className="text-muted-foreground">{filtered.length} payment entries displayed</span>
          <span className="font-bold">Total received: {formatCurrency(total)}</span>
        </div>
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No recorded payments match this selection.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-3 pr-3">Candidate name</th>
                  <th className="py-3 pr-3">Examination</th>
                  <th className="py-3 pr-3">Class</th>
                  <th className="py-3 pr-3">Instalment</th>
                  <th className="py-3 pr-3 text-right">Amount paid</th>
                  <th className="py-3 pr-3">Payment date</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="py-3 pr-3 font-medium">{r.candidateName}</td>
                    <td className="py-3 pr-3">
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${r.exam === "WAEC" ? "bg-blue-100 text-blue-800" : r.exam === "NECO" ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-700"}`}>
                        {r.exam}
                      </span>
                      <span className="ml-2 text-xs text-muted-foreground">{r.examYear}</span>
                    </td>
                    <td className="py-3 pr-3">{r.className || "—"}</td>
                    <td className="py-3 pr-3">{r.installment}</td>
                    <td className="py-3 pr-3 text-right font-semibold tabular-nums">{formatCurrency(r.amount)}</td>
                    <td className="py-3 pr-3">{r.paidAt ? new Date(r.paidAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "Date not recorded"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 font-bold">
                  <td colSpan={4} className="py-3 pr-3 text-right">Total shown</td>
                  <td className="py-3 pr-3 text-right tabular-nums">{formatCurrency(total)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="hidden text-xs text-gray-500 print:block">
          Glory Schools · External Examination Payment Register · Printed {new Date().toLocaleDateString("en-GB")}
        </p>
      </CardContent>
    </Card>
  );
}

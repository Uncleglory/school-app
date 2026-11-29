"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import type { ReceiptRow } from "@/server/actions/receipts";

type Props = {
  receipts: ReceiptRow[];
  truncated: boolean;
  maxReceipts: number;
  classes: { id: string; name: string }[];
  today: string; // YYYY-MM-DD, Nigerian date
  weekStart: string;
  monthStart: string;
  filters: { from: string; to: string; classId: string; q: string };
  school: { name: string; address: string; phone: string };
};

const RECEIPTS_PER_PAGE = 8; // 4 across x 2 down on A4 landscape

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Lagos",
});
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos",
});

const shortDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "2-digit",
  timeZone: "Africa/Lagos",
});

function showShortDate(iso: string) {
  return shortDateFormat.format(new Date(iso));
}
function showDate(iso: string) {
  return dateFormat.format(new Date(iso));
}
function dayKey(iso: string) {
  return dayKeyFormat.format(new Date(iso));
}
function methodLabel(method: string) {
  return method.replace(/_/g, " ");
}

// Everything that controls how the receipts print. It is only on this page.
const PRINT_CSS = `
@media screen {
  .receipt-print-root { display: none !important; }
}
@media print {
  @page { size: A4 landscape; margin: 6mm; }
  html, body { background: #fff !important; height: auto !important; }
  aside, header { display: none !important; }
  [data-dashboard-shell], [data-dashboard-shell] > div { display: block !important; min-height: 0 !important; }
  [data-dashboard-shell] main { overflow: visible !important; padding: 0 !important; }
  .receipts-screen, .receipts-page-header { display: none !important; }
  .receipt-print-root { display: block !important; }

  .receipt-page {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(2, 1fr);
    width: 285mm;
    height: 197mm;
    break-after: page;
    page-break-after: always;
  }
  .receipt-page:last-child { break-after: auto; page-break-after: auto; }

  .receipt-cell {
    border: 1px dashed #777;
    padding: 3mm 3.5mm;
    box-sizing: border-box;
    overflow: hidden;
    font-size: 7.5pt;
    line-height: 1.3;
    color: #000;
    background: #fff;
    display: flex;
    flex-direction: column;
  }
  .receipt-cell h3 { font-size: 9.5pt; font-weight: 700; text-align: center; margin: 0; line-height: 1.15; }
  .receipt-cell .sub { text-align: center; font-size: 6.5pt; color: #333; }
  .receipt-cell .title {
    text-align: center; font-weight: 700; letter-spacing: 0.08em; font-size: 8pt;
    margin: 1.5mm 0; padding: 0.8mm 0; border-top: 1px solid #000; border-bottom: 1px solid #000;
  }
  .receipt-cell .row { display: flex; justify-content: space-between; gap: 2mm; padding: 0.35mm 0; }
  .receipt-cell .row span:first-child { color: #333; flex-shrink: 0; }
  .receipt-cell .row span:last-child { text-align: right; font-weight: 600; overflow-wrap: anywhere; }
  .receipt-cell .amount {
    display: flex; justify-content: space-between; align-items: center;
    font-size: 10pt; font-weight: 700; border: 1px solid #000; padding: 1mm 1.5mm; margin: 1.5mm 0;
  }
  .receipt-cell .history { border-top: 1px dotted #555; margin-top: 1mm; padding-top: 0.8mm; font-size: 6.5pt; }
  .receipt-cell .history .head { font-weight: 700; }
  .receipt-cell .history .bits { display: grid; grid-template-columns: 1fr 1fr; column-gap: 3mm; }
  .receipt-cell .history .bit { display: flex; justify-content: space-between; gap: 1mm; }
  .receipt-cell .foot { margin-top: auto; text-align: center; font-size: 6.5pt; padding-top: 1.5mm; }
  .receipt-cell .sign {
    margin-top: 4mm; align-self: flex-end; width: 48%;
    border-top: 1px solid #000; font-size: 6pt; text-align: center;
  }
}
`;

export function ReceiptsClient({
  receipts,
  truncated,
  maxReceipts,
  classes,
  today,
  weekStart,
  monthStart,
  filters,
  school,
}: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [printSet, setPrintSet] = useState<ReceiptRow[] | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // A new search or filter starts with nothing ticked
  useEffect(() => {
    setSelected(new Set());
  }, [receipts]);

  // Close the Print menu when tapping elsewhere
  useEffect(() => {
    if (!menuOpen) return;
    function onDown(event: MouseEvent | TouchEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [menuOpen]);

  // Open the browser's print window once the print sheet has been drawn
  useEffect(() => {
    if (!printSet) return;
    const timer = setTimeout(() => window.print(), 150);
    function finished() {
      setPrintSet(null);
    }
    window.addEventListener("afterprint", finished);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", finished);
    };
  }, [printSet]);

  const totalAmount = useMemo(
    () => receipts.reduce((sum, r) => sum + r.amount, 0),
    [receipts]
  );
  const todays = useMemo(
    () => receipts.filter((r) => dayKey(r.paidAt) === today),
    [receipts, today]
  );
  const selectedList = useMemo(
    () => receipts.filter((r) => selected.has(r.id)),
    [receipts, selected]
  );
  const allTicked = receipts.length > 0 && selected.size === receipts.length;

  const pages = useMemo(() => {
    if (!printSet) return [];
    const result: ReceiptRow[][] = [];
    for (let i = 0; i < printSet.length; i += RECEIPTS_PER_PAGE) {
      result.push(printSet.slice(i, i + RECEIPTS_PER_PAGE));
    }
    return result;
  }, [printSet]);

  function startPrint(list: ReceiptRow[]) {
    if (list.length === 0) return;
    setMenuOpen(false);
    // Oldest first, so the printed pile follows receipt order
    const ordered = [...list].sort((a, b) =>
      a.paidAt === b.paidAt
        ? a.receiptNo.localeCompare(b.receiptNo)
        : a.paidAt.localeCompare(b.paidAt)
    );
    setPrintSet(ordered);
  }

  function toggleOne(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allTicked ? new Set() : new Set(receipts.map((r) => r.id)));
  }

  function quickLink(from: string, to: string) {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (filters.classId) params.set("classId", filters.classId);
    if (filters.q) params.set("q", filters.q);
    const text = params.toString();
    return `/dashboard/fees/receipts${text ? `?${text}` : ""}`;
  }

  const quick = [
    { label: "Today", from: today, to: today },
    { label: "Last 7 days", from: weekStart, to: today },
    { label: "This month", from: monthStart, to: today },
    { label: "All", from: "", to: "" },
  ];

  return (
    <>
      <style>{PRINT_CSS}</style>

      <div className="receipts-screen space-y-4">
        {/* Quick date choices */}
        <div className="flex flex-wrap gap-2">
          {quick.map((item) => {
            const active = filters.from === item.from && filters.to === item.to;
            return (
              <Link
                key={item.label}
                href={quickLink(item.from, item.to)}
                className={`inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium ${
                  active ? "bg-primary text-primary-foreground" : "bg-background"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        {/* Search and filters */}
        <Card>
          <CardContent className="pt-4">
            <form
              method="get"
              action="/dashboard/fees/receipts"
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div className="space-y-1 lg:col-span-2">
                <label htmlFor="rq" className="text-xs font-medium text-muted-foreground">
                  Search (name, admission no, receipt no)
                </label>
                <input
                  id="rq"
                  name="q"
                  type="search"
                  defaultValue={filters.q}
                  placeholder="e.g. Adebayo or RCP-2026-00012"
                  className="h-10 w-full rounded-md border bg-transparent px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="rclass" className="text-xs font-medium text-muted-foreground">
                  Class
                </label>
                <select
                  id="rclass"
                  name="classId"
                  defaultValue={filters.classId}
                  className="h-10 w-full rounded-md border bg-transparent px-2 text-sm"
                >
                  <option value="">All classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="rfrom" className="text-xs font-medium text-muted-foreground">
                  From
                </label>
                <input
                  id="rfrom"
                  name="from"
                  type="date"
                  defaultValue={filters.from}
                  className="h-10 w-full rounded-md border bg-transparent px-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="rto" className="text-xs font-medium text-muted-foreground">
                  To
                </label>
                <input
                  id="rto"
                  name="to"
                  type="date"
                  defaultValue={filters.to}
                  className="h-10 w-full rounded-md border bg-transparent px-2 text-sm"
                />
              </div>
              <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
                <button
                  type="submit"
                  className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
                >
                  Search
                </button>
                <Link
                  href="/dashboard/fees/receipts"
                  className="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium"
                >
                  Clear
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Summary and the Print drop-down */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <span className="font-semibold">{receipts.length}</span> receipt
            {receipts.length === 1 ? "" : "s"} · total{" "}
            <span className="font-semibold">{formatCurrency(totalAmount)}</span>
            {selected.size > 0 && (
              <span className="text-muted-foreground"> · {selected.size} ticked</span>
            )}
          </p>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              disabled={receipts.length === 0}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              Print receipts <span aria-hidden>▾</span>
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-30 mt-1 w-72 overflow-hidden rounded-md border bg-background shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => startPrint(receipts)}
                  className="block w-full px-4 py-2.5 text-left text-sm hover:bg-muted"
                >
                  Print all receipts shown ({receipts.length})
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={selectedList.length === 0}
                  onClick={() => startPrint(selectedList)}
                  className="block w-full border-t px-4 py-2.5 text-left text-sm hover:bg-muted disabled:opacity-40"
                >
                  Print ticked receipts ({selectedList.length})
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={todays.length === 0}
                  onClick={() => startPrint(todays)}
                  className="block w-full border-t px-4 py-2.5 text-left text-sm hover:bg-muted disabled:opacity-40"
                >
                  Print today&apos;s receipts ({todays.length})
                </button>
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Prints 8 receipts per A4 page (4 across, 2 down, landscape). In the print
          window choose paper <b>A4</b>, layout <b>Landscape</b> and scale{" "}
          <b>100%</b>. On a phone, choose &ldquo;Save as PDF&rdquo; and print the PDF.
        </p>

        {truncated && (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Showing the latest {maxReceipts} receipts only. Choose a date range or
            class to narrow the list.
          </p>
        )}

        {/* The list */}
        <Card>
          <CardContent className="pt-4">
            {receipts.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No receipts found for this search.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="w-8 pb-2">
                        <input
                          type="checkbox"
                          checked={allTicked}
                          onChange={toggleAll}
                          aria-label="Tick all receipts"
                        />
                      </th>
                      <th className="pb-2 font-medium">Receipt</th>
                      <th className="pb-2 font-medium">Date</th>
                      <th className="pb-2 font-medium">Student</th>
                      <th className="pb-2 font-medium">Class</th>
                      <th className="pb-2 font-medium">Fee</th>
                      <th className="pb-2 text-right font-medium">Paid</th>
                      <th className="pb-2 text-right font-medium">Balance</th>
                      <th className="pb-2 font-medium">Method</th>
                      <th className="pb-2 text-right font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipts.map((r) => (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className="py-2">
                          <input
                            type="checkbox"
                            checked={selected.has(r.id)}
                            onChange={() => toggleOne(r.id)}
                            aria-label={`Tick ${r.receiptNo}`}
                          />
                        </td>
                        <td className="py-2 font-medium">{r.receiptNo}</td>
                        <td className="py-2 whitespace-nowrap">{showDate(r.paidAt)}</td>
                        <td className="py-2">
                          {r.studentName}
                          <div className="text-xs text-muted-foreground">{r.admissionNo}</div>
                        </td>
                        <td className="py-2 whitespace-nowrap">{r.className}</td>
                        <td className="py-2">{r.feeName}</td>
                        <td className="py-2 text-right font-semibold whitespace-nowrap">
                          {formatCurrency(r.amount)}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          {formatCurrency(r.balanceAfterThis)}
                        </td>
                        <td className="py-2 whitespace-nowrap">{methodLabel(r.method)}</td>
                        <td className="py-2 text-right">
                          <Link
                            href={`/dashboard/fees/receipt/${r.id}`}
                            className="text-sm underline"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* The print sheet: invisible on screen, 8 receipts per A4 landscape page */}
      {printSet && (
        <div className="receipt-print-root">
          {pages.map((page, pageIndex) => (
            <div key={pageIndex} className="receipt-page">
              {page.map((r) => (
                <div key={r.id} className="receipt-cell">
                  <h3>{school.name}</h3>
                  {(school.address || school.phone) && (
                    <div className="sub">
                      {[school.address, school.phone].filter(Boolean).join(" · ")}
                    </div>
                  )}
                  <div className="title">PAYMENT RECEIPT</div>
                  <div className="row">
                    <span>Receipt No</span>
                    <span>{r.receiptNo}</span>
                  </div>
                  <div className="row">
                    <span>Date</span>
                    <span>{showDate(r.paidAt)}</span>
                  </div>
                  <div className="row">
                    <span>Student</span>
                    <span>{r.studentName}</span>
                  </div>
                  <div className="row">
                    <span>Adm. No</span>
                    <span>{r.admissionNo}</span>
                  </div>
                  <div className="row">
                    <span>Class</span>
                    <span>{r.className}</span>
                  </div>
                  <div className="row">
                    <span>Fee</span>
                    <span>{r.feeName}</span>
                  </div>
                  {r.termName && (
                    <div className="row">
                      <span>Term</span>
                      <span>{r.termName}</span>
                    </div>
                  )}
                  <div className="amount">
                    <span>Amount paid</span>
                    <span>{formatCurrency(r.amount)}</span>
                  </div>
                  <div className="row">
                    <span>Fee amount</span>
                    <span>{formatCurrency(r.invoiceTotal)}</span>
                  </div>
                  <div className="row">
                    <span>Total paid</span>
                    <span>{formatCurrency(r.paidAfterThis)}</span>
                  </div>
                  <div className="row">
                    <span>Balance</span>
                    <span>{formatCurrency(r.balanceAfterThis)}</span>
                  </div>
                  {r.history.length > 1 && (
                    <div className="history">
                      <div className="head">
                        Paid in {r.history.length} parts
                      </div>
                      <div className="bits">
                        {r.history.map((h, i) => (
                          <div key={i} className="bit">
                            <span>{showShortDate(h.paidAt)}</span>
                            <span>{formatCurrency(h.amount)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="row">
                    <span>Method</span>
                    <span>
                      {methodLabel(r.method)}
                      {r.reference ? ` · ${r.reference}` : ""}
                    </span>
                  </div>
                  <div className="row">
                    <span>Received by</span>
                    <span>{r.receivedBy}</span>
                  </div>
                  <div className="sign">Signed</div>
                  <div className="foot">Thank you. Please keep this receipt.</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

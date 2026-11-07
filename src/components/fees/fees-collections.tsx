"use client";

import { useState } from "react";
import { PrintArea } from "@/components/print/print-area";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import type { CollectionRow, CollectionSummary } from "@/lib/fee-collections";

const COLORS = { full: "#059669", part: "#d97706", owing: "#dc2626", scholarship: "#2563eb" };

function PieChart({ slices, small = false }: { slices: { label: string; value: number; color: string }[]; small?: boolean }) {
  const total = slices.reduce((t, s) => t + s.value, 0);
  const shown = slices.filter((s) => s.value > 0);
  if (total <= 0) {
    return <p className="text-sm text-muted-foreground">No invoices yet, so there is nothing to chart.</p>;
  }

  let angle = -Math.PI / 2;
  const cx = 100;
  const cy = 100;
  const r = 90;

  return (
    <svg viewBox="0 0 200 200" className={small ? "h-32 w-32 shrink-0" : "h-56 w-56 shrink-0"} role="img" aria-label="Fee collection pie chart">
      {shown.length === 1 ? (
        <circle cx={cx} cy={cy} r={r} fill={shown[0].color} />
      ) : (
        shown.map((s) => {
          const sweep = (s.value / total) * Math.PI * 2;
          const start = angle;
          const end = angle + sweep;
          angle = end;
          const x1 = cx + r * Math.cos(start);
          const y1 = cy + r * Math.sin(start);
          const x2 = cx + r * Math.cos(end);
          const y2 = cy + r * Math.sin(end);
          const large = sweep > Math.PI ? 1 : 0;
          return (
            <path
              key={s.label}
              d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`}
              fill={s.color}
              stroke="#ffffff"
              strokeWidth={1.5}
            />
          );
        })
      )}
    </svg>
  );
}

function RowsTable({ rows }: { rows: CollectionRow[] }) {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Period</th>
            <th className="py-2 pr-3 font-medium">Payments</th>
            <th className="py-2 pr-3 text-right font-medium">Collected</th>
            <th className="w-1/3 py-2 pl-3 font-medium print:hidden" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={r.current ? "border-b bg-muted/40 font-medium" : "border-b"}>
              <td className="py-2 pr-3">
                {r.label}
                {r.current ? " (so far)" : ""}
              </td>
              <td className="py-2 pr-3">{r.count}</td>
              <td className="py-2 pr-3 text-right">{formatCurrency(r.total)}</td>
              <td className="py-2 pl-3 print:hidden">
                <div className="h-2 rounded bg-emerald-100">
                  <div
                    className="h-2 rounded bg-emerald-600"
                    style={{ width: `${Math.round((r.total / max) * 100)}%` }}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FeesPieCard({ data, compact = false }: { data: CollectionSummary; compact?: boolean }) {
  const { pie } = data;

  // The full circle is every fee billed: money expected plus fees given as scholarship.
  const totalFees = pie.expected + pie.scholarship.value;
  const pct = (n: number) => (totalFees > 0 ? Math.round((n / totalFees) * 1000) / 10 : 0);
  const deg = (n: number) => (totalFees > 0 ? Math.round((n / totalFees) * 3600) / 10 : 0);
  const scholarshipPupilPct =
    pie.pupils.enrolled > 0 ? Math.round((pie.scholarship.students / pie.pupils.enrolled) * 1000) / 10 : 0;
  const slices = [
    { label: "Fully paid (collected)", value: pie.full.collected, color: COLORS.full, note: `${pie.full.students} students` },
    { label: "Part payment (collected)", value: pie.part.collected, color: COLORS.part, note: `${pie.part.students} students` },
    {
      label: "Still to collect",
      value: pie.owing,
      color: COLORS.owing,
      note: `${pie.part.students + pie.none.students} students owing`,
    },
    {
      label: "Scholarship",
      value: pie.scholarship.value,
      color: COLORS.scholarship,
      note: `${pie.scholarship.students} pupils (${scholarshipPupilPct}% of enrolled pupils)`,
    },
  ];

  return (
      <PrintArea title="Fee collection progress">
        <Card>
          <CardHeader className={compact ? "pb-2" : undefined}>
            <CardTitle>Collection progress</CardTitle>
            <CardDescription>
              Total fees {formatCurrency(totalFees)} · collected {formatCurrency(pie.collected)} (
              {pct(pie.collected)}%) · still to collect {formatCurrency(pie.owing)} ({pct(pie.owing)}%) ·
              scholarship {formatCurrency(pie.scholarship.value)} ({pct(pie.scholarship.value)}%)
            </CardDescription>
            <p className="mt-1 text-sm font-medium">
              All {pie.pupils.enrolled} enrolled pupils: {pie.pupils.full} fully paid · {pie.pupils.part} part
              payment · {pie.pupils.none} nothing paid yet
              {pie.pupils.unbilled > 0 ? ` · ${pie.pupils.unbilled} not invoiced yet` : ""}
              {pie.pupils.scholarship > 0 ? ` · ${pie.pupils.scholarship} on scholarship (not counted as money)` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              The full circle (360°) is the total fees billed, including fees given as scholarship. Scholarship is
              not money received, so it is never counted as collected.
            </p>
          </CardHeader>
          <CardContent className={compact ? "flex flex-wrap items-center gap-4" : "flex flex-wrap items-center gap-6"}>
            <PieChart slices={slices} small={compact} />
            <ul className={compact ? "space-y-2 text-xs" : "space-y-3 text-sm"}>
              {slices.map((s) => (
                <li key={s.label} className="flex items-start gap-3">
                  <span
                    className="mt-1 inline-block h-3 w-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>
                    <span className="font-medium">{s.label}</span>
                    <br />
                    {formatCurrency(s.value)} · {pct(s.value)}% of expected · {deg(s.value)}° of 360°
                    <br />
                    <span className="text-muted-foreground">{s.note}</span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </PrintArea>
  );
}

export function FeesCollections({ data }: { data: CollectionSummary }) {
  const [view, setView] = useState<"daily" | "weekly" | "monthly">("daily");
  const { periods } = data;

  const cards: { label: string; value: { total: number; count: number } | null; note?: string }[] = [
    { label: "Today", value: periods.today },
    { label: "Yesterday", value: periods.yesterday },
    { label: "This week", value: periods.thisWeek, note: "Monday to today" },
    { label: "Last week", value: periods.lastWeek },
    { label: "This month", value: periods.thisMonth },
    { label: "Last month", value: periods.lastMonth },
    { label: data.termName ? `This term (${data.termName})` : "This term", value: periods.thisTerm },
    { label: "All time", value: periods.allTime },
  ];

  return (
    <div className="space-y-4">
      <PrintArea title="Fees collected">
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">How much have we collected?</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((c) => (
              <Card key={c.label}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">{c.label}</CardTitle>
                </CardHeader>
                <CardContent>
                  {c.value ? (
                    <>
                      <div className="text-2xl font-bold text-emerald-600">{formatCurrency(c.value.total)}</div>
                      <p className="text-xs text-muted-foreground">
                        {c.value.count} payment{c.value.count === 1 ? "" : "s"}
                        {c.note ? ` · ${c.note}` : ""}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">No active term set.</p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </PrintArea>

      <FeesPieCard data={data} />

      <PrintArea title="Collections by period">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Collections by period</CardTitle>
            <div className="flex gap-2 print:hidden">
              {(["daily", "weekly", "monthly"] as const).map((v) => (
                <Button
                  key={v}
                  size="sm"
                  variant={view === v ? "default" : "outline"}
                  onClick={() => setView(v)}
                >
                  {v.charAt(0).toUpperCase() + v.slice(1)}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            <RowsTable rows={view === "daily" ? data.daily : view === "weekly" ? data.weekly : data.monthly} />
            <p className="mt-2 text-xs text-muted-foreground">
              Days follow Nigerian time. Weeks run Monday to Sunday. Daily shows the last 14 days, weekly the
              last 8 weeks, monthly the last 6 months.
            </p>
          </CardContent>
        </Card>
      </PrintArea>
    </div>
  );
}

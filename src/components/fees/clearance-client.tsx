"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import type { ClearanceRow, ClearanceTerm } from "@/server/actions/clearance";

type Props = {
  rows: ClearanceRow[];
  terms: ClearanceTerm[];
  term: ClearanceTerm | null;
  totalStudents: number;
  classes: { id: string; name: string }[];
  filters: { classId: string; q: string };
  school: { name: string; address: string; phone: string; motto: string };
};

export type PassLayout = "pass4" | "badge8" | "badge10";

export const LAYOUTS: Record<
  PassLayout,
  { label: string; perPage: number; note: string; page: string; cols: number; rows: number; w: string; h: string }
> = {
  pass4: { label: "Large pass: 4 per page", perPage: 4, note: "A4 landscape", page: "A4 landscape", cols: 2, rows: 2, w: "285mm", h: "197mm" },
  badge8: { label: "Badge: 8 per page", perPage: 8, note: "A4 portrait", page: "A4 portrait", cols: 2, rows: 4, w: "198mm", h: "285mm" },
  badge10: { label: "Badge: 10 per page", perPage: 10, note: "A4 portrait", page: "A4 portrait", cols: 2, rows: 5, w: "198mm", h: "285mm" },
};

// Controls how the passes print. Only active on this page.
export function printCss(layout: PassLayout) {
  const L = LAYOUTS[layout];
  return `
@media screen {
  .clearance-print-root { display: none !important; }
}
@media print {
  @page { size: ${L.page}; margin: 6mm; }
  html, body { background: #fff !important; height: auto !important; }
  aside, header { display: none !important; }
  [data-dashboard-shell], [data-dashboard-shell] > div { display: block !important; min-height: 0 !important; }
  [data-dashboard-shell] main { overflow: visible !important; padding: 0 !important; }
  .clearance-screen, .clearance-page-header { display: none !important; }
  .clearance-print-root { display: block !important; }

  .clearance-page {
    display: grid;
    grid-template-columns: repeat(${L.cols}, 1fr);
    grid-template-rows: repeat(${L.rows}, 1fr);
    width: ${L.w};
    height: ${L.h};
    break-after: page;
    page-break-after: always;
  }
  .clearance-page:last-child { break-after: auto; page-break-after: auto; }

  .pass {
    border: 1.5px dashed #555;
    padding: 5mm 7mm;
    box-sizing: border-box;
    overflow: hidden;
    color: #000;
    background: #fff;
    display: flex;
    flex-direction: column;
    font-size: 10pt;
    line-height: 1.35;
  }
  .pass .box { border: 2px solid #000; padding: 3mm 5mm; height: 100%; display: flex; flex-direction: column; box-sizing: border-box; }
  .pass h3 { font-size: 15pt; font-weight: 800; text-align: center; margin: 0; letter-spacing: 0.02em; }
  .pass .sub { text-align: center; font-size: 8pt; color: #333; }
  .pass .motto { text-align: center; font-size: 8pt; font-style: italic; margin-top: 0.5mm; }
  .pass .title {
    text-align: center; font-weight: 800; letter-spacing: 0.14em; font-size: 12.5pt;
    margin: 3mm 0; padding: 1.2mm 0; border-top: 2px solid #000; border-bottom: 2px solid #000;
  }
  .pass .row { display: flex; justify-content: space-between; gap: 3mm; padding: 0.7mm 0; border-bottom: 1px dotted #999; }
  .pass .row span:first-child { color: #333; flex-shrink: 0; }
  .pass .row span:last-child { text-align: right; font-weight: 700; overflow-wrap: anywhere; }
  .pass .cert { margin: 3mm 0 0; font-size: 9.5pt; text-align: center; }
  .pass .stamp {
    margin: 2.5mm auto 0; border: 2px solid #000; padding: 1mm 6mm; font-weight: 800;
    font-size: 12pt; letter-spacing: 0.18em; transform: rotate(-3deg);
  }
  .pass .signs { margin-top: auto; display: flex; justify-content: space-between; gap: 8mm; padding-top: 7mm; }
  .pass .sign { flex: 1; border-top: 1px solid #000; font-size: 8pt; text-align: center; padding-top: 0.8mm; }
  .pass .foot { text-align: center; font-size: 7pt; color: #444; margin-top: 1.5mm; }

  /* Badge sizes (8 or 10 to an A4 page) */
  .pass.badge8, .pass.badge10 { padding: 1.5mm 2mm; }
  .pass.badge8 .box, .pass.badge10 .box { border-width: 1.5px; padding: 1.5mm 3mm; }
  .pass.badge8 { font-size: 8pt; line-height: 1.25; }
  .pass.badge8 h3 { font-size: 11pt; }
  .pass.badge8 .sub { font-size: 6pt; }
  .pass.badge8 .motto { font-size: 6pt; }
  .pass.badge8 .title { font-size: 8.5pt; margin: 1.2mm 0; padding: 0.6mm 0; border-width: 1.5px; }
  .pass.badge8 .row { padding: 0.4mm 0; }
  .pass.badge8 .cert { font-size: 6.5pt; margin-top: 1mm; }
  .pass.badge8 .stamp { font-size: 8.5pt; margin-top: 1mm; padding: 0.4mm 4mm; border-width: 1.5px; }
  .pass.badge8 .signs { padding-top: 3mm; gap: 6mm; }
  .pass.badge8 .sign { font-size: 6pt; }
  .pass.badge8 .foot { font-size: 5.5pt; margin-top: 0.8mm; }

  .pass.badge10 { font-size: 7.5pt; line-height: 1.2; }
  .pass.badge10 h3 { font-size: 9.5pt; }
  .pass.badge10 .sub, .pass.badge10 .motto, .pass.badge10 .cert, .pass.badge10 .foot { display: none; }
  .pass.badge10 .title { font-size: 8pt; margin: 0.8mm 0; padding: 0.4mm 0; border-width: 1.5px; }
  .pass.badge10 .row { padding: 0.25mm 0; }
  .pass.badge10 .stamp { font-size: 8pt; margin-top: 0.8mm; padding: 0.3mm 4mm; border-width: 1.5px; }
  .pass.badge10 .signs { padding-top: 2.2mm; gap: 6mm; }
  .pass.badge10 .sign { font-size: 5.5pt; }
}
`;
}

function showDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
}

export function ClearanceClient({
  rows,
  terms,
  term,
  totalStudents,
  classes,
  filters,
  school,
}: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [printSet, setPrintSet] = useState<ClearanceRow[] | null>(null);
  const [layout, setLayout] = useState<PassLayout>("badge8");
  const perPage = LAYOUTS[layout].perPage;

  // Open the browser's print window once the passes have been drawn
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

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const selectedRows = useMemo(() => rows.filter((r) => selected.has(r.id)), [rows, selected]);

  const pages = useMemo(() => {
    if (!printSet) return [];
    const out: ClearanceRow[][] = [];
    for (let i = 0; i < printSet.length; i += perPage) out.push(printSet.slice(i, i + perPage));
    return out;
  }, [printSet, perPage]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const classCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.className, (m.get(r.className) ?? 0) + 1);
    return [...m.entries()];
  }, [rows]);

  return (
    <>
      <style>{printCss(layout)}</style>

      <div className="clearance-screen space-y-5">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Term</span>
            <select
              name="termId"
              defaultValue={term?.id ?? ""}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} {t.sessionName}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Class</span>
            <select
              name="classId"
              defaultValue={filters.classId}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="">All classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Name or admission no.</span>
            <input
              name="q"
              defaultValue={filters.q}
              placeholder="Search"
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </label>
          <button type="submit" className="h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground">
            Show
          </button>
        </form>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Card>
            <CardContent className="pt-5">
              <div className="text-3xl font-bold text-emerald-600">{rows.length}</div>
              <p className="text-xs text-muted-foreground">Fully paid and cleared</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-5">
              <div className="text-3xl font-bold">{Math.max(totalStudents - rows.length, 0)}</div>
              <p className="text-xs text-muted-foreground">Still owing (not cleared)</p>
            </CardContent>
          </Card>
          <Card className="col-span-2 lg:col-span-1">
            <CardContent className="pt-5 text-xs text-muted-foreground">
              {term ? `${term.name}, ${term.sessionName}. ` : ""}
              {classCounts.length > 0
                ? classCounts.map(([n, c]) => `${n}: ${c}`).join(" · ")
                : "No cleared students for this selection."}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="text-sm">
            <span className="mr-2 text-muted-foreground">Print as</span>
            <select
              value={layout}
              onChange={(e) => setLayout(e.target.value as PassLayout)}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              {(Object.keys(LAYOUTS) as PassLayout[]).map((k) => (
                <option key={k} value={k}>
                  {LAYOUTS[k].label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={selectedRows.length === 0}
            onClick={() => setPrintSet(selectedRows)}
            className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            Print selected ({selectedRows.length})
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => setPrintSet(rows)}
            className="h-9 rounded-md border px-4 text-sm font-medium disabled:opacity-50"
          >
            Print all shown ({rows.length})
          </button>
          <span className="text-xs text-muted-foreground">
            {LAYOUTS[layout].perPage} per {LAYOUTS[layout].note} page. Set scale to 100%. On a
            phone, choose &ldquo;Save as PDF&rdquo; then print the PDF.
          </span>
        </div>

        <Card>
          <CardContent className="overflow-x-auto pt-4">
            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No student has completed fees for this selection yet. A student appears here
                once every invoice for the term is fully paid.
              </p>
            ) : (
              <table className="w-full min-w-[620px] text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="w-8 py-2">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={allSelected}
                        onChange={() =>
                          setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))
                        }
                      />
                    </th>
                    <th className="py-2 pr-3 font-medium">Student</th>
                    <th className="py-2 pr-3 font-medium">Class</th>
                    <th className="py-2 pr-3 font-medium">Adm. no</th>
                    <th className="py-2 pr-3 text-right font-medium">Fees paid</th>
                    <th className="py-2 pr-3 font-medium">Completed</th>
                    <th className="py-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2">
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.studentName}`}
                          checked={selected.has(r.id)}
                          onChange={() => toggle(r.id)}
                        />
                      </td>
                      <td className="py-2 pr-3 font-medium">{r.studentName}</td>
                      <td className="py-2 pr-3">{r.className}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{r.admissionNo}</td>
                      <td className="py-2 pr-3 text-right">{formatCurrency(r.totalFees)}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{showDate(r.completedAt)}</td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setPrintSet([r])}
                          className="text-primary hover:underline"
                        >
                          Print
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Print sheet: invisible on screen, {perPage} per A4 page */}
      {printSet && (
        <div className="clearance-print-root">
          {pages.map((page, pi) => (
            <div key={pi} className="clearance-page">
              {page.map((r) => (
                <div key={r.id} className={`pass ${layout}`}>
                  <div className="box">
                    <h3>{school.name}</h3>
                    {(school.address || school.phone) && (
                      <div className="sub">
                        {[school.address, school.phone].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    {school.motto && <div className="motto">&ldquo;{school.motto}&rdquo;</div>}
                    <div className="title">FEES CLEARANCE PASS</div>
                    <div className="row">
                      <span>Student</span>
                      <span>{r.studentName}</span>
                    </div>
                    <div className="row">
                      <span>Class</span>
                      <span>{r.className}</span>
                    </div>
                    <div className="row">
                      <span>Admission No</span>
                      <span>{r.admissionNo}</span>
                    </div>
                    <div className="row">
                      <span>Term</span>
                      <span>
                        {r.termName}, {r.sessionName}
                      </span>
                    </div>
                    <div className="row">
                      <span>Clearance No</span>
                      <span>{r.clearanceNo}</span>
                    </div>
                    <p className="cert">
                      This is to certify that the above student has paid all school fees for the
                      term in full and is <b>cleared to attend classes</b>.
                    </p>
                    <div className="stamp">CLEARED</div>
                    <div className="signs">
                      <div className="sign">Bursar / Accountant</div>
                      <div className="sign">Proprietor</div>
                    </div>
                    <div className="foot">
                      Fees completed: {showDate(r.completedAt)} · Valid for {r.termName}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

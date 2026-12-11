"use client";

import { useEffect, useState } from "react";
import { Card, PRINT_CSS } from "@/components/report-cards/report-cards-client";
import type { ReportCardData } from "@/lib/report-card-data";
import type { CardData, ExamCol } from "@/lib/report-card";
import { Button } from "@/components/ui/button";

export function ParentReportCard({
  card,
  exams,
  data,
  nextTerm,
  title,
}: {
  card: CardData;
  exams: ExamCol[];
  data: ReportCardData;
  nextTerm: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => window.print(), 300);
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  return (
    <div className="space-y-2">
      <style>{PRINT_CSS}</style>
      <div className="rc-screen flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-sm text-muted-foreground">
          {card.hasScores && card.position ? `Average ${Math.round(card.average * 10) / 10}% · Position ${card.position} of ${card.classSize}` : "No scores yet"}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : "View"}
        </Button>
        <Button type="button" size="sm" onClick={() => setPrinting(true)}>
          Print
        </Button>
      </div>
      {open && (
        <div className="rc-screen overflow-x-auto pb-2">
          <div className="rc-screen-card">
            <Card card={card} exams={exams} data={data} nextTerm={nextTerm} edit={data.cardEdits[card.student.id]} />
          </div>
        </div>
      )}
      {printing && (
        <div className="rc-print-root">
          <Card card={card} exams={exams} data={data} nextTerm={nextTerm} edit={data.cardEdits[card.student.id]} />
        </div>
      )}
    </div>
  );
}

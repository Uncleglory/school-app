/**
 * Class / subject score analysis for Glory Schools.
 * Bands follow the simplified WAEC-style scale used in the hub:
 *   F9 0–39 | Pass 40–49 | Credit 50–59 | B3 60–79 | B2 80–89 | A1 90–100
 */

export type GradeBandId = "F9" | "PASS" | "CREDIT" | "B3" | "B2" | "A1";

export type GradeBand = {
  id: GradeBandId;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
  /** Tailwind-friendly colour tokens for badges and bars */
  color: string;
  bg: string;
  border: string;
  bar: string;
};

export const GRADE_BANDS: GradeBand[] = [
  { id: "F9", label: "F9 · Failure", shortLabel: "F9", min: 0, max: 39.999, color: "text-red-800", bg: "bg-red-50", border: "border-red-200", bar: "bg-red-500" },
  { id: "PASS", label: "Pass", shortLabel: "Pass", min: 40, max: 49.999, color: "text-orange-800", bg: "bg-orange-50", border: "border-orange-200", bar: "bg-orange-400" },
  { id: "CREDIT", label: "Credit", shortLabel: "Credit", min: 50, max: 59.999, color: "text-amber-800", bg: "bg-amber-50", border: "border-amber-200", bar: "bg-amber-400" },
  { id: "B3", label: "B3", shortLabel: "B3", min: 60, max: 79.999, color: "text-sky-800", bg: "bg-sky-50", border: "border-sky-200", bar: "bg-sky-500" },
  { id: "B2", label: "B2", shortLabel: "B2", min: 80, max: 89.999, color: "text-indigo-800", bg: "bg-indigo-50", border: "border-indigo-200", bar: "bg-indigo-500" },
  { id: "A1", label: "A1", shortLabel: "A1", min: 90, max: 100, color: "text-emerald-800", bg: "bg-emerald-50", border: "border-emerald-200", bar: "bg-emerald-500" },
];

export function gradeBandFor(score: number): GradeBand {
  const n = Number(score);
  if (!Number.isFinite(n)) return GRADE_BANDS[0];
  for (const band of GRADE_BANDS) {
    if (n >= band.min && n <= band.max) return band;
  }
  if (n > 100) return GRADE_BANDS[GRADE_BANDS.length - 1];
  return GRADE_BANDS[0];
}

export type BandCount = {
  id: GradeBandId;
  label: string;
  shortLabel: string;
  count: number;
  percent: number;
  color: string;
  bg: string;
  border: string;
  bar: string;
};

export type ScoreAnalysis = {
  entered: number;
  bands: BandCount[];
  /** % scoring below 40 */
  failurePercent: number;
  /** % scoring 40 and above */
  passAndAbovePercent: number;
  /** % scoring 50 and above */
  creditAndAbovePercent: number;
  /** % scoring 60 and above */
  b3AndAbovePercent: number;
  average: number | null;
};

function pct(count: number, total: number): number {
  if (!total) return 0;
  return Math.round((count / total) * 1000) / 10;
}

/** Analyse a list of numeric scores (already filtered to entered values). */
export function analyseScores(scores: number[]): ScoreAnalysis {
  const entered = scores.length;
  const counts: Record<GradeBandId, number> = {
    F9: 0,
    PASS: 0,
    CREDIT: 0,
    B3: 0,
    B2: 0,
    A1: 0,
  };
  let sum = 0;
  for (const s of scores) {
    const band = gradeBandFor(s);
    counts[band.id] += 1;
    sum += s;
  }
  const bands: BandCount[] = GRADE_BANDS.map((b) => ({
    id: b.id,
    label: b.label,
    shortLabel: b.shortLabel,
    count: counts[b.id],
    percent: pct(counts[b.id], entered),
    color: b.color,
    bg: b.bg,
    border: b.border,
    bar: b.bar,
  }));
  const fail = counts.F9;
  const passUp = entered - fail;
  const creditUp = counts.CREDIT + counts.B3 + counts.B2 + counts.A1;
  const b3Up = counts.B3 + counts.B2 + counts.A1;
  return {
    entered,
    bands,
    failurePercent: pct(fail, entered),
    passAndAbovePercent: pct(passUp, entered),
    creditAndAbovePercent: pct(creditUp, entered),
    b3AndAbovePercent: pct(b3Up, entered),
    average: entered ? Math.round((sum / entered) * 10) / 10 : null,
  };
}

export type SubjectAnalysis = ScoreAnalysis & {
  subjectId: string;
  subjectName: string;
};

export function analyseBySubject(
  subjects: { id: string; name: string }[],
  students: { id: string }[],
  values: Record<string, string>
): { overall: ScoreAnalysis; bySubject: SubjectAnalysis[] } {
  const overallScores: number[] = [];
  const bySubject: SubjectAnalysis[] = subjects.map((sub) => {
    const scores: number[] = [];
    for (const s of students) {
      const raw = values[`${s.id}:${sub.id}`];
      if (raw === undefined || raw.trim() === "") continue;
      const n = Number(raw);
      if (!Number.isFinite(n)) continue;
      scores.push(n);
      overallScores.push(n);
    }
    return { subjectId: sub.id, subjectName: sub.name, ...analyseScores(scores) };
  });
  return { overall: analyseScores(overallScores), bySubject };
}

// Pure helpers for termly report cards. No database access here, so the same
// code works in the browser (when the weights are changed) and can be tested.

export type ExamCol = { id: string; name: string; weight: number };
export type RawScore = { score: number; max: number };

export type StudentRaw = {
  id: string;
  admissionNo: string;
  name: string;
  photoUrl: string | null;
  // subjectId -> examId -> score
  scores: Record<string, Record<string, RawScore>>;
  present: number;
  absent: number;
};

export type SubjectInfo = { id: string; name: string };

export function gradeFor(pct: number): string {
  if (pct >= 70) return "A";
  if (pct >= 60) return "B";
  if (pct >= 50) return "C";
  if (pct >= 45) return "D";
  if (pct >= 40) return "E";
  return "F";
}

export function remarkFor(grade: string): string {
  switch (grade) {
    case "A": return "Excellent";
    case "B": return "Very Good";
    case "C": return "Good";
    case "D": return "Fair";
    case "E": return "Pass";
    default: return "Fail";
  }
}

export function overallComment(avg: number): string {
  if (avg >= 70) return "An excellent result. Keep it up.";
  if (avg >= 60) return "A very good result. Aim even higher.";
  if (avg >= 50) return "A good result. There is room for improvement.";
  if (avg >= 45) return "A fair result. More effort is needed.";
  if (avg >= 40) return "A weak pass. Please work harder next term.";
  return "A poor result. Serious improvement is needed.";
}

export function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export type SubjectRow = {
  subjectId: string;
  subjectName: string;
  // examId -> points earned out of that exam's weight (null = no score)
  cells: Record<string, number | null>;
  rawCells: Record<string, RawScore | null>;
  total: number;
  outOf: number;
  pct: number;
  grade: string;
  remark: string;
  classAvg: number;
};

export type CardData = {
  student: StudentRaw;
  rows: SubjectRow[];
  overallTotal: number;
  overallOutOf: number;
  average: number; // percentage
  grade: string;
  position: number | null;
  classSize: number; // students with scores
  hasScores: boolean;
};

function subjectTotal(
  byExam: Record<string, RawScore> | undefined,
  exams: ExamCol[],
): { total: number; outOf: number; cells: Record<string, number | null>; rawCells: Record<string, RawScore | null> } | null {
  let total = 0;
  let outOf = 0;
  let any = false;
  const cells: Record<string, number | null> = {};
  const rawCells: Record<string, RawScore | null> = {};
  for (const e of exams) {
    const s = byExam?.[e.id];
    if (!s || e.weight <= 0 || s.max <= 0) {
      cells[e.id] = null;
      rawCells[e.id] = null;
      continue;
    }
    any = true;
    const points = (s.score / s.max) * e.weight;
    cells[e.id] = points;
    rawCells[e.id] = { score: s.score, max: s.max };
    total += points;
    outOf += e.weight;
  }
  if (!any) return null;
  return { total, outOf, cells, rawCells };
}

export function buildCards(
  students: StudentRaw[],
  subjects: SubjectInfo[],
  exams: ExamCol[],
): CardData[] {
  // First pass: every student's subject totals
  const perStudent = students.map((st) => {
    const rows: Omit<SubjectRow, "classAvg">[] = [];
    for (const sub of subjects) {
      const t = subjectTotal(st.scores[sub.id], exams);
      if (!t) continue;
      const pct = t.outOf > 0 ? (t.total / t.outOf) * 100 : 0;
      const grade = gradeFor(pct);
      rows.push({
        subjectId: sub.id,
        subjectName: sub.name,
        cells: t.cells,
        rawCells: t.rawCells,
        total: t.total,
        outOf: t.outOf,
        pct,
        grade,
        remark: remarkFor(grade),
      });
    }
    return { st, rows };
  });

  // Class average per subject (mean of the totals of students who have a score)
  const sums: Record<string, { sum: number; n: number }> = {};
  for (const p of perStudent) {
    for (const r of p.rows) {
      const s = (sums[r.subjectId] ||= { sum: 0, n: 0 });
      s.sum += r.total;
      s.n += 1;
    }
  }

  const cards: CardData[] = perStudent.map(({ st, rows }) => {
    const overallTotal = rows.reduce((a, r) => a + r.total, 0);
    const overallOutOf = rows.reduce((a, r) => a + r.outOf, 0);
    const average = overallOutOf > 0 ? (overallTotal / overallOutOf) * 100 : 0;
    return {
      student: st,
      rows: rows.map((r) => ({
        ...r,
        classAvg: sums[r.subjectId] ? sums[r.subjectId].sum / sums[r.subjectId].n : 0,
      })),
      overallTotal,
      overallOutOf,
      average,
      grade: gradeFor(average),
      position: null,
      classSize: 0,
      hasScores: rows.length > 0,
    };
  });

  // Position in class: students with equal averages share a position
  const ranked = cards.filter((c) => c.hasScores);
  const key = (c: CardData) => Math.round(c.average * 100) / 100;
  for (const c of ranked) {
    c.position = 1 + ranked.filter((o) => key(o) > key(c)).length;
    c.classSize = ranked.length;
  }
  return cards;
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

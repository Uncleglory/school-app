export type ExamKey = "WAEC" | "NECO" | "BECE" | "PRIMARY" | "NAPPS";
export type ExamGroup = "ssce" | "bece" | "primary";

export const EXAM_GROUPS: Record<
  ExamGroup,
  { title: string; full: string; exams: { key: ExamKey; label: string }[] }
> = {
  ssce: {
    title: "SSCE",
    full: "Senior Secondary School Certificate Examination",
    exams: [
      { key: "WAEC", label: "WAEC" },
      { key: "NECO", label: "NECO" },
    ],
  },
  bece: {
    title: "JSS3 (BECE)",
    full: "Junior Secondary (JSS3) Certificate Examination",
    exams: [{ key: "BECE", label: "JSS3 / BECE" }],
  },
  primary: {
    title: "Primary Certificate",
    full: "Primary School Leaving Certificate Examination",
    exams: [{ key: "PRIMARY", label: "Primary Six Leaving Certificate" },
      { key: "NAPPS", label: "NAPPS Examination" }],
  },
};

export type ExamRegRow = {
  id: string;
  studentId: string | null;
  candidateName: string;
  className: string | null;
  examNumber: string | null;
  amountDue: number;
  paid1: number;
  paid2: number;
  paid3: number;
  paid1At: string | null;
  paid2At: string | null;
  paid3At: string | null;
};

export function totalPaid(r: Pick<ExamRegRow, "paid1" | "paid2" | "paid3">) {
  return r.paid1 + r.paid2 + r.paid3;
}

export function regStatus(r: ExamRegRow): "PAID" | "PART" | "UNPAID" {
  const paid = totalPaid(r);
  if (paid <= 0) return "UNPAID";
  if (r.amountDue > 0 && paid >= r.amountDue) return "PAID";
  return "PART";
}

export function groupForExam(key: string): ExamGroup | null {
  for (const [g, v] of Object.entries(EXAM_GROUPS)) {
    if (v.exams.some((e) => e.key === key)) return g as ExamGroup;
  }
  return null;
}

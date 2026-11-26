export type ExamKey = "WAEC" | "NECO" | "BECE" | "PRIMARY" | "NAPPS";
export type ExamGroup = "ssce" | "bece" | "primary";

export const WAEC_NECO_EXAM_FEE = 60_000;
export const WAEC_NECO_LOGISTICS_FEE = 20_000;
export const WAEC_NECO_TOTAL_FEE = WAEC_NECO_EXAM_FEE + WAEC_NECO_LOGISTICS_FEE;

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

/**
 * WAEC/NECO receipts are allocated to the examination fee first, then logistics.
 * This keeps the historical instalment ledger intact while reporting the two
 * components separately. Other examination types remain a single fee.
 */
export function examPaymentBreakdown(
  exam: string,
  amountDue: number,
  paid: number,
) {
  if (exam !== "WAEC" && exam !== "NECO") {
    return {
      examFeeDue: amountDue,
      examFeePaid: Math.min(paid, amountDue),
      logisticsDue: 0,
      logisticsPaid: 0,
    };
  }

  // The WAEC/NECO assessment base is fixed per candidate:
  // ₦60,000 examination fee + ₦20,000 logistics = ₦80,000 total.
  // Percentage calculations must always use the ₦60,000 exam-fee component.
  const examFeeDue = WAEC_NECO_EXAM_FEE;
  const logisticsDue = WAEC_NECO_LOGISTICS_FEE;
  const examFeePaid = Math.min(paid, examFeeDue);
  const logisticsPaid = Math.min(
    Math.max(paid - examFeeDue, 0),
    logisticsDue,
  );

  return { examFeeDue, examFeePaid, logisticsDue, logisticsPaid };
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

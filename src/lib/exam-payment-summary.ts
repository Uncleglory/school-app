import type { ExamKey } from "@/lib/exam-payments";

export const SUMMARY_EXAMS: { key: ExamKey; label: string; full: string }[] = [
  { key: "WAEC", label: "WAEC", full: "West African Senior School Certificate Examination" },
  { key: "NECO", label: "NECO", full: "National Examinations Council (SSCE)" },
  { key: "BECE", label: "BECE", full: "Junior Secondary (JSS3) Certificate Examination" },
  { key: "NAPPS", label: "NAPPS", full: "NAPPS Examination" },
  { key: "PRIMARY", label: "Primary 6 Leaving Certificate", full: "Primary School Leaving Certificate Examination" },
];

export function summaryExamBySlug(slug: string) {
  return SUMMARY_EXAMS.find((e) => e.key.toLowerCase() === slug.toLowerCase()) ?? null;
}

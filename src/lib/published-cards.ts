import { db } from "@/lib/db";
import { loadReportCardData } from "@/lib/report-card-data";
import type { ReportCardData } from "@/lib/report-card-data";
import { buildCards, type CardData, type ExamCol } from "@/lib/report-card";

export type PublishedCard = {
  title: string;
  card: CardData;
  exams: ExamCol[];
  data: ReportCardData; // no other student's information: students is always empty
  nextTerm: string;
};

/**
 * The report cards the school has released for a class, reduced to one child's own card.
 * Positions are worked out from the whole class, but nothing about other students is passed on.
 */
export async function getPublishedCardsFor(studentId: string, classId: string | null): Promise<PublishedCard[]> {
  const out: PublishedCard[] = [];
  if (!classId) return out;
  const pubs = await db.reportCardPublication.findMany({
    where: { classId, isPublished: true },
    orderBy: { publishedAt: "desc" },
    select: { termId: true, classId: true, publishedAt: true },
  });
  for (const pub of pubs) {
    const full = await loadReportCardData({ termId: pub.termId, classId: pub.classId });
    // The current publication schema does not persist per-exam weights; use equal weighting.
    const exams: ExamCol[] = full.exams.map((e) => ({ id: e.id, name: e.name, weight: 100 }));
    const mine = buildCards(full.students, full.subjects, exams).find((c) => c.student.id === studentId);
    if (!mine) continue;
    out.push({
      title: full.term ? `${full.term.name} · ${full.term.sessionName} session` : "Report card",
      card: mine,
      exams,
      data: { ...full, students: [], terms: [], classes: [], publication: null },
      nextTerm: "",
    });
  }
  return out;
}

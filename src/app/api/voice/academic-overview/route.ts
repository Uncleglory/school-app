import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  authorizeVoiceRequest,
  VOICE_ATTENDANCE_ROLES,
} from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

// Read-only academic snapshot. This endpoint returns counts and an aggregate
// score only; it never returns student names, IDs, marks or other personal data.
export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_ATTENDANCE_ROLES);
  if ("error" in gate) return gate.error;

  const activeTerm = await db.term.findFirst({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      academicYear: { select: { name: true } },
    },
  });

  if (!activeTerm) {
    return NextResponse.json({
      academicYear: null,
      activeTerm: null,
      counts: {
        exams: 0,
        publishedExams: 0,
        draftExams: 0,
        resultEntries: 0,
        releasedPapers: 0,
        questionBankItems: 0,
        publishedReportCards: 0,
      },
      averageScore: null,
      readOnly: true,
      message: "There is no active term, so no active-term academic figures are available.",
    });
  }

  const [exams, resultEntries, releasedPapers, questionBankItems, publishedReportCards, scoreSummary] =
    await Promise.all([
      db.exam.count({ where: { termId: activeTerm.id } }),
      db.examResult.count({ where: { exam: { termId: activeTerm.id } } }),
      db.examPaperRelease.count({ where: { exam: { termId: activeTerm.id } } }),
      db.examQuestion.count({ where: { exam: { termId: activeTerm.id } } }),
      db.reportCardPublication.count({
        where: { termId: activeTerm.id, isPublished: true },
      }),
      db.examResult.aggregate({
        where: { exam: { termId: activeTerm.id } },
        _avg: { score: true },
        _count: { _all: true },
      }),
    ]);

  const publishedExams = await db.exam.count({
    where: { termId: activeTerm.id, isPublished: true },
  });

  return NextResponse.json({
    academicYear: activeTerm.academicYear.name,
    activeTerm: activeTerm.name,
    counts: {
      exams,
      publishedExams,
      draftExams: exams - publishedExams,
      resultEntries,
      releasedPapers,
      questionBankItems,
      publishedReportCards,
    },
    averageScore:
      scoreSummary._count._all > 0
        ? Number(scoreSummary._avg.score ?? 0)
        : null,
    readOnly: true,
    message:
      "Result entries count student-subject records, not unique students. Average score is an aggregate across recorded results only; it is not a class ranking or a measure of students without entered marks.",
  });
}

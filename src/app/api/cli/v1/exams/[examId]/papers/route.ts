import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { cliError, cliJson, parsePagination, requireCliReadAccess } from "@/lib/cli-read-auth";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ examId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const access = await requireCliReadAccess();
  if (!access.ok) return access.response;

  const { examId } = await context.params;
  if (!examId || examId.length > 100) {
    return cliError("INVALID_QUERY", "A valid examId is required.", 400);
  }

  const pagination = parsePagination(request.nextUrl.searchParams);
  if (!pagination) {
    return cliError("INVALID_QUERY", "page must be positive and pageSize must be between 1 and 50.", 400);
  }

  const classId = request.nextUrl.searchParams.get("classId")?.trim() || undefined;
  const subjectId = request.nextUrl.searchParams.get("subjectId")?.trim() || undefined;
  if ((classId && classId.length > 100) || (subjectId && subjectId.length > 100)) {
    return cliError("INVALID_QUERY", "Filter IDs are invalid.", 400);
  }

  try {
    const exam = await db.exam.findUnique({
      where: { id: examId },
      select: { id: true, name: true },
    });
    if (!exam) return cliError("NOT_FOUND", "Examination session not found.", 404);

    const where = {
      examId,
      ...(classId ? { classId } : {}),
      ...(subjectId ? { subjectId } : {}),
    };

    const [total, paperGroups] = await Promise.all([
      db.examQuestion.groupBy({ by: ["classId", "subjectId"], where }).then((groups) => groups.length),
      db.examQuestion.groupBy({
        by: ["classId", "subjectId"],
        where,
        orderBy: [{ classId: "asc" }, { subjectId: "asc" }],
        skip: pagination.skip,
        take: pagination.take,
      }),
    ]);

    if (classId && paperGroups.length === 0) {
      const exists = await db.examQuestion.findFirst({
        where: { examId, classId },
        select: { id: true },
      });
      if (!exists) return cliError("INVALID_QUERY", "classId is not part of this examination.", 400);
    }
    if (subjectId && paperGroups.length === 0) {
      const exists = await db.examQuestion.findFirst({
        where: { examId, subjectId },
        select: { id: true },
      });
      if (!exists) return cliError("INVALID_QUERY", "subjectId is not part of this examination.", 400);
    }

    const rows = paperGroups.length
      ? await db.examQuestion.findMany({
          where: {
            examId,
            OR: paperGroups.map((group) => ({
              classId: group.classId,
              subjectId: group.subjectId,
            })),
          },
          orderBy: [{ class: { name: "asc" } }, { subject: { name: "asc" } }, { section: "asc" }, { number: "asc" }],
          select: {
            id: true,
            class: { select: { id: true, name: true } },
            subject: { select: { id: true, name: true, code: true } },
            section: true,
            number: true,
            questionText: true,
            optionA: true,
            optionB: true,
            optionC: true,
            optionD: true,
            correctAnswer: true,
            marks: true,
          },
        })
      : [];

    const papers = new Map<string, {
      class: { id: string; name: string };
      subject: { id: string; name: string; code: string };
      sections: Map<string, Array<{
        id: string;
        number: number;
        questionText: string;
        options: { A: string | null; B: string | null; C: string | null; D: string | null };
        correctAnswer: string | null;
        marks: number;
      }>>;
    }>();

    for (const row of rows) {
      const key = row.class.id + ":" + row.subject.id;
      if (!papers.has(key)) {
        papers.set(key, { class: row.class, subject: row.subject, sections: new Map() });
      }
      const paper = papers.get(key)!;
      if (!paper.sections.has(row.section)) paper.sections.set(row.section, []);
      paper.sections.get(row.section)!.push({
        id: row.id,
        number: row.number,
        questionText: row.questionText,
        options: { A: row.optionA, B: row.optionB, C: row.optionC, D: row.optionD },
        correctAnswer: row.correctAnswer,
        marks: row.marks,
      });
    }

    return cliJson({
      exam,
      data: Array.from(papers.values()).map((paper) => ({
        class: paper.class,
        subject: paper.subject,
        sections: Array.from(paper.sections.entries()).map(([name, questions]) => ({ name, questions })),
      })),
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
    });
  } catch {
    return cliError("INTERNAL_ERROR", "Unable to retrieve examination papers.", 500);
  }
}

import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { cliError, cliJson, parsePagination, requireCliReadAccess } from "@/lib/cli-read-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = await requireCliReadAccess();
  if (!access.ok) return access.response;

  const pagination = parsePagination(request.nextUrl.searchParams);
  if (!pagination) {
    return cliError("INVALID_QUERY", "page must be positive and pageSize must be between 1 and 50.", 400);
  }

  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length > 100) {
    return cliError("INVALID_QUERY", "q must not exceed 100 characters.", 400);
  }

  try {
    const where = q ? { name: { contains: q, mode: "insensitive" as const } } : {};
    const [total, exams] = await Promise.all([
      db.exam.count({ where }),
      db.exam.findMany({
        where,
        orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          name: true,
          type: true,
          isPublished: true,
          startDate: true,
          endDate: true,
          academicYear: { select: { name: true } },
          term: { select: { name: true } },
          _count: { select: { questions: true } },
        },
      }),
    ]);

    const data = await Promise.all(exams.map(async (exam) => {
      const papers = await db.examQuestion.groupBy({
        by: ["classId", "subjectId"],
        where: { examId: exam.id },
      });
      return {
        id: exam.id,
        name: exam.name,
        type: exam.type,
        isPublished: exam.isPublished,
        startDate: exam.startDate,
        endDate: exam.endDate,
        academicYear: exam.academicYear.name,
        term: exam.term?.name ?? null,
        paperCount: papers.length,
        questionCount: exam._count.questions,
      };
    }));

    return cliJson({
      data,
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
    });
  } catch {
    return cliError("INTERNAL_ERROR", "Unable to retrieve examination sessions.", 500);
  }
}

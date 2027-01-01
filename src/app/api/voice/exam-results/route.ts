import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { getTeacherAssignments, teacherHasSubjectAssignment } from "@/server/teacher-access";

export const dynamic = "force-dynamic";

const RESULTS_ROLES: Role[] = ["ADMIN", "MANAGER", "TEACHER"];
const querySchema = z.object({
  examName: z.string().trim().min(1).max(100).optional(),
  year: z.string().trim().min(4).max(12).optional(),
  termName: z.string().trim().min(1).max(40).optional(),
  className: z.string().trim().min(1).max(60).optional(),
  subjectName: z.string().trim().min(1).max(80).optional(),
  studentSearch: z.string().trim().min(1).max(80).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, RESULTS_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid exam, year, term, class, subject or student filter." }, { status: 400 });
  }

  const filters = parsed.data;
  const hasExamFilter = Boolean(filters.examName || filters.year || filters.termName);
  const activeTerm = !hasExamFilter
    ? await db.term.findFirst({ where: { isActive: true }, select: { id: true } })
    : null;

  const examWhere: Prisma.ExamWhereInput = {
    ...(filters.examName ? { name: { contains: filters.examName, mode: "insensitive" } } : {}),
    ...(filters.year ? { academicYear: { name: { contains: filters.year, mode: "insensitive" } } } : {}),
    ...(filters.termName ? { term: { name: { contains: filters.termName, mode: "insensitive" } } } : {}),
    ...(!hasExamFilter && activeTerm ? { termId: activeTerm.id } : {}),
  };

  const exams = await db.exam.findMany({
    where: examWhere,
    select: {
      id: true,
      name: true,
      type: true,
      isPublished: true,
      startDate: true,
      term: { select: { name: true } },
      academicYear: { select: { name: true } },
    },
    orderBy: { startDate: "desc" },
    take: 20,
  });

  if (!exams.length) {
    return NextResponse.json({
      selectedExam: null,
      availableExams: [],
      resultCount: 0,
      message: "No examination matches the requested filters. Try another examination name, term or academic year.",
      readOnly: true,
    });
  }

  const selectedExam = exams[0];
  let teacherAssignments: Awaited<ReturnType<typeof getTeacherAssignments>> | null = null;
  if (gate.caller.role === "TEACHER") {
    teacherAssignments = await getTeacherAssignments(gate.caller.userId);
  }

  const studentFilter: Prisma.StudentWhereInput = {
    ...(filters.className ? { class: { name: { contains: filters.className, mode: "insensitive" } } } : {}),
    ...(filters.studentSearch ? {
      OR: [
        { firstName: { contains: filters.studentSearch, mode: "insensitive" } },
        { lastName: { contains: filters.studentSearch, mode: "insensitive" } },
        { otherName: { contains: filters.studentSearch, mode: "insensitive" } },
        { admissionNo: { contains: filters.studentSearch, mode: "insensitive" } },
      ],
    } : {}),
    ...(teacherAssignments ? { classId: { in: teacherAssignments.classIds } } : {}),
  };
  const where: Prisma.ExamResultWhereInput = {
    examId: selectedExam.id,
    student: studentFilter,
    ...(filters.subjectName ? { subject: { name: { contains: filters.subjectName, mode: "insensitive" } } } : {}),
  };

  const rawResults = await db.examResult.findMany({
    where,
    select: {
      subjectId: true,
      score: true,
      maxScore: true,
      grade: true,
      remark: true,
      student: {
        select: {
          firstName: true,
          lastName: true,
          otherName: true,
          admissionNo: true,
          classId: true,
          class: { select: { name: true } },
        },
      },
      subject: { select: { name: true } },
    },
    orderBy: [{ student: { lastName: "asc" } }, { subject: { name: "asc" } }],
  });

  const permittedResults = teacherAssignments
    ? rawResults.filter((result) =>
        Boolean(result.student.classId) &&
        teacherHasSubjectAssignment(teacherAssignments!, result.student.classId!, result.subjectId)
      )
    : rawResults;

  const rows = permittedResults.map((result) => ({
    student: [result.student.firstName, result.student.otherName, result.student.lastName].filter(Boolean).join(" "),
    admissionNo: result.student.admissionNo,
    className: result.student.class?.name ?? "No class",
    subject: result.subject.name,
    score: result.score.toNumber(),
    maxScore: result.maxScore.toNumber(),
    grade: result.grade,
    remark: result.remark,
  }));

  const uniqueStudents = new Set(rows.map((row) => row.admissionNo));
  const uniqueSubjects = new Set(rows.map((row) => row.subject));
  const totalScore = rows.reduce((sum, row) => sum + row.score, 0);
  const totalMax = rows.reduce((sum, row) => sum + row.maxScore, 0);
  const filtered = rows;
  const start = (filters.page - 1) * filters.pageSize;
  const selected = filtered.slice(start, start + filters.pageSize);

  const classContext = filters.className
    ? await db.class.findFirst({ where: { name: { equals: filters.className, mode: "insensitive" } }, select: { id: true, name: true } })
    : null;
  let availableSubjects = classContext
    ? (await db.classSubject.findMany({ where: { classId: classContext.id }, include: { subject: { select: { name: true } } } })).map((item) => item.subject.name)
    : [];
  if (classContext && availableSubjects.length === 0 && gate.caller.role !== "TEACHER") {
    availableSubjects = (await db.subject.findMany({ select: { name: true }, orderBy: { name: "asc" } })).map((item) => item.name);
  }
  if (classContext && teacherAssignments) {
    availableSubjects = availableSubjects.filter((name) => {
      const subject = classContext && classContext.id
        ? null
        : null;
      return Boolean(subject);
    });
  }

  return NextResponse.json({
    classContext: classContext ? { name: classContext.name, availableSubjects } : null,
    selectedExam: {
      name: selectedExam.name,
      term: selectedExam.term?.name ?? "No term",
      academicYear: selectedExam.academicYear.name,
      published: selectedExam.isPublished,
      startDate: selectedExam.startDate.toISOString().slice(0, 10),
    },
    availableExams: exams.map((exam) => ({
      name: exam.name,
      term: exam.term?.name ?? "No term",
      academicYear: exam.academicYear.name,
      published: exam.isPublished,
    })),
    summary: {
      resultEntries: rows.length,
      students: uniqueStudents.size,
      subjects: uniqueSubjects.size,
      averagePercent: totalMax > 0 ? Number(((totalScore / totalMax) * 100).toFixed(1)) : null,
    },
    resultCount: filtered.length,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages: Math.max(1, Math.ceil(filtered.length / filters.pageSize)),
    hasMore: start + selected.length < filtered.length,
    results: selected,
    readOnly: true,
    message:
      "Results are individual student-subject entries, not one row per student. Teachers see only results for their assigned classes and subjects. Published indicates whether results have been released to students and parents; this report does not publish or alter marks.",
  });
}

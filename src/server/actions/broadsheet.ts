"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";

export type BroadsheetBand = "SENIOR" | "JUNIOR" | "PRIMARY" | "EARLY_YEARS";

function classOrder(name: string, band: BroadsheetBand): number {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (band === "SENIOR" || band === "JUNIOR") return Number(value.match(/\d+/)?.[0] ?? 99);
  if (value.startsWith("primary") || value.startsWith("pry") || value.startsWith("basic")) {
    return Number(value.match(/\d+/)?.[0] ?? 1);
  }
  if (value.startsWith("nursery") || value.startsWith("nosh")) {
    return 10 + (10 - Number(value.match(/\d+/)?.[0] ?? 1));
  }
  if (value.startsWith("kg") || value.startsWith("kindergarten")) {
    return 20 + (10 - Number(value.match(/\d+/)?.[0] ?? 1));
  }
  if (value.startsWith("creche")) return 40;
  return 50;
}

function isIncludedClass(name: string): boolean {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return /^(?:sss|ss)[123]/.test(value) ||
    /^jss[123]/.test(value) ||
    /^(?:primary|pry|basic)[1-6]/.test(value) ||
    /^(?:nursery|nosh)[123]$/.test(value) ||
    /^(?:kg|kindergarten)[12]$/.test(value) ||
    value === "creche";
}

function bandForClass(name: string): BroadsheetBand {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (value.startsWith("ss") || value.includes("senior")) return "SENIOR";
  if (value.startsWith("jss") || value.includes("junior")) return "JUNIOR";
  if (/^(?:nursery|nosh|kg|kindergarten|creche)/.test(value)) return "EARLY_YEARS";
  return "PRIMARY";
}

/**
 * Read-only school-wide broadsheet source. It combines every exam register
 * belonging to the selected academic year and term, so class-specific exam
 * registers still appear together in one school-wide view.
 */
export async function getSchoolBroadsheet(academicYearId: string, termId: string | null) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only school administrators can view the full-school broadsheet");
  }
  if (!academicYearId) throw new Error("Choose an academic year first");

  const [exams, classes, allSubjects] = await Promise.all([
    db.exam.findMany({
      where: { academicYearId, termId: termId ?? null },
      select: {
        id: true,
        name: true,
        startDate: true,
        term: { select: { name: true } },
        academicYear: { select: { name: true } },
        _count: { select: { results: true } },
      },
      orderBy: { startDate: "desc" },
    }),
    db.class.findMany({
      include: {
        subjects: { include: { subject: { select: { id: true, name: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    db.subject.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  if (!exams.length) throw new Error("No examination registers exist for this academic session");

  const includedClasses = classes.filter((item) => isIncludedClass(item.name));
  const classIds = includedClasses.map((item) => item.id);
  const examIds = exams.map((item) => item.id);
  const [students, results] = await Promise.all([
    db.student.findMany({
      where: { status: "ACTIVE", classId: { in: classIds } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        otherName: true,
        admissionNo: true,
        classId: true,
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { otherName: "asc" }],
    }),
    db.examResult.findMany({
      where: { examId: { in: examIds }, student: { classId: { in: classIds }, status: "ACTIVE" } },
      select: {
        examId: true,
        studentId: true,
        subjectId: true,
        score: true,
        maxScore: true,
        exam: { select: { startDate: true } },
      },
      orderBy: { exam: { startDate: "asc" } },
    }),
  ]);

  const studentsByClass = new Map<string, typeof students>();
  for (const student of students) {
    if (!student.classId) continue;
    const rows = studentsByClass.get(student.classId) ?? [];
    rows.push(student);
    studentsByClass.set(student.classId, rows);
  }

  const resultMap: Record<string, { score: number; maxScore: number; startedAt: number }> = {};
  for (const result of results) {
    const key = `${result.studentId}:${result.subjectId}`;
    const startedAt = result.exam.startDate.getTime();
    const previous = resultMap[key];
    // If the same learner/subject appears in more than one register in the
    // term, use the latest exam register rather than double-counting it.
    if (!previous || startedAt >= previous.startedAt) {
      resultMap[key] = {
        score: Number(result.score),
        maxScore: Number(result.maxScore),
        startedAt,
      };
    }
  }

  const grouped: Record<BroadsheetBand, {
    id: string;
    name: string;
    students: { id: string; name: string; admissionNo: string }[];
    subjects: { id: string; name: string }[];
    scores: Record<string, { score: number; maxScore: number }>;
  }[]> = { SENIOR: [], JUNIOR: [], PRIMARY: [], EARLY_YEARS: [] };

  for (const klass of includedClasses) {
    const band = bandForClass(klass.name);
    const enrolled = studentsByClass.get(klass.id) ?? [];
    const offered = klass.subjects.map((item) => item.subject);
    // Retain the existing results-entry fallback for older classes without
    // explicit ClassSubject setup, while using configured subjects elsewhere.
    const classSubjects = (offered.length ? offered : allSubjects)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
    const scores: Record<string, { score: number; maxScore: number }> = {};
    for (const student of enrolled) {
      for (const subject of classSubjects) {
        const result = resultMap[`${student.id}:${subject.id}`];
        if (result) scores[`${student.id}:${subject.id}`] = {
          score: result.score,
          maxScore: result.maxScore,
        };
      }
    }

    grouped[band].push({
      id: klass.id,
      name: klass.name,
      students: enrolled.map((student) => ({
        id: student.id,
        name: [student.lastName, student.firstName, student.otherName].filter(Boolean).join(" ").toUpperCase(),
        admissionNo: student.admissionNo,
      })),
      subjects: classSubjects,
      scores,
    });
  }

  for (const band of ["SENIOR", "JUNIOR", "PRIMARY", "EARLY_YEARS"] as const) {
    grouped[band].sort((a, b) => classOrder(a.name, band) - classOrder(b.name, band) || a.name.localeCompare(b.name));
  }

  const union = (rows: typeof grouped.SENIOR) => {
    const map = new Map<string, { id: string; name: string }>();
    for (const klass of rows) for (const subject of klass.subjects) map.set(subject.id, subject);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  };

  const firstExam = exams[0];
  const examCount = exams.length;
  const resultRows = exams.reduce((sum, item) => sum + item._count.results, 0);
  const sessionKey = `${academicYearId}::${termId ?? "none"}`;

  return {
    exam: {
      id: sessionKey,
      sessionKey,
      academicYearId,
      termId,
      name: firstExam.term?.name ?? firstExam.name,
      academicYear: firstExam.academicYear.name,
      term: firstExam.term?.name ?? null,
      examCount,
      examNames: exams.map((item) => item.name),
      resultRows,
    },
    bands: {
      SENIOR: { label: "Senior Secondary", classes: grouped.SENIOR, subjects: union(grouped.SENIOR) },
      JUNIOR: { label: "Junior Secondary", classes: grouped.JUNIOR, subjects: union(grouped.JUNIOR) },
      PRIMARY: { label: "Primary", classes: grouped.PRIMARY, subjects: union(grouped.PRIMARY) },
      EARLY_YEARS: { label: "Lower Classes · Early Years", classes: grouped.EARLY_YEARS, subjects: union(grouped.EARLY_YEARS) },
    },
  };
}

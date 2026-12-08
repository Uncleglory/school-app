"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";

export type BroadsheetBand = "SENIOR" | "JUNIOR" | "PRIMARY";

function classOrder(name: string, band: BroadsheetBand): number {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (band === "SENIOR") return Number(value.match(/\\d+/)?.[0] ?? 99);
  if (band === "JUNIOR") return Number(value.match(/\\d+/)?.[0] ?? 99);
  if (value.startsWith("primary") || value.startsWith("pry") || value.startsWith("basic")) {
    return Number(value.match(/\\d+/)?.[0] ?? 1);
  }
  if (value.startsWith("nursery") || value.startsWith("nosh")) {
    return 10 + (10 - Number(value.match(/\\d+/)?.[0] ?? 1));
  }
  if (value.startsWith("kg") || value.startsWith("kindergarten")) {
    return 20 + (10 - Number(value.match(/\\d+/)?.[0] ?? 1));
  }
  if (value.startsWith("creche")) return 40;
  return 50;
}

function isIncludedClass(name: string): boolean {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return /^(?:sss|ss)[123]/.test(value) ||
    /^jss[123]/.test(value) ||
    /^(?:primary|pry|basic)[1-5]/.test(value) ||
    /^(?:nursery|nosh)[12]$/.test(value) ||
    /^(?:kg|kindergarten)[12]$/.test(value) ||
    value === "creche";
}

function bandForClass(name: string): BroadsheetBand {
  const value = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (value.startsWith("ss") || value.includes("senior")) return "SENIOR";
  if (value.startsWith("jss") || value.includes("junior")) return "JUNIOR";
  return "PRIMARY";
}

/**
 * Read-only school-wide broadsheet source. Existing ExamResult rows are only
 * read; this action never creates, updates, or deletes student/result records.
 */
export async function getSchoolBroadsheet(examId: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only school administrators can view the full-school broadsheet");
  }
  if (!examId) throw new Error("Choose an examination first");

  const [exam, classes, allSubjects] = await Promise.all([
    db.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        name: true,
        academicYear: { select: { name: true } },
        term: { select: { name: true } },
      },
    }),
    db.class.findMany({
      include: {
        subjects: { include: { subject: { select: { id: true, name: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    db.subject.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  if (!exam) throw new Error("The selected examination could not be found");

  const includedClasses = classes.filter((item) => isIncludedClass(item.name));\n  const classIds = includedClasses.map((item) => item.id);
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
      where: { examId, student: { classId: { in: classIds }, status: "ACTIVE" } },
      select: { studentId: true, subjectId: true, score: true, maxScore: true },
    }),
  ]);

  const studentsByClass = new Map<string, typeof students>();
  for (const student of students) {
    if (!student.classId) continue;
    const rows = studentsByClass.get(student.classId) ?? [];
    rows.push(student);
    studentsByClass.set(student.classId, rows);
  }

  const resultMap: Record<string, { score: number; maxScore: number }> = {};
  for (const result of results) {
    resultMap[`${result.studentId}:${result.subjectId}`] = {
      score: Number(result.score),
      maxScore: Number(result.maxScore),
    };
  }

  const grouped: Record<BroadsheetBand, {
    id: string;
    name: string;
    students: { id: string; name: string; admissionNo: string }[];
    subjects: { id: string; name: string }[];
    scores: Record<string, { score: number; maxScore: number }>;
  }[]> = { SENIOR: [], JUNIOR: [], PRIMARY: [] };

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
        if (result) scores[`${student.id}:${subject.id}`] = result;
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

  for (const band of ["SENIOR", "JUNIOR", "PRIMARY"] as const) {\n    grouped[band].sort((a, b) => classOrder(a.name, band) - classOrder(b.name, band) || a.name.localeCompare(b.name));\n  }\n\n  const union = (rows: typeof grouped.SENIOR) => {
    const map = new Map<string, { id: string; name: string }>();
    for (const klass of rows) for (const subject of klass.subjects) map.set(subject.id, subject);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  };

  return {
    exam: {
      id: exam.id,
      name: exam.name,
      academicYear: exam.academicYear.name,
      term: exam.term?.name ?? null,
    },
    bands: {
      SENIOR: { label: "Senior Secondary", classes: grouped.SENIOR, subjects: union(grouped.SENIOR) },
      JUNIOR: { label: "Junior Secondary", classes: grouped.JUNIOR, subjects: union(grouped.JUNIOR) },
      PRIMARY: { label: "Primary & Early Years", classes: grouped.PRIMARY, subjects: union(grouped.PRIMARY) },
    },
  };
}

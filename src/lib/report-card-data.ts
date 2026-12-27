import { db } from "@/lib/db";
import { getSchoolSettings } from "@/server/actions/settings";
import type { StudentRaw, SubjectInfo } from "@/lib/report-card";

const CLASS_ORDER = ["creche", "kg", "nursery", "primary", "jss", "sss", "ss"];
function classRank(name: string) {
  const n = name.toLowerCase();
  const i = CLASS_ORDER.findIndex((p) => n.startsWith(p));
  return i === -1 ? 99 : i;
}

function lagosToday() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
}

function parseDay(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type ReportCardEditData = {
  overallRemark: string | null;
  formTeacherComment: string | null;
  headTeacherRemark: string | null;
  nextTerm: string | null;
  present: number | null;
  absent: number | null;
  cardOverrides?: Record<string, unknown> | null;
};

export type ReportCardData = {
  cardEdits: Record<string, ReportCardEditData>;
  terms: { id: string; name: string; sessionName: string }[];
  term: { id: string; name: string; sessionName: string } | null;
  classes: { id: string; name: string }[];
  classId: string;
  className: string;
  formTeacher: string;
  exams: { id: string; name: string; type: string }[];
  subjects: SubjectInfo[];
  students: StudentRaw[];
  schoolDays: number;
  publication: { publishedAt: string; weights: Record<string, number>; nextTerm: string } | null;
  from: string;
  to: string;
  school: {
    name: string;
    motto: string;
    address: string;
    phone: string;
    logoUrl: string;
    principal: string;
  };
};

export async function loadReportCardData(opts: {
  termId?: string;
  classId?: string;
  from?: string;
  to?: string;
}): Promise<ReportCardData> {
  // No sign-in check here on purpose: callers (admin action, parent portal) check access themselves.
  const [terms, classesRaw, school, markedTerm] = await Promise.all([
    db.term.findMany({
      include: { academicYear: { select: { name: true, startDate: true } } },
      orderBy: [{ academicYear: { startDate: "desc" } }, { startDate: "asc" }],
    }),
    db.class.findMany({
      select: { id: true, name: true },
    }),
    getSchoolSettings(),
    // The newest term that actually has marks, so a new empty term is not opened first.
    db.term.findFirst({
      where: { exams: { some: { results: { some: {} } } } },
      orderBy: { startDate: "desc" },
      select: { id: true },
    }),
  ]);

  const classes = (classesRaw as Array<{ id: string; name: string }>).sort(
    (a: { id: string; name: string }, b: { id: string; name: string }) =>
      classRank(a.name) - classRank(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  type TermSummary = { id: string; name: string; isActive: boolean; academicYear: { name: string } };
  const termRows = terms as TermSummary[];
  const termRow = termRows.find((t: TermSummary) => t.id === opts.termId) ?? termRows.find((t: TermSummary) => t.id === markedTerm?.id) ?? termRows.find((t: TermSummary) => t.isActive) ?? termRows[0] ?? null;
  const termList = termRows.map((t: TermSummary) => ({ id: t.id, name: t.name, sessionName: t.academicYear.name }));
  const term = termRow
    ? { id: termRow.id, name: termRow.name, sessionName: termRow.academicYear.name }
    : null;

  const cls = classes.find((c: { id: string; name: string }) => c.id === opts.classId) ?? classes[0] ?? null;

  // Attendance period. The term dates in the system can be out of date, so the
  // admin can set the period; by default it runs from the first recorded
  // attendance day to today.
  const toDay = parseDay(opts.to) ?? parseDay(lagosToday()) ?? new Date();
  const fromGiven = parseDay(opts.from);
  const firstAttendance = fromGiven
    ? null
    : await db.studentAttendance.findFirst({
        orderBy: { date: "asc" },
        select: { date: true },
      });
  const fromDay: Date = fromGiven ?? firstAttendance?.date ?? toDay;

  const empty = {
    exams: [] as { id: string; name: string; type: string }[],
    subjects: [] as SubjectInfo[],
    students: [] as StudentRaw[],
    schoolDays: 0,
    formTeacher: "",
    publication: null as ReportCardData["publication"],
    cardEdits: {} as Record<string, ReportCardEditData>,
  };

  const schoolInfo = {
    name: school.name,
    motto: school.motto ?? "",
    address: school.address ?? "",
    phone: school.phone ?? "",
    logoUrl: school.logoUrl ?? "",
    principal: school.principal ?? "",
  };

  const base = {
    terms: termList,
    term,
    classes,
    classId: cls?.id ?? "",
    className: cls?.name ?? "",
    from: fromDay.toISOString().slice(0, 10),
    to: toDay.toISOString().slice(0, 10),
    school: schoolInfo,
  };

  if (!term || !cls) return { ...base, ...empty };

  const exams = await db.exam.findMany({
    where: { termId: term.id },
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, type: true },
  });

  const [students, results, attendance, klass, pub, cardEdits] = await Promise.all([
    db.student.findMany({
      where: { classId: cls.id, status: "ACTIVE" },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: {
        id: true,
        admissionNo: true,
        firstName: true,
        lastName: true,
        otherName: true,
        photoUrl: true,
      },
    }),
    db.examResult.findMany({
      where: {
        examId: { in: exams.map((e) => e.id) },
        student: { classId: cls.id, status: "ACTIVE" },
      },
      select: {
        examId: true,
        studentId: true,
        subjectId: true,
        score: true,
        maxScore: true,
        subject: { select: { name: true } },
      },
    }),
    db.studentAttendance.findMany({
      where: {
        student: { classId: cls.id, status: "ACTIVE" },
        date: { gte: fromDay, lte: toDay },
      },
      select: { studentId: true, date: true, status: true },
    }),
    db.class.findUnique({
      where: { id: cls.id },
      select: {
        formTeacher: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    }),
    db.reportCardPublication.findUnique({
      where: { termId_classId: { termId: term.id, classId: cls.id } },
    }),
    db.reportCardEdit.findMany({
      where: { termId: term.id, student: { classId: cls.id } },
      select: {
        studentId: true,
        overallRemark: true,
        formTeacherComment: true,
        headTeacherRemark: true,
        nextTerm: true,
        present: true,
        absent: true,
        cardOverrides: true,
      },
    }),
  ]);

  const subjectMap = new Map<string, string>();
  const byStudent = new Map<string, StudentRaw["scores"]>();
  for (const r of results) {
    subjectMap.set(r.subjectId, r.subject.name);
    const perSubject = byStudent.get(r.studentId) ?? {};
    (perSubject[r.subjectId] ||= {})[r.examId] = {
      score: Number(r.score),
      max: Number(r.maxScore),
    };
    byStudent.set(r.studentId, perSubject);
  }

  const days = new Set<string>();
  const presentBy = new Map<string, number>();
  const absentBy = new Map<string, number>();
  for (const a of attendance) {
    days.add(a.date.toISOString().slice(0, 10));
    if (a.status === "PRESENT" || a.status === "LATE") {
      presentBy.set(a.studentId, (presentBy.get(a.studentId) ?? 0) + 1);
    } else if (a.status === "ABSENT" || a.status === "EXCUSED") {
      absentBy.set(a.studentId, (absentBy.get(a.studentId) ?? 0) + 1);
    }
  }

  const subjects = [...subjectMap.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const ft = klass?.formTeacher?.user;
  return {
    ...base,
    exams: exams.map((e) => ({ id: e.id, name: e.name, type: e.type })),
    subjects,
    students: students.map((s) => ({
      id: s.id,
      admissionNo: s.admissionNo,
      name: `${s.lastName.trim().toUpperCase()} ${s.firstName.trim()}${s.otherName ? " " + s.otherName.trim() : ""}`,
      photoUrl: s.photoUrl,
      scores: byStudent.get(s.id) ?? {},
      present: presentBy.get(s.id) ?? 0,
      absent: absentBy.get(s.id) ?? 0,
    })),
    schoolDays: days.size,
    formTeacher: ft ? `${ft.firstName} ${ft.lastName}`.trim() : "",
    publication: pub
      ? {
          publishedAt: pub.publishedAt.toISOString(),
          // The current publication schema stores release state only, not per-exam weights.
          weights: Object.fromEntries(exams.map((exam) => [exam.id, 100])),
          nextTerm: "",
        }
      : null,
    cardEdits: Object.fromEntries(cardEdits.map(({ studentId, ...edit }) => [studentId, { ...edit, cardOverrides: (edit.cardOverrides as Record<string, unknown> | null) ?? null }])),
  };
}

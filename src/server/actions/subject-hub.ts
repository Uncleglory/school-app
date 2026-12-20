"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { MaterialType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getTeacherAssignments, teacherHasSubjectAssignment } from "@/server/teacher-access";
import { canManageExamQuestions } from "@/lib/exam-permissions";
import type { SubjectHubData } from "@/lib/subject-hub-types";

const STAFF_ROLES = ["ADMIN", "MANAGER", "TEACHER"];
const MATERIAL_TYPES: MaterialType[] = ["NOTE", "SLIDE", "VIDEO", "ASSIGNMENT", "OTHER"];

async function requireManager(message: string) {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error(message);
  }
  return session;
}

function refresh(subjectId: string) {
  revalidatePath(`/dashboard/subjects/${subjectId}`);
  revalidatePath("/dashboard/subjects");
  revalidatePath("/dashboard/my-subjects");
  revalidatePath("/dashboard/materials");
  revalidatePath("/dashboard/exams/questions");
}

/**
 * Everything one subject needs on a single page: its classes and teachers, the e-notes and other
 * materials, and the exam papers with their publish status.
 * Teachers only get the classes they teach, and only papers the administrator has published.
 */
export async function getSubjectHub(subjectId: string): Promise<SubjectHubData | null> {
  const session = await auth();
  if (!session?.user || !STAFF_ROLES.includes(session.user.role)) throw new Error("Unauthorized");
  const canManage = ["ADMIN", "MANAGER"].includes(session.user.role);

  const subject = await db.subject.findUnique({
    where: { id: subjectId },
    select: {
      id: true,
      name: true,
      code: true,
      classes: {
        select: {
          classId: true,
          teacherId: true,
          class: { select: { id: true, name: true } },
          teacher: { select: { user: { select: { firstName: true, lastName: true } } } },
        },
      },
    },
  });
  if (!subject) return null;

  let assignments = subject.classes;
  if (!canManage) {
    const mine = await getTeacherAssignments(session.user.id);
    assignments = assignments.filter((a) => teacherHasSubjectAssignment(mine, a.classId, subjectId));
    if (assignments.length === 0) throw new Error("This subject is not assigned to you.");
  }
  assignments = [...assignments].sort((a, b) =>
    a.class.name.localeCompare(b.class.name, undefined, { numeric: true })
  );
  const classIds = assignments.map((a) => a.classId);

  const [materials, grouped, releases] = await Promise.all([
    db.teachingMaterial.findMany({
      where: { subjectId, OR: [{ classId: { in: classIds } }, { classId: null }] },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        description: true,
        type: true,
        fileUrl: true,
        classId: true,
        visibleToStudents: true,
        createdAt: true,
        uploadedBy: { select: { firstName: true, lastName: true } },
      },
    }),
    classIds.length
      ? db.examQuestion.groupBy({
          by: ["examId", "classId", "section"],
          where: { subjectId, classId: { in: classIds } },
          _count: { _all: true },
          _sum: { marks: true },
        })
      : Promise.resolve([]),
    db.examPaperRelease.findMany({
      where: { subjectId, classId: { in: classIds } },
      select: { examId: true, classId: true, publishedAt: true },
    }),
  ]);

  const examIds = Array.from(new Set(grouped.map((g) => g.examId)));
  const exams = examIds.length
    ? await db.exam.findMany({
        where: { id: { in: examIds } },
        select: {
          id: true,
          name: true,
          startDate: true,
          term: { select: { name: true } },
          academicYear: { select: { name: true } },
        },
      })
    : [];
  const examById = new Map(exams.map((e) => [e.id, e]));
  const releaseByKey = new Map(releases.map((r) => [`${r.examId}::${r.classId}`, r.publishedAt]));

  const paperMap = new Map<string, SubjectHubData["papers"][number]>();
  for (const g of grouped) {
    const exam = examById.get(g.examId);
    if (!exam) continue;
    const key = `${g.examId}::${g.classId}`;
    let paper = paperMap.get(key);
    if (!paper) {
      const releasedAt = releaseByKey.get(key) ?? null;
      paper = {
        examId: g.examId,
        examName: exam.name,
        termName: exam.term?.name ?? null,
        yearName: exam.academicYear?.name ?? null,
        classId: g.classId,
        objective: 0,
        theory: 0,
        totalMarks: 0,
        released: releasedAt !== null,
        releasedAt: releasedAt ? releasedAt.toISOString() : null,
      };
      paperMap.set(key, paper);
    }
    if (g.section === "OBJECTIVE") paper.objective += g._count._all;
    else paper.theory += g._count._all;
    paper.totalMarks += g._sum.marks ?? 0;
  }

  let papers = Array.from(paperMap.values());
  // A teacher never receives an unpublished paper, not even its title.
  if (!canManage) papers = papers.filter((p) => p.released);
  papers.sort((a, b) => {
    const da = examById.get(a.examId)?.startDate.getTime() ?? 0;
    const db2 = examById.get(b.examId)?.startDate.getTime() ?? 0;
    return db2 - da || a.examName.localeCompare(b.examName);
  });

  return {
    canManage,
    subject: { id: subject.id, name: subject.name, code: subject.code },
    classes: assignments.map((a) => ({
      classId: a.classId,
      className: a.class.name,
      teacherId: a.teacherId,
      teacherName: a.teacher ? `${a.teacher.user.firstName} ${a.teacher.user.lastName}` : null,
    })),
    materials: materials.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      type: m.type,
      fileUrl: m.fileUrl,
      classId: m.classId,
      visibleToStudents: m.visibleToStudents,
      createdAt: m.createdAt.toISOString(),
      uploadedBy: `${m.uploadedBy.firstName} ${m.uploadedBy.lastName}`,
    })),
    papers,
  };
}

/** Add an e-note (or other material) to a subject. Teachers assigned to that class and subject see it straight away. */
export async function addSubjectMaterial(data: {
  subjectId: string;
  classId: string | null;
  title: string;
  description?: string;
  type: MaterialType;
  fileUrl: string;
  visibleToStudents: boolean;
}) {
  const session = await requireManager("Only the administrator or manager can add materials here.");

  const title = data.title.trim();
  const fileUrl = data.fileUrl.trim();
  if (!title) throw new Error("Give this material a title.");
  if (!fileUrl) throw new Error("Upload a file or paste a link first.");
  if (!/^https?:\/\//i.test(fileUrl)) throw new Error("The link must start with http:// or https://");
  if (!MATERIAL_TYPES.includes(data.type)) throw new Error("Choose a valid material type.");

  const subject = await db.subject.findUnique({ where: { id: data.subjectId }, select: { id: true } });
  if (!subject) throw new Error("Subject not found.");

  if (data.classId) {
    const assignment = await db.classSubject.findUnique({
      where: { classId_subjectId: { classId: data.classId, subjectId: data.subjectId } },
      select: { id: true },
    });
    if (!assignment) throw new Error("This subject is not assigned to that class.");
  }

  await db.teachingMaterial.create({
    data: {
      title,
      description: data.description?.trim() || null,
      type: data.type,
      fileUrl,
      classId: data.classId || null,
      subjectId: data.subjectId,
      uploadedById: session.user.id,
      visibleToStudents: data.visibleToStudents,
    },
  });

  refresh(data.subjectId);
  return { success: true };
}

export async function removeSubjectMaterial(id: string) {
  await requireManager("Only the administrator or manager can remove materials here.");
  const material = await db.teachingMaterial.findUnique({ where: { id }, select: { id: true, subjectId: true } });
  if (!material) throw new Error("Material not found.");
  await db.teachingMaterial.delete({ where: { id } });
  refresh(material.subjectId ?? "");
  return { success: true };
}

/**
 * Publish or withdraw exam questions for teachers (prevents leakage).
 * Give classId + examId for one paper, only classId for every paper of that class, or neither for all of the subject.
 */
export async function setPapersRelease(data: {
  subjectId: string;
  classId?: string;
  examId?: string;
  released: boolean;
}) {
  const session = await auth();
  if (!session?.user || !canManageExamQuestions(session.user.role)) {
    throw new Error("Only the administrator can publish exam questions.");
  }

  const papers = await db.examQuestion.groupBy({
    by: ["examId", "classId"],
    where: {
      subjectId: data.subjectId,
      ...(data.classId ? { classId: data.classId } : {}),
      ...(data.examId ? { examId: data.examId } : {}),
    },
  });
  if (papers.length === 0) throw new Error("There are no exam questions to publish yet.");

  if (data.released) {
    await db.examPaperRelease.createMany({
      data: papers.map((p) => ({
        examId: p.examId,
        classId: p.classId,
        subjectId: data.subjectId,
        publishedById: session.user.id,
      })),
      skipDuplicates: true,
    });
  } else {
    await db.examPaperRelease.deleteMany({
      where: {
        subjectId: data.subjectId,
        OR: papers.map((p) => ({ examId: p.examId, classId: p.classId })),
      },
    });
  }

  refresh(data.subjectId);
  return { success: true, count: papers.length };
}


// Lets a teacher read an assigned note inside the app instead of leaving it.
export async function getSubjectMaterialView(id: string) {
  const session = await auth();
  if (!session?.user || !STAFF_ROLES.includes(session.user.role)) throw new Error("Unauthorized");

  const material = await db.teachingMaterial.findUnique({
    where: { id },
    select: { id: true, title: true, type: true, fileUrl: true, content: true, classId: true, subjectId: true },
  });
  if (!material || !material.subjectId) throw new Error("Material not found.");
  const subjectId = material.subjectId;

  if (!["ADMIN", "MANAGER"].includes(session.user.role)) {
    const mine = await getTeacherAssignments(session.user.id);
    const allowed = material.classId
      ? teacherHasSubjectAssignment(mine, material.classId, subjectId)
      : mine.teaching.some((t) => t.subjectId === subjectId);
    if (!allowed) throw new Error("This note is not assigned to you.");
  }

  return {
    id: material.id,
    title: material.title,
    type: material.type as string,
    fileUrl: material.fileUrl,
    content: material.content ?? null,
  };
}

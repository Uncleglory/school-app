"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { loadReportCardData } from "@/lib/report-card-data";
import type { ReportCardData } from "@/lib/report-card-data";

export type { ReportCardData };

async function requireStaff() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return session;
}

export async function getReportCardData(opts: {
  termId?: string;
  classId?: string;
  from?: string;
  to?: string;
}): Promise<ReportCardData> {
  await requireStaff();
  return loadReportCardData(opts);
}

/** Save editable, student-specific report-card remarks and attendance adjustments. */
export async function saveReportCardEdit(data: {
  termId: string;
  classId: string;
  studentId: string;
  overallRemark: string;
  formTeacherComment: string;
  headTeacherRemark: string;
  nextTerm: string;
  present: number;
  absent: number;
  cardOverrides?: Record<string, unknown>;
}) {
  const session = await requireStaff();
  const student = await db.student.findUnique({
    where: { id: data.studentId },
    select: { id: true, classId: true },
  });
  const term = await db.term.findUnique({ where: { id: data.termId }, select: { id: true } });
  if (!student || student.classId !== data.classId || !term) {
    throw new Error("This student does not belong to the selected class and term.");
  }

  const present = Number(data.present);
  const absent = Number(data.absent);
  if (!Number.isInteger(present) || present < 0 || present > 400 ||
      !Number.isInteger(absent) || absent < 0 || absent > 400) {
    throw new Error("Attendance must be a whole number between 0 and 400.");
  }

  const values = {
    overallRemark: data.overallRemark.trim().slice(0, 500) || null,
    formTeacherComment: data.formTeacherComment.trim().slice(0, 500) || null,
    headTeacherRemark: data.headTeacherRemark.trim().slice(0, 500) || null,
    nextTerm: data.nextTerm.trim().slice(0, 80) || null,
    present,
    absent,
    ...(data.cardOverrides ? { cardOverrides: data.cardOverrides as any } : {}),
  };

  await db.reportCardEdit.upsert({
    where: { termId_studentId: { termId: data.termId, studentId: data.studentId } },
    create: { termId: data.termId, studentId: data.studentId, ...values },
    update: values,
  });
  await db.auditLog.create({
    data: {
      actorId: session.user.id,
      action: "UPDATE_REPORT_CARD",
      entity: "ReportCardEdit",
      entityId: data.studentId,
      meta: { termId: data.termId, classId: data.classId, editedCardOverrides: Boolean(data.cardOverrides) },
    },
  });
  revalidatePath("/dashboard/report-cards");
  revalidatePath("/dashboard/my-children");
  return { ok: true, edit: values };
}

/** Release this class's report cards for the term to their parents (or update what was released). */
export async function publishReportCards(data: {
  termId: string;
  classId: string;
  weights: Record<string, number>;
  nextTerm?: string;
  from: string;
  to: string;
}) {
  const session = await requireStaff();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.from) || !/^\d{4}-\d{2}-\d{2}$/.test(data.to)) {
    throw new Error("Please set the attendance dates first");
  }
  const exams = await db.exam.findMany({ where: { termId: data.termId }, select: { id: true } });
  const clean: Record<string, number> = {};
  for (const e of exams) {
    const w = Number(data.weights?.[e.id]);
    clean[e.id] = Number.isFinite(w) && w > 0 ? Math.min(100, w) : 0;
  }
  const total = Object.values(clean).reduce((a, b) => a + b, 0);
  if (total <= 0) throw new Error("Set what each exam counts for before publishing");

  const values = {
    weights: clean,
    nextTerm: data.nextTerm?.trim().slice(0, 80) || null,
    fromDay: data.from,
    toDay: data.to,
    publishedAt: new Date(),
    publishedById: session.user.id,
  };
  await db.reportCardPublication.upsert({
    where: { termId_classId: { termId: data.termId, classId: data.classId } },
    create: { termId: data.termId, classId: data.classId, ...values },
    update: values,
  });
  revalidatePath("/dashboard/report-cards");
  revalidatePath("/dashboard/my-children");
  return { ok: true };
}

/** Take the class's report cards for the term off the parents' view. */
export async function unpublishReportCards(data: { termId: string; classId: string }) {
  await requireStaff();
  await db.reportCardPublication.deleteMany({ where: { termId: data.termId, classId: data.classId } });
  revalidatePath("/dashboard/report-cards");
  revalidatePath("/dashboard/my-children");
  return { ok: true };
}

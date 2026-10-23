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

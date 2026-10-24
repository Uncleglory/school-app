"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getPublishedCardsFor } from "@/lib/published-cards";

/** A signed-in student's own released report cards. Nothing about other students is returned. */
export async function getMyReportCards() {
  const session = await auth();
  if (!session?.user || session.user.role !== "STUDENT") throw new Error("This page is for students");

  const student = await db.student.findUnique({
    where: { userId: session.user.id },
    select: { id: true, firstName: true, lastName: true, admissionNo: true, classId: true, status: true, class: { select: { name: true } } },
  });
  if (!student || student.status !== "ACTIVE") return { student: null, cards: [] };

  const cards = await getPublishedCardsFor(student.id, student.classId);
  return {
    student: {
      name: `${student.lastName.toUpperCase()} ${student.firstName}`,
      admissionNo: student.admissionNo,
      className: student.class?.name ?? "",
    },
    cards,
  };
}

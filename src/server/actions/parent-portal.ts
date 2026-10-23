"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { loadReportCardData } from "@/lib/report-card-data";
import type { ReportCardData } from "@/lib/report-card-data";
import { buildCards, type CardData, type ExamCol } from "@/lib/report-card";

export type PublishedCard = {
  title: string;
  card: CardData;
  exams: ExamCol[];
  data: ReportCardData; // no other student's information: students is always empty
  nextTerm: string;
};

export type ChildView = {
  id: string;
  name: string;
  admissionNo: string;
  className: string;
  photoUrl: string | null;
  reportCards: PublishedCard[];
  fees: {
    totalBilled: number;
    totalPaid: number;
    balance: number;
    invoices: { number: string; description: string; term: string; amount: number; paid: number; status: string; dueDate: string }[];
    payments: { receiptNo: string; amount: number; paidAt: string; method: string }[];
  };
  attendance: {
    from: string;
    to: string;
    present: number;
    absent: number;
    late: number;
    recentAbsences: string[];
  };
};

/** Everything a signed-in parent may see: only the children linked to their own account. */
export async function getMyChildren() {
  const session = await auth();
  if (!session?.user || session.user.role !== "PARENT") throw new Error("This page is for parents");

  const parent = await db.parent.findUnique({
    where: { userId: session.user.id },
    select: {
      children: {
        where: { student: { status: "ACTIVE" } },
        select: {
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              admissionNo: true,
              photoUrl: true,
              classId: true,
              class: { select: { name: true } },
              invoices: {
                where: { status: { not: "WAIVED" } },
                orderBy: { issuedAt: "desc" },
                select: {
                  number: true,
                  description: true,
                  amount: true,
                  amountPaid: true,
                  status: true,
                  dueDate: true,
                  term: { select: { name: true, academicYear: { select: { name: true } } } },
                  payments: {
                    orderBy: { paidAt: "desc" },
                    select: { receiptNo: true, amount: true, paidAt: true, method: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!parent) return { children: [] as ChildView[], school: null };

  const [term, school] = await Promise.all([
    db.term.findFirst({ where: { isActive: true }, select: { startDate: true, endDate: true } }),
    db.schoolSettings.findFirst({ select: { name: true, phone: true } }),
  ]);
  const to = new Date();
  const from = term?.startDate ?? new Date(Date.now() - 60 * 24 * 3600 * 1000);

  const children: ChildView[] = [];
  for (const link of parent.children) {
    const s = link.student;
    const records = await db.studentAttendance.findMany({
      where: { studentId: s.id, date: { gte: from, lte: to } },
      orderBy: { date: "desc" },
      select: { date: true, status: true },
    });
    // Report cards the school has released for this child's class. Cards are worked out from the whole
    // class (for positions), but only this child's own card is passed on.
    const reportCards: PublishedCard[] = [];
    if (s.classId) {
      const pubs = await db.reportCardPublication.findMany({
        where: { classId: s.classId },
        orderBy: { publishedAt: "desc" },
        select: { termId: true, classId: true, weights: true, nextTerm: true, fromDay: true, toDay: true },
      });
      for (const pub of pubs) {
        const full = await loadReportCardData({ termId: pub.termId, classId: pub.classId, from: pub.fromDay, to: pub.toDay });
        const w = (pub.weights ?? {}) as Record<string, number>;
        const exams: ExamCol[] = full.exams.map((e) => ({ id: e.id, name: e.name, weight: Number(w[e.id]) || 0 }));
        const mine = buildCards(full.students, full.subjects, exams).find((c) => c.student.id === s.id);
        if (!mine) continue;
        reportCards.push({
          title: full.term ? `${full.term.name} · ${full.term.sessionName} session` : "Report card",
          card: mine,
          exams,
          data: { ...full, students: [], terms: [], classes: [], publication: null },
          nextTerm: pub.nextTerm ?? "",
        });
      }
    }
    const totalBilled = s.invoices.reduce((a, i) => a + Number(i.amount), 0);
    const totalPaid = s.invoices.reduce((a, i) => a + Number(i.amountPaid), 0);
    children.push({
      id: s.id,
      name: `${s.lastName.toUpperCase()} ${s.firstName}`,
      admissionNo: s.admissionNo,
      className: s.class?.name ?? "",
      photoUrl: s.photoUrl ?? null,
      reportCards,
      fees: {
        totalBilled,
        totalPaid,
        balance: Math.max(0, totalBilled - totalPaid),
        invoices: s.invoices.map((i) => ({
          number: i.number,
          description: i.description ?? "School fees",
          term: i.term ? `${i.term.academicYear.name} ${i.term.name}` : "",
          amount: Number(i.amount),
          paid: Number(i.amountPaid),
          status: i.status,
          dueDate: i.dueDate.toISOString().slice(0, 10),
        })),
        payments: s.invoices
          .flatMap((i) => i.payments)
          .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
          .slice(0, 8)
          .map((p) => ({ receiptNo: p.receiptNo, amount: Number(p.amount), paidAt: p.paidAt.toISOString().slice(0, 10), method: String(p.method) })),
      },
      attendance: {
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        present: records.filter((r) => r.status === "PRESENT" || r.status === "HALF_DAY").length,
        absent: records.filter((r) => r.status === "ABSENT").length,
        late: records.filter((r) => r.status === "LATE").length,
        recentAbsences: records.filter((r) => r.status === "ABSENT").slice(0, 6).map((r) => r.date.toISOString().slice(0, 10)),
      },
    });
  }
  return { children, school };
}

import { auth } from "@/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { getExamRegistrations } from "@/server/actions/exam-payments";
import { EXAM_GROUPS, type ExamGroup } from "@/lib/exam-payments";
import { ExamPaymentsClient } from "@/components/exam-payments/exam-payments-client";

export default async function ExamGroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ group: string }>;
  searchParams: Promise<{ exam?: string; year?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const { group } = await params;
  const sp = await searchParams;
  if (!(group in EXAM_GROUPS)) notFound();
  const grp = EXAM_GROUPS[group as ExamGroup];
  const exam = grp.exams.find((e) => e.key === sp.exam)?.key ?? grp.exams[0].key;
  const thisYear = new Date().getFullYear();
  const year = /^\d{4}$/.test(sp.year ?? "") ? (sp.year as string) : String(thisYear + 1);

  const [rows, students, classes] = await Promise.all([
    getExamRegistrations(exam, year),
    db.student.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        otherName: true,
        admissionNo: true,
        class: { select: { name: true } },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    db.class.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const years = [thisYear, thisYear + 1, thisYear + 2].map(String);
  const href = (e: string, y: string) => `/dashboard/exam-payments/${group}?exam=${e}&year=${y}`;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/dashboard/exam-payments" className="text-sm text-muted-foreground">
          ← Exam Payments
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{grp.title} payments</h1>
        <p className="text-muted-foreground">{grp.full}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {grp.exams.length > 1 &&
          grp.exams.map((e) => (
            <Link
              key={e.key}
              href={href(e.key, year)}
              className={`inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium ${
                e.key === exam ? "bg-primary text-primary-foreground" : ""
              }`}
            >
              {e.label}
            </Link>
          ))}
        <div className="ml-auto flex gap-1">
          {years.map((y) => (
            <Link
              key={y}
              href={href(exam, y)}
              className={`inline-flex h-10 items-center rounded-md border px-3 text-sm ${
                y === year ? "bg-primary text-primary-foreground" : ""
              }`}
            >
              {y}
            </Link>
          ))}
        </div>
      </div>

      <ExamPaymentsClient
        key={`${exam}-${year}`}
        exam={exam}
        examLabel={grp.exams.find((e) => e.key === exam)!.label}
        year={year}
        rows={rows}
        students={students.map((s) => ({
          id: s.id,
          name: [s.lastName, s.firstName, s.otherName].filter(Boolean).join(" ").toUpperCase(),
          admissionNo: s.admissionNo,
          className: s.class?.name ?? "",
        }))}
        classes={classes}
      />
    </div>
  );
}

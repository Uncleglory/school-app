import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { getTeacherAssignments } from "@/server/teacher-access";
import { BookOpen, FileText, GraduationCap, Unlock } from "lucide-react";

export default async function MySubjectsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard/subjects");
  if (session.user.role !== "TEACHER") redirect("/dashboard");

  const mine = await getTeacherAssignments(session.user.id);
  const subjectIds = Array.from(new Set(mine.teaching.map((t) => t.subjectId)));

  const [classes, subjects, notes, releases] = await Promise.all([
    db.class.findMany({ where: { id: { in: mine.classIds } }, select: { id: true, name: true } }),
    db.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true, code: true } }),
    db.teachingMaterial.findMany({
      where: { subjectId: { in: subjectIds } },
      select: { classId: true, subjectId: true },
    }),
    db.examPaperRelease.groupBy({
      by: ["classId", "subjectId"],
      where: { subjectId: { in: subjectIds } },
      _count: { _all: true },
    }),
  ]);

  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const sortedClasses = [...classes].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const noteCount = (classId: string, subjectId: string) =>
    notes.filter((n) => n.subjectId === subjectId && (n.classId === classId || n.classId === null)).length;
  const paperCount = (classId: string, subjectId: string) =>
    releases.find((r) => r.classId === classId && r.subjectId === subjectId)?._count._all ?? 0;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-gold/25 bg-gradient-to-br from-[#101d3b] via-[#172b52] to-[#263b65] p-6 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border-[28px] border-white/5" />
        <div className="relative flex items-center gap-4">
          <div className="rounded-2xl border border-gold/40 bg-white/10 p-3.5 text-gold"><GraduationCap className="h-8 w-8" /></div>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">Glory Schools</p>
            <h1 className="font-display text-3xl font-bold tracking-tight">My subjects</h1>
            <p className="mt-1 text-sm text-white/70">Open a subject to read its e-notes and the exam papers the administrator has published to you.</p>
          </div>
        </div>
      </section>

      {sortedClasses.length === 0 && (
        <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">No class or subject has been assigned to you yet.</p>
      )}

      {sortedClasses.map((klass) => {
        const rows = mine.teaching
          .filter((t) => t.classId === klass.id)
          .map((t) => subjectById.get(t.subjectId))
          .filter((s): s is NonNullable<typeof s> => Boolean(s))
          .sort((a, b) => a.name.localeCompare(b.name));
        if (rows.length === 0) return null;
        return (
          <section key={klass.id} className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><GraduationCap className="h-5 w-5 text-[#172b52]" />{klass.name}<span className="text-xs font-medium text-slate-400">{rows.length} subject{rows.length === 1 ? "" : "s"}</span></h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((s) => (
                <Link key={s.id} href={`/dashboard/subjects/${s.id}?class=${klass.id}`} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-gold/60 hover:shadow-md">
                  <div className="flex items-center gap-3 border-b bg-gradient-to-r from-slate-50 to-white p-4">
                    <span className="rounded-xl bg-indigo-100 p-2.5 text-indigo-800"><BookOpen className="h-5 w-5" /></span>
                    <div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{s.name}</p><p className="text-[11px] font-semibold tracking-wide text-slate-500">{s.code}</p></div>
                    <span className="ml-auto text-lg text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-gold">→</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-3 text-xs font-semibold">
                    <span className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-2 text-emerald-800"><FileText className="h-3.5 w-3.5" />{noteCount(klass.id, s.id)} e-note{noteCount(klass.id, s.id) === 1 ? "" : "s"}</span>
                    <span className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-amber-800"><Unlock className="h-3.5 w-3.5" />{paperCount(klass.id, s.id)} paper{paperCount(klass.id, s.id) === 1 ? "" : "s"} published</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

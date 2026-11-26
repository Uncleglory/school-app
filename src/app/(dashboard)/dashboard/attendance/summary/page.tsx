import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import {
  ArrowLeft, ChevronLeft, ChevronRight, Users, UserCheck, UserX,
  ClipboardList, CalendarDays, GraduationCap, BriefcaseBusiness,
  CheckCircle2, AlertCircle, Sparkles, Phone, BarChart3
} from "lucide-react";

export const dynamic = "force-dynamic";

type ListKind = "absent" | "present" | "late" | "unmarked";

interface PageProps {
  searchParams: Promise<{ date?: string; classId?: string; list?: string }>;
}

const CLASS_ORDER = ["creche", "kg", "nursery", "primary", "jss", "sss", "ss"];

function classRank(name: string) {
  const n = name.toLowerCase();
  const i = CLASS_ORDER.findIndex((p) => n.startsWith(p));
  return i === -1 ? 99 : i;
}

function todayInLagos() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
}

function isValidDateString(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function shiftDay(date: string, by: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().split("T")[0];
}

function niceDate(date: string) {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-NG", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

export default async function AttendanceSummaryPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const role = session.user.role;
  if (!["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(role)) redirect("/dashboard");

  const params = await searchParams;
  const date = isValidDateString(params.date) ? params.date : todayInLagos();
  const classFilter = params.classId || "";
  const list = (["absent", "present", "late", "unmarked"] as const).includes(params.list as ListKind)
    ? (params.list as ListKind) : "absent";
  const dayDate = new Date(date);

  let teacherStaffId: string | null = null;
  if (role === "TEACHER") {
    const staff = await db.staff.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });
    teacherStaffId = staff?.id ?? "none";
  }

  const [classes, records] = await Promise.all([
    db.class.findMany({
      where: teacherStaffId ? { formTeacherId: teacherStaffId } : undefined,
      include: {
        formTeacher: { include: { user: { select: { firstName: true, lastName: true } } } },
        students: {
          where: { status: "ACTIVE" },
          select: {
            id: true, firstName: true, lastName: true, otherName: true,
            admissionNo: true, parentPhone: true,
          },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        },
      },
    }),
    db.studentAttendance.findMany({
      where: { date: dayDate, student: { status: "ACTIVE" } },
      select: { studentId: true, status: true, note: true },
    }),
  ]);

  const showStaff = role === "ADMIN" || role === "MANAGER" || role === "REGISTRAR";
  const [staffList, staffRecords] = showStaff
    ? await Promise.all([
        db.staff.findMany({
          where: { user: { isActive: true } },
          select: {
            id: true, position: true,
            user: { select: { firstName: true, lastName: true, role: true } },
          },
        }),
        db.staffAttendance.findMany({
          where: { date: dayDate },
          select: { staffId: true, status: true, checkIn: true, note: true },
        }),
      ])
    : [[], []];
  const staffRecById = new Map(staffRecords.map((r) => [r.staffId, r]));
  const roleLabel = (r: string) => r.charAt(0) + r.slice(1).toLowerCase();
  const timeLabel = (d: Date | null) => d
    ? d.toLocaleTimeString("en-NG", {
        timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", hour12: true,
      })
    : "";

  const lagosHour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos", hour: "2-digit", hourCycle: "h23",
  }).format(new Date()));
  const dayOfWeek = new Date(date + "T00:00:00Z").getUTCDay();
  const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
  const signInClosed = date < todayInLagos() || (date === todayInLagos() && lagosHour >= 15);
  const autoAbsent = signInClosed && isWeekday;

  const staffPeople = staffList.map((s) => {
    const rec = staffRecById.get(s.id);
    const signed = !!rec && ["PRESENT", "LATE", "HALF_DAY"].includes(rec.status);
    const absent = !signed && (rec?.status === "ABSENT" || (!rec && autoAbsent));
    return {
      absent, id: s.id, name: (s.user.firstName + " " + s.user.lastName).trim(),
      role: s.position || roleLabel(String(s.user.role)), signed, late: rec?.status === "LATE",
      status: rec?.status ?? null, time: timeLabel(rec?.checkIn ?? null),
      checkIn: rec?.checkIn ? rec.checkIn.getTime() : 0, note: rec?.note ?? null,
    };
  });
  const staffSigned = staffPeople.filter((s) => s.signed).sort((a, b) => a.checkIn - b.checkIn);
  const staffNotSigned = staffPeople.filter((s) => !s.signed).sort((a, b) => a.name.localeCompare(b.name));
  const staffLate = staffSigned.filter((s) => s.late).length;

  const byStudent = new Map(records.map((r) => [r.studentId, r]));
  classes.sort((a, b) => classRank(a.name) - classRank(b.name) || a.name.localeCompare(b.name));

  type Row = {
    id: string; name: string; tutor: string; enrolled: number;
    present: number; late: number; absent: number; unmarked: number;
  };
  type Person = {
    id: string; name: string; className: string; admissionNo: string;
    parentPhone: string | null; note: string | null; kind: ListKind; excused: boolean;
  };

  const rows: Row[] = [];
  const people: Person[] = [];

  for (const c of classes) {
    const row: Row = {
      id: c.id, name: c.name,
      tutor: c.formTeacher
        ? c.formTeacher.user.firstName + " " + c.formTeacher.user.lastName
        : "No tutor assigned",
      enrolled: c.students.length, present: 0, late: 0, absent: 0, unmarked: 0,
    };
    for (const s of c.students) {
      const rec = byStudent.get(s.id);
      let kind: ListKind;
      if (!rec) kind = "unmarked";
      else if (rec.status === "ABSENT" || rec.status === "EXCUSED") kind = "absent";
      else if (rec.status === "LATE") kind = "late";
      else kind = "present";
      if (kind === "present") row.present++;
      else if (kind === "late") row.late++;
      else if (kind === "absent") row.absent++;
      else row.unmarked++;
      people.push({
        id: s.id,
        name: (s.lastName + " " + s.firstName + (s.otherName ? " " + s.otherName : "")).trim(),
        className: c.name, admissionNo: s.admissionNo, parentPhone: s.parentPhone,
        note: rec?.note ?? null, kind, excused: rec?.status === "EXCUSED",
      });
    }
    rows.push(row);
  }

  const total = rows.reduce((t, r) => ({
    enrolled: t.enrolled + r.enrolled, present: t.present + r.present,
    late: t.late + r.late, absent: t.absent + r.absent, unmarked: t.unmarked + r.unmarked,
  }), { enrolled: 0, present: 0, late: 0, absent: 0, unmarked: 0 });
  const inSchool = total.present + total.late;
  const attendanceRate = total.enrolled ? Math.round((inSchool / total.enrolled) * 100) : 0;
  const selectedClass = classes.find((c) => c.id === classFilter) || null;
  const shown = people.filter((p) => p.kind === list && (!selectedClass || p.className === selectedClass.name));

  const link = (over: { date?: string; classId?: string; list?: ListKind }) => {
    const q = new URLSearchParams();
    q.set("date", over.date ?? date);
    if (over.classId ?? classFilter) q.set("classId", (over.classId ?? classFilter) as string);
    q.set("list", over.list ?? list);
    return "/dashboard/attendance/summary?" + q.toString() + "#list";
  };
  const linkAll = (l: ListKind) => "/dashboard/attendance/summary?" +
    new URLSearchParams({ date, list: l }).toString() + "#list";

  const listTitle: Record<ListKind, string> = {
    absent: "Absent students", present: "Present students",
    late: "Late students", unmarked: "Attendance not marked",
  };

  const Num = ({ n, kind, id, tone }: { n: number; kind: ListKind; id: string; tone: string }) =>
    n === 0 ? <span className="text-slate-300">0</span> : (
      <Link href={link({ classId: id, list: kind })} className={"inline-flex min-w-9 justify-center rounded-lg px-2.5 py-1 font-bold transition hover:scale-105 " + tone}>
        {n}
      </Link>
    );

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative">
          <Link href="/dashboard/attendance" className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-blue-100/80 transition hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to attendance register
          </Link>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" /> GLORY SCHOOLS · SCHOOL-WIDE OVERVIEW
              </div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Attendance summary</h1>
              <p className="mt-2 flex items-center gap-2 text-sm text-blue-100/80">
                <CalendarDays className="h-4 w-4" /> {niceDate(date)}
              </p>
              <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100/70">
                A clear daily picture of learner attendance, class performance, tutor registers and staff sign-in.
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm sm:min-w-44">
              <div className="flex items-center gap-2 text-blue-100/80">
                <BarChart3 className="h-4 w-4" /><span className="text-xs font-semibold uppercase tracking-wider">Attendance rate</span>
              </div>
              <p className="mt-2 text-4xl font-bold tabular-nums">{attendanceRate}<span className="text-xl text-blue-100/70">%</span></p>
              <p className="mt-1 text-xs text-blue-100/70">{inSchool} of {total.enrolled} learners in school</p>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-white p-3 shadow-sm dark:bg-card print:hidden">
        <Link href={"/dashboard/attendance/summary?date=" + shiftDay(date, -1)} className="inline-flex h-10 items-center gap-1 rounded-xl border px-3 text-sm font-medium transition hover:bg-slate-50 dark:hover:bg-slate-800">
          <ChevronLeft className="h-4 w-4" /> Previous day
        </Link>
        <form className="flex items-center gap-2" method="get">
          <input type="date" name="date" defaultValue={date} max={todayInLagos()} className="h-10 rounded-xl border bg-background px-3 text-sm" />
          <button type="submit" className="h-10 rounded-xl bg-blue-950 px-4 text-sm font-semibold text-white transition hover:bg-blue-900">View date</button>
        </form>
        <Link href={"/dashboard/attendance/summary?date=" + shiftDay(date, 1)} className="inline-flex h-10 items-center gap-1 rounded-xl border px-3 text-sm font-medium transition hover:bg-slate-50 dark:hover:bg-slate-800">
          Next day <ChevronRight className="h-4 w-4" />
        </Link>
        {date !== todayInLagos() && <Link href="/dashboard/attendance/summary" className="ml-auto text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">Return to today</Link>}
      </div>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="rounded-2xl border-slate-200 bg-gradient-to-br from-slate-50 to-white shadow-sm dark:from-slate-900/40 dark:to-card">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Enrolled</span><span className="rounded-xl bg-slate-200 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200"><Users className="h-4 w-4" /></span></div>
            <p className="mt-3 text-3xl font-bold tabular-nums">{total.enrolled}</p><p className="mt-1 text-xs text-muted-foreground">Active students</p>
          </CardContent>
        </Card>
        <Link href={linkAll("present")}>
          <Card className="h-full rounded-2xl border-emerald-100 bg-gradient-to-br from-emerald-50 to-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:from-emerald-950/30 dark:to-card">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-emerald-800/70 dark:text-emerald-300">In school</span><span className="rounded-xl bg-emerald-100 p-2 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"><UserCheck className="h-4 w-4" /></span></div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-emerald-800 dark:text-emerald-300">{inSchool}</p><p className="mt-1 text-xs text-muted-foreground">{total.present} present · {total.late} late</p>
            </CardContent>
          </Card>
        </Link>
        <Link href={linkAll("absent")}>
          <Card className="h-full rounded-2xl border-rose-100 bg-gradient-to-br from-rose-50 to-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:from-rose-950/30 dark:to-card">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-rose-800/70 dark:text-rose-300">Absent</span><span className="rounded-xl bg-rose-100 p-2 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300"><UserX className="h-4 w-4" /></span></div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-rose-800 dark:text-rose-300">{total.absent}</p><p className="mt-1 text-xs text-muted-foreground">Tap to view absent list</p>
            </CardContent>
          </Card>
        </Link>
        <Link href={linkAll("unmarked")}>
          <Card className="h-full rounded-2xl border-amber-100 bg-gradient-to-br from-amber-50 to-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:from-amber-950/30 dark:to-card">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-amber-800/70 dark:text-amber-300">Not marked</span><span className="rounded-xl bg-amber-100 p-2 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"><ClipboardList className="h-4 w-4" /></span></div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-amber-800 dark:text-amber-300">{total.unmarked}</p><p className="mt-1 text-xs text-muted-foreground">Awaiting register entry</p>
            </CardContent>
          </Card>
        </Link>
      </section>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="border-b bg-slate-50/80 p-4 dark:bg-slate-900/40 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="text-lg font-bold">Daily attendance distribution</h2><p className="mt-1 text-xs text-muted-foreground">Whole-school attendance status by active enrolment</p></div>
            <GraduationCap className="h-6 w-6 text-blue-800 dark:text-blue-300" />
          </div>
        </div>
        <CardContent className="p-4 sm:p-5">
          <div className="flex h-4 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {total.present > 0 && <div className="bg-emerald-500" style={{ width: (total.present / Math.max(total.enrolled, 1) * 100) + "%" }} />}
            {total.late > 0 && <div className="bg-amber-400" style={{ width: (total.late / Math.max(total.enrolled, 1) * 100) + "%" }} />}
            {total.absent > 0 && <div className="bg-rose-500" style={{ width: (total.absent / Math.max(total.enrolled, 1) * 100) + "%" }} />}
            {total.unmarked > 0 && <div className="bg-slate-300 dark:bg-slate-600" style={{ width: (total.unmarked / Math.max(total.enrolled, 1) * 100) + "%" }} />}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs">
            <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Present <b>{total.present}</b></span>
            <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-amber-400" />Late <b>{total.late}</b></span>
            <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-rose-500" />Absent <b>{total.absent}</b></span>
            <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-slate-300" />Not marked <b>{total.unmarked}</b></span>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="border-b bg-slate-50/80 p-4 dark:bg-slate-900/40 sm:p-5">
          <div className="flex items-center gap-3"><span className="rounded-xl bg-blue-100 p-2 text-blue-800 dark:bg-blue-950 dark:text-blue-200"><GraduationCap className="h-5 w-5" /></span><div><h2 className="text-lg font-bold">Class-by-class performance</h2><p className="text-xs text-muted-foreground">Attendance status and form teacher for every class</p></div></div>
        </div>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900/30">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Class / Form teacher</th>
                  <th className="px-3 py-3 text-center font-semibold">Enrolled</th>
                  <th className="px-3 py-3 text-center font-semibold">Present</th>
                  <th className="px-3 py-3 text-center font-semibold">Late</th>
                  <th className="px-3 py-3 text-center font-semibold">Absent</th>
                  <th className="px-3 py-3 text-center font-semibold">Unmarked</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-900/30">
                    <td className="px-4 py-3"><p className="font-semibold">{r.name}</p><p className="mt-0.5 text-xs text-muted-foreground">{r.tutor}</p></td>
                    <td className="px-3 py-3 text-center font-semibold tabular-nums">{r.enrolled}</td>
                    <td className="px-3 py-3 text-center"><Num n={r.present} kind="present" id={r.id} tone="bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" /></td>
                    <td className="px-3 py-3 text-center"><Num n={r.late} kind="late" id={r.id} tone="bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200" /></td>
                    <td className="px-3 py-3 text-center"><Num n={r.absent} kind="absent" id={r.id} tone="bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200" /></td>
                    <td className="px-3 py-3 text-center"><Num n={r.unmarked} kind="unmarked" id={r.id} tone="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" /></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">No classes to show.</td></tr>}
              </tbody>
              {rows.length > 1 && <tfoot className="border-t-2 bg-slate-50/80 font-bold dark:bg-slate-900/40"><tr><td className="px-4 py-3">Whole-school total</td><td className="px-3 py-3 text-center">{total.enrolled}</td><td className="px-3 py-3 text-center text-emerald-700">{total.present}</td><td className="px-3 py-3 text-center text-amber-700">{total.late}</td><td className="px-3 py-3 text-center text-rose-700">{total.absent}</td><td className="px-3 py-3 text-center">{total.unmarked}</td></tr></tfoot>}
            </table>
          </div>
        </CardContent>
      </Card>

      {showStaff && (
        <Card id="staff" className="overflow-hidden rounded-2xl shadow-sm">
          <div className="border-b bg-slate-50/80 p-4 dark:bg-slate-900/40 sm:p-5">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-amber-100 p-2 text-amber-800 dark:bg-amber-950 dark:text-amber-200"><BriefcaseBusiness className="h-5 w-5" /></span><div><h2 className="text-lg font-bold">Staff attendance & sign-in</h2><p className="text-xs text-muted-foreground">Staff sign-in record for {niceDate(date)}</p></div></div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">Staff who have not signed in by 3:00 PM on a weekday are counted as absent for this summary.</p>
          </div>
          <CardContent className="space-y-5 p-4 sm:p-5">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border bg-slate-50 p-3 text-center dark:bg-slate-900/40"><p className="text-2xl font-bold tabular-nums">{staffPeople.length}</p><p className="text-xs text-muted-foreground">Staff</p></div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3 text-center dark:bg-emerald-950/30"><p className="text-2xl font-bold tabular-nums text-emerald-800 dark:text-emerald-300">{staffSigned.length}</p><p className="text-xs text-muted-foreground">Signed in · {staffLate} late</p></div>
              <div className="rounded-xl border border-rose-100 bg-rose-50/70 p-3 text-center dark:bg-rose-950/30"><p className="text-2xl font-bold tabular-nums text-rose-800 dark:text-rose-300">{staffNotSigned.length}</p><p className="text-xs text-muted-foreground">{autoAbsent ? "Absent" : "Not signed in"}</p></div>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-rose-800 dark:text-rose-300"><UserX className="h-4 w-4" />{autoAbsent ? "Absent / not signed in" : "Awaiting sign-in"} ({staffNotSigned.length})</h3>
                {staffNotSigned.length === 0 ? <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">Everyone has signed in.</p> : (
                  <ul className="divide-y rounded-xl border px-3">
                    {staffNotSigned.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="font-semibold">{s.name}<span className="ml-2 text-xs font-normal text-muted-foreground">{s.role}</span>{s.absent && <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">ABSENT</span>}{s.status === "EXCUSED" && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">EXCUSED</span>}</span>{s.note && <span className="text-xs text-muted-foreground">{s.note}</span>}</li>)}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" />Signed in ({staffSigned.length})</h3>
                {staffSigned.length === 0 ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-muted-foreground dark:bg-slate-900/40">Nobody has signed in yet.</p> : (
                  <ul className="divide-y rounded-xl border px-3">
                    {staffSigned.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="font-semibold">{s.name}<span className="ml-2 text-xs font-normal text-muted-foreground">{s.role}</span>{s.late && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">LATE</span>}</span><span className="text-xs font-medium text-muted-foreground">{s.time}</span></li>)}
                  </ul>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card id="list" className="overflow-hidden rounded-2xl shadow-sm">
        <div className="border-b bg-slate-50/80 p-4 dark:bg-slate-900/40 sm:p-5">
          <div className="flex flex-col gap-3">
            <div><h2 className="text-lg font-bold">{listTitle[list]} <span className="text-blue-800 dark:text-blue-300">({shown.length})</span></h2><p className="mt-1 text-xs text-muted-foreground">{selectedClass ? selectedClass.name : "Whole school"} · {niceDate(date)}</p></div>
            <div className="flex flex-wrap gap-2 print:hidden">
              {(["absent", "present", "late", "unmarked"] as const).map((k) => <Link key={k} href={link({ list: k })} className={"rounded-full border px-3 py-1.5 text-xs font-semibold transition " + (k === list ? "border-blue-950 bg-blue-950 text-white" : "bg-white hover:bg-slate-100 dark:bg-card dark:hover:bg-slate-800")}>{k === "unmarked" ? "Not marked" : k[0].toUpperCase() + k.slice(1)}</Link>)}
              {selectedClass && <Link href={link({ classId: "" })} className="rounded-full border px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">All classes</Link>}
            </div>
          </div>
        </div>
        <CardContent className="p-0">
          {shown.length === 0 ? <div className="px-5 py-12 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" /><p className="mt-2 font-semibold">No students in this list</p><p className="mt-1 text-sm text-muted-foreground">There are no matching records for this selection.</p></div> : (
            <ul className="divide-y">
              {shown.map((p, i) => <li key={p.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex items-start gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-200">{i + 1}</span><div><p className="font-semibold">{p.name}{p.excused && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">EXCUSED</span>}</p><p className="mt-0.5 text-xs text-muted-foreground">{p.className} · {p.admissionNo}{p.note ? " · " + p.note : ""}</p></div></div>
                {p.parentPhone ? <a href={"tel:" + p.parentPhone} className="inline-flex items-center gap-1.5 pl-11 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300 sm:pl-0"><Phone className="h-3.5 w-3.5" />{p.parentPhone}</a> : <span className="pl-11 text-xs text-muted-foreground sm:pl-0">No parent phone saved</span>}
              </li>)}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-sm text-blue-950 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-100">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-blue-700 dark:text-blue-300" />
        <p className="leading-6 text-blue-900/80 dark:text-blue-100/80">Summary figures are calculated from active students and the attendance records saved for the selected date. Excused students are grouped with the absent list, matching the existing reporting rule. Staff auto-absence is applied only after the 3:00 PM sign-in closing time on weekdays.</p>
      </div>
    </div>
  );
}

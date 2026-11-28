import { auth } from "@/auth";
import Link from "next/link";
import { db } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SignInCard } from "@/components/layout/sign-in-card";
import {
  Users,
  GraduationCap,
  CalendarCheck,
  Wallet,
  School,
  Bell,
  ArrowUpRight,
  BookOpen,
  ClipboardList,
  FileText,
  CreditCard,
  CalendarDays,
  Sparkles,
  Activity,
} from "lucide-react";

export default async function DashboardPage() {
  const session = await auth();
  const userId = session?.user?.id;
  const role = session?.user?.role;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const myStaff = userId
    ? await db.staff.findUnique({
        where: { userId },
        include: {
          attendance: { where: { date: today }, take: 1 },
        },
      })
    : null;

  const alreadySigned = myStaff?.attendance[0]?.status === "PRESENT";
  const checkInLabel = myStaff?.attendance[0]?.checkIn
    ? myStaff.attendance[0].checkIn.toLocaleTimeString("en-NG", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const [
    studentCount,
    staffCount,
    classCount,
    activeTerm,
    presentToday,
    pendingInvoices,
    unreadAlerts,
    recentStudents,
    recentStaff,
  ] = await Promise.all([
    db.student.count({ where: { status: "ACTIVE" } }),
    db.staff.count(),
    db.class.count(),
    db.term.findFirst({
      where: { isActive: true, academicYear: { isActive: true } },
      orderBy: { startDate: "desc" },
      include: { academicYear: true },
    }),
    db.studentAttendance.count({
      where: { date: today, status: "PRESENT" },
    }),
    db.invoice.count({
      where: { status: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] } },
    }),
    userId
      ? db.notification.count({ where: { userId, isRead: false } })
      : 0,
    db.student.findMany({
      where: { status: "ACTIVE" },
      orderBy: { admittedAt: "desc" },
      take: 6,
      include: { class: true },
    }),
    db.staff.findMany({
      orderBy: { hireDate: "desc" },
      take: 6,
      include: { user: true },
    }),
  ]);

  const allStats = [
    {
      title: "Students",
      value: studentCount,
      note: studentCount === 0 ? "None yet — add students" : "Active students",
      href: "/dashboard/students",
      icon: GraduationCap,
      tone: "from-blue-500/15 to-cyan-500/5 text-blue-700 dark:text-blue-300",
      roles: ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"],
    },
    {
      title: "Staff",
      value: staffCount,
      note: staffCount === 0 ? "None yet — add staff" : "Teachers and staff",
      href: "/dashboard/staff",
      icon: Users,
      tone: "from-emerald-500/15 to-teal-500/5 text-emerald-700 dark:text-emerald-300",
      roles: ["ADMIN", "MANAGER"],
    },
    {
      title: "Classes",
      value: classCount,
      note: classCount === 0 ? "Add Creche → SSS 3" : "Active class groups",
      href: "/dashboard/classes",
      icon: School,
      tone: "from-violet-500/15 to-fuchsia-500/5 text-violet-700 dark:text-violet-300",
      roles: ["ADMIN", "MANAGER", "REGISTRAR"],
    },
    {
      title: "Present today",
      value: presentToday,
      note: presentToday === 0 ? "No attendance marked today" : "Students marked present",
      href: "/dashboard/attendance/summary",
      icon: CalendarCheck,
      tone: "from-amber-500/15 to-yellow-500/5 text-amber-700 dark:text-amber-300",
      roles: ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER", "PARENT"],
    },
    {
      title: "Pending fees",
      value: pendingInvoices,
      note: pendingInvoices === 0 ? "No unpaid invoices" : "Unpaid / overdue invoices",
      href: "/dashboard/fees",
      icon: Wallet,
      tone: "from-rose-500/15 to-pink-500/5 text-rose-700 dark:text-rose-300",
      roles: ["ADMIN", "ACCOUNTANT", "PARENT"],
    },
    {
      title: "Alerts",
      value: unreadAlerts,
      note: unreadAlerts === 0 ? "You're all caught up" : "Unread notifications",
      href: "/dashboard/notifications",
      icon: Bell,
      tone: "from-orange-500/15 to-red-500/5 text-orange-700 dark:text-orange-300",
      roles: ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER", "STUDENT", "PARENT", "LIBRARIAN", "ACCOUNTANT", "STAFF"],
    },
  ];

  const stats = allStats.filter((s) => role && s.roles.includes(role));
  const attendanceCoverage = studentCount > 0
    ? Math.min(100, Math.round((presentToday / studentCount) * 100))
    : 0;
  const canViewAttendance = stats.some((stat) => stat.title === "Present today");
  const canSeeStudents = role === "ADMIN" || role === "MANAGER" || role === "REGISTRAR" || role === "TEACHER";
  const canSeeStaff = role === "ADMIN" || role === "MANAGER";
  const canManageSchool = role === "ADMIN" || role === "MANAGER";
  const quickLinks = [
    { label: "Students", description: "Admissions and student records", href: "/dashboard/students", icon: GraduationCap, roles: ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"] },
    { label: "Attendance", description: "Daily register and summary", href: "/dashboard/attendance", icon: CalendarDays, roles: ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"] },
    { label: "School fees", description: "Collections and outstanding fees", href: "/dashboard/fees", icon: CreditCard, roles: ["ADMIN", "ACCOUNTANT"] },
    { label: "Examinations", description: "Question bank and exam papers", href: "/dashboard/exams", icon: ClipboardList, roles: ["ADMIN", "MANAGER", "TEACHER"] },
    { label: "Results", description: "Results and report cards", href: "/dashboard/results", icon: FileText, roles: ["ADMIN", "MANAGER", "TEACHER"] },
    { label: "Learning library", description: "Books and learning resources", href: "/dashboard/library", icon: BookOpen, roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "PARENT", "LIBRARIAN"] },
  ].filter((item) => role && item.roles.includes(role));

  const todayLabel = new Intl.DateTimeFormat("en-NG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <main className="space-y-6 pb-8">
      <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 px-5 py-7 text-white shadow-xl sm:px-8 sm:py-9">
        <div className="absolute -right-16 -top-24 h-72 w-72 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="absolute -bottom-24 right-1/3 h-56 w-56 rounded-full bg-blue-400/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-amber-200">
              <Sparkles className="h-3.5 w-3.5" />
              GLORY SCHOOLS · ADMINISTRATION
            </div>
            <p className="mb-2 text-sm font-medium text-blue-100/80">{todayLabel}</p>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Welcome back, {session?.user?.name?.split(" ")[0] || "there"}.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100/80 sm:text-base">
              Your school at a glance. Monitor daily activity, keep important work moving, and stay connected to what matters.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
            <div className="rounded-xl bg-amber-400/15 p-2.5 text-amber-200">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-blue-100/70">Current academic period</p>
              <p className="text-sm font-semibold">{activeTerm ? activeTerm.academicYear.name : "No active session"}</p>
              <p className="text-xs text-blue-100/70">{activeTerm?.name || "Set an active term in school settings"}</p>
            </div>
          </div>
        </div>
      </section>

      {myStaff && (
        <SignInCard alreadySigned={alreadySigned} checkInLabel={checkInLabel} />
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight">School at a glance</h2>
            <p className="text-sm text-muted-foreground">Live figures from your school records</p>
          </div>
          <span className="text-xs font-medium text-muted-foreground">Updated when this page loads</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {stats.map((stat) => (
            <Link key={stat.title} href={stat.href} className="group block">
              <Card className="h-full overflow-hidden rounded-2xl border-border/70 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg">
                <CardContent className="flex items-center justify-between gap-4 p-5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-muted-foreground">{stat.title}</p>
                    <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{stat.value.toLocaleString("en-NG")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{stat.note}</p>
                  </div>
                  <div className={`rounded-2xl bg-gradient-to-br p-3.5 ${stat.tone}`}>
                    <stat.icon className="h-6 w-6" />
                  </div>
                </CardContent>
                <div className="flex items-center justify-between border-t bg-muted/20 px-5 py-2.5 text-xs font-medium text-muted-foreground">
                  <span>Open {stat.title.toLowerCase()}</span>
                  <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {canViewAttendance && (
        <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6" aria-labelledby="attendance-snapshot-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Daily operations</p>
              <h2 id="attendance-snapshot-title" className="mt-1 text-lg font-bold tracking-tight">Attendance snapshot</h2>
              <p className="mt-1 text-sm text-muted-foreground">Students marked present today compared with active enrolment.</p>
            </div>
            <Link href="/dashboard/attendance/summary" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              Open attendance <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
            <div className="rounded-xl bg-emerald-500/10 px-5 py-3 text-center">
              <p className="text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{attendanceCoverage}%</p>
              <p className="text-xs font-medium text-muted-foreground">of active enrolment</p>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold">{presentToday.toLocaleString("en-NG")} marked present</span>
                <span className="text-muted-foreground">{studentCount.toLocaleString("en-NG")} active students</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Attendance records compared with active student enrolment" aria-valuemin={0} aria-valuemax={100} aria-valuenow={attendanceCoverage}>
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: attendanceCoverage + "%" }} />
              </div>
              {studentCount === 0 && <p className="mt-2 text-xs text-muted-foreground">No active student enrolment has been recorded yet.</p>}
            </div>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Quick access</h2>
          <p className="text-sm text-muted-foreground">Go straight to the areas you use most</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {quickLinks.map((item) => (
            <Link key={item.label} href={item.href} className="group flex items-center gap-3 rounded-2xl border bg-card p-4 transition-all hover:border-primary/30 hover:bg-muted/30 hover:shadow-sm">
              <div className="rounded-xl bg-primary/10 p-3 text-primary">
                <item.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{item.label}</p>
                <p className="text-xs text-muted-foreground">{item.description}</p>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        {canSeeStudents && (
          <Card className="rounded-2xl">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base">Recently admitted students</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">Latest active student records</p>
              </div>
              <Link href="/dashboard/students" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                View all <ArrowUpRight className="h-4 w-4" />
              </Link>
            </CardHeader>
            <CardContent>
              {recentStudents.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No active student records yet.
                </div>
              ) : (
                <ul className="divide-y">
                  {recentStudents.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{s.lastName} {s.firstName}</p>
                        <p className="text-xs text-muted-foreground">{s.admissionNo}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-medium">{s.class?.name || "No class"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {canSeeStaff && (
          <Card className="rounded-2xl">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base">Staff directory snapshot</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">Most recently added staff records</p>
              </div>
              <Link href="/dashboard/staff" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                View all <ArrowUpRight className="h-4 w-4" />
              </Link>
            </CardHeader>
            <CardContent>
              {recentStaff.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No staff records yet.
                </div>
              ) : (
                <ul className="divide-y">
                  {recentStaff.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{s.user.lastName} {s.user.firstName}</p>
                        <p className="truncate text-xs text-muted-foreground">{s.user.email}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-medium capitalize">{s.user.role.toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </section>

      {canManageSchool && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-700 dark:text-amber-300">
              <School className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Keep your school records current</p>
              <p className="text-xs text-muted-foreground">Review classes, term setup and school settings as the term progresses.</p>
            </div>
          </div>
          <Link href="/dashboard/settings" className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-primary hover:underline">
            School settings <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </main>
  );
}

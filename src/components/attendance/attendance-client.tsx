"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { markStudentAttendance, markStaffAttendance } from "@/server/actions/attendance";
import { AttendanceStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Check, X, Clock, AlertCircle, Users, UserSquare2, Search,
  CalendarDays, ClipboardCheck, CircleHelp, GraduationCap, BriefcaseBusiness,
  Sparkles, ChevronRight, Loader2
} from "lucide-react";

type StudentRow = {
  id: string;
  admissionNo: string;
  name: string;
  className: string;
  classId: string | null;
  currentStatus: AttendanceStatus | null;
  note: string | null;
};

type StaffRow = {
  id: string;
  staffNo: string;
  name: string;
  position: string;
  department: string | null;
  currentStatus: AttendanceStatus | null;
  checkIn: Date | null;
  checkOut: Date | null;
  note: string | null;
};

interface Props {
  tab: "students" | "staff";
  date: string;
  classId?: string;
  classes: { id: string; name: string }[];
  students: StudentRow[];
  staff: StaffRow[];
  userRole: string;
}

const STATUS_CONFIG: Record<AttendanceStatus, { label: string; color: string; dot: string }> = {
  PRESENT: { label: "Present", color: "border-emerald-200 bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  ABSENT: { label: "Absent", color: "border-rose-200 bg-rose-50 text-rose-800", dot: "bg-rose-500" },
  LATE: { label: "Late", color: "border-amber-200 bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  EXCUSED: { label: "Excused", color: "border-sky-200 bg-sky-50 text-sky-800", dot: "bg-sky-500" },
  HALF_DAY: { label: "Half day", color: "border-violet-200 bg-violet-50 text-violet-800", dot: "bg-violet-500" },
};

function displayDate(value: string) {
  return new Date(value + "T00:00:00").toLocaleDateString("en-NG", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

export function AttendanceClient({
  tab, date, classId, classes, students, staff, userRole,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === "") params.delete(key);
      else params.set(key, value);
    });
    router.push("/dashboard/attendance?" + params.toString());
  }

  async function handleStudentStatus(studentId: string, status: AttendanceStatus) {
    setLoadingId(studentId);
    startTransition(async () => {
      try {
        await markStudentAttendance({ studentId, date, status });
        router.refresh();
      } catch (err) {
        console.error(err);
        alert("Failed to mark attendance. Please try again.");
      } finally {
        setLoadingId(null);
      }
    });
  }

  async function handleStaffStatus(staffId: string, status: AttendanceStatus) {
    setLoadingId(staffId);
    startTransition(async () => {
      try {
        await markStaffAttendance({ staffId, date, status });
        router.refresh();
      } catch (err) {
        console.error(err);
        alert("Failed to mark staff attendance. Please try again.");
      } finally {
        setLoadingId(null);
      }
    });
  }

  const canMarkStudents = ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(userRole);
  const canMarkStaff = ["ADMIN", "MANAGER", "REGISTRAR"].includes(userRole);
  const canViewStaffTab = ["ADMIN", "MANAGER", "REGISTRAR"].includes(userRole);

  const studentCounts = useMemo(() => ({
    total: students.length,
    present: students.filter((s) => s.currentStatus === "PRESENT" || s.currentStatus === "HALF_DAY").length,
    late: students.filter((s) => s.currentStatus === "LATE").length,
    absent: students.filter((s) => s.currentStatus === "ABSENT").length,
    excused: students.filter((s) => s.currentStatus === "EXCUSED").length,
    unmarked: students.filter((s) => !s.currentStatus).length,
  }), [students]);

  const staffCounts = useMemo(() => ({
    total: staff.length,
    present: staff.filter((s) => s.currentStatus === "PRESENT" || s.currentStatus === "HALF_DAY").length,
    late: staff.filter((s) => s.currentStatus === "LATE").length,
    absent: staff.filter((s) => s.currentStatus === "ABSENT").length,
    unmarked: staff.filter((s) => !s.currentStatus).length,
  }), [staff]);

  const matchesStatus = (status: AttendanceStatus | null) =>
    statusFilter === "ALL" ||
    (statusFilter === "UNMARKED" ? !status : status === statusFilter);

  const filteredStudents = students.filter((s) =>
    matchesStatus(s.currentStatus) &&
    [s.name, s.admissionNo, s.className].join(" ").toLowerCase().includes(query.toLowerCase())
  );
  const filteredStaff = staff.filter((s) =>
    matchesStatus(s.currentStatus) &&
    [s.name, s.staffNo, s.position, s.department || ""].join(" ").toLowerCase().includes(query.toLowerCase())
  );
  const hasActiveFilters = Boolean(query.trim()) || statusFilter !== "ALL";
  const clearFilters = () => { setQuery(""); setStatusFilter("ALL"); };

  const stats = tab === "students" ? studentCounts : staffCounts;
  const marked = stats.total - stats.unmarked;
  const progress = stats.total ? Math.round((marked / stats.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 right-1/4 h-48 w-48 rounded-full bg-blue-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> GLORY SCHOOLS · DAILY REGISTER
            </div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {tab === "students" ? "Student attendance" : "Staff attendance"}
            </h2>
            <p className="mt-1 flex items-center gap-2 text-sm text-blue-100/80">
              <CalendarDays className="h-4 w-4" /> {displayDate(date)}
            </p>
            <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100/75">
              {tab === "students"
                ? "Keep your class register accurate. Mark each learner and monitor today's attendance at a glance."
                : "Record staff presence, lateness and absence for a clear daily staff register."}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <div className="rounded-xl bg-amber-400/15 p-2.5 text-amber-300">
              {tab === "students" ? <GraduationCap className="h-6 w-6" /> : <BriefcaseBusiness className="h-6 w-6" />}
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{stats.total}</p>
              <p className="text-xs text-blue-100/75">{tab === "students" ? "Active learners" : "Staff members"}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-2xl border bg-white p-3 shadow-sm dark:bg-card sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex flex-wrap gap-2">
          <Button
            variant={tab === "students" ? "default" : "outline"}
            className={cn("rounded-xl", tab === "students" && "bg-blue-950 hover:bg-blue-900")}
            onClick={() => { setQuery(""); updateParams({ tab: "students" }); }}
          >
            <Users className="mr-2 h-4 w-4" /> Students
          </Button>
          {canViewStaffTab && (
            <Button
              variant={tab === "staff" ? "default" : "outline"}
              className={cn("rounded-xl", tab === "staff" && "bg-blue-950 hover:bg-blue-900")}
              onClick={() => { setQuery(""); updateParams({ tab: "staff" }); }}
            >
              <UserSquare2 className="mr-2 h-4 w-4" /> Staff
            </Button>
          )}
          <Button variant="ghost" className="rounded-xl text-blue-700 hover:bg-blue-50 dark:text-blue-300" onClick={() => router.push("/dashboard/attendance/summary")}>
            <ClipboardCheck className="mr-2 h-4 w-4" /> Attendance summary <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="date"
            value={date}
            onChange={(e) => updateParams({ date: e.target.value })}
            className="h-10 rounded-xl sm:w-[165px]"
          />
          {tab === "students" && (
            <select
              value={classId || ""}
              onChange={(e) => updateParams({ classId: e.target.value || undefined })}
              className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">All Classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="overflow-hidden rounded-2xl border-emerald-100 bg-gradient-to-br from-emerald-50 to-white shadow-sm dark:from-emerald-950/30 dark:to-card">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800/70 dark:text-emerald-300">Present</span>
              <span className="rounded-xl bg-emerald-100 p-2 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"><Check className="h-4 w-4" /></span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-emerald-800 dark:text-emerald-300">{stats.present}</p>
            <p className="mt-1 text-xs text-muted-foreground">Marked present</p>
          </CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-amber-100 bg-gradient-to-br from-amber-50 to-white shadow-sm dark:from-amber-950/30 dark:to-card">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-800/70 dark:text-amber-300">Late</span>
              <span className="rounded-xl bg-amber-100 p-2 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"><Clock className="h-4 w-4" /></span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-amber-800 dark:text-amber-300">{stats.late}</p>
            <p className="mt-1 text-xs text-muted-foreground">Arrived late</p>
          </CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-rose-100 bg-gradient-to-br from-rose-50 to-white shadow-sm dark:from-rose-950/30 dark:to-card">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-800/70 dark:text-rose-300">Absent</span>
              <span className="rounded-xl bg-rose-100 p-2 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300"><X className="h-4 w-4" /></span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-rose-800 dark:text-rose-300">{stats.absent}</p>
            <p className="mt-1 text-xs text-muted-foreground">Marked absent</p>
          </CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-slate-200 bg-gradient-to-br from-slate-50 to-white shadow-sm dark:from-slate-900/40 dark:to-card">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">Not marked</span>
              <span className="rounded-xl bg-slate-200 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200"><CircleHelp className="h-4 w-4" /></span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{stats.unmarked}</p>
            <p className="mt-1 text-xs text-muted-foreground">Awaiting register entry</p>
          </CardContent>
        </Card>
      </section>

      <Card className="rounded-2xl shadow-sm">
        <CardContent className="p-4 sm:p-5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold">Register completion</p>
              <p className="text-xs text-muted-foreground">{marked} of {stats.total} records marked</p>
            </div>
            <span className="text-xl font-bold tabular-nums text-blue-950 dark:text-blue-200">{progress}%</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-full bg-gradient-to-r from-blue-700 via-blue-600 to-emerald-500 transition-all" style={{ width: progress + "%" }} />
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{(tab === "students" ? studentCounts.excused : staff.filter((s) => s.currentStatus === "EXCUSED").length)} excused {tab === "students" ? "students" : "staff"}</span>
            <span>{marked} marked</span>
            <span>{stats.unmarked} still to mark</span>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="border-b bg-slate-50/80 p-4 dark:bg-slate-900/40 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-bold tracking-tight">{tab === "students" ? "Class register" : "Staff register"}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {tab === "students" ? "Select a status beside each learner to save today's attendance." : "Update the daily attendance status for each staff member."}
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <div className="relative flex-1 sm:w-64">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === "students" ? "Search name, admission no..." : "Search staff name or number..."} className="h-10 rounded-xl bg-background pl-9" />
              </div>
              <select aria-label="Filter attendance status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-xl border border-input bg-background px-3 text-sm sm:w-44">
                <option value="ALL">All statuses</option>
                <option value="UNMARKED">Not marked</option>
                <option value="PRESENT">Present</option>
                <option value="ABSENT">Absent</option>
                <option value="LATE">Late</option>
                <option value="EXCUSED">Excused</option>
                <option value="HALF_DAY">Half day</option>
              </select>
              {hasActiveFilters && <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>Clear</Button>}
            </div>
          </div>
        </div>
        {tab === "students" ? (
          filteredStudents.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <Users className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 font-semibold">{students.length === 0 ? "No students found" : "No matching students"}</p>
              <p className="mt-1 text-sm text-muted-foreground">{students.length === 0 ? "There are no active students in this selection." : "Try another name or admission number."}</p>
            </div>
          ) : (
            <div className="divide-y">
              {filteredStudents.map((s, index) => (
                <div key={s.id} className="grid gap-3 p-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-900/30 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-sm font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-200">{String(index + 1).padStart(2, "0")}</div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{s.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{s.admissionNo} <span className="mx-1">·</span> {s.className}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {s.currentStatus ? (
                      <span className={cn("mr-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", STATUS_CONFIG[s.currentStatus].color)}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_CONFIG[s.currentStatus].dot)} />{STATUS_CONFIG[s.currentStatus].label}
                      </span>
                    ) : (
                      <span className="mr-1 rounded-full border border-dashed px-2.5 py-1 text-xs font-medium text-muted-foreground">Not marked</span>
                    )}
                    {canMarkStudents && (["PRESENT", "ABSENT", "LATE", "EXCUSED"] as AttendanceStatus[]).map((status) => (
                      <Button key={status} size="sm" variant="outline" disabled={isPending || loadingId === s.id} className={cn("h-8 rounded-lg px-2.5 text-xs", s.currentStatus === status && STATUS_CONFIG[status].color)} onClick={() => handleStudentStatus(s.id, status)}>
                        {loadingId === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : status === "PRESENT" ? <Check className="mr-1 h-3.5 w-3.5" /> : status === "ABSENT" ? <X className="mr-1 h-3.5 w-3.5" /> : status === "LATE" ? <Clock className="mr-1 h-3.5 w-3.5" /> : <AlertCircle className="mr-1 h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">{STATUS_CONFIG[status].label}</span>
                        <span className="sm:hidden">{status === "PRESENT" ? "P" : status === "ABSENT" ? "A" : status === "LATE" ? "L" : "E"}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          filteredStaff.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <BriefcaseBusiness className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 font-semibold">{staff.length === 0 ? "No staff found" : "No matching staff"}</p>
              <p className="mt-1 text-sm text-muted-foreground">Try another name or staff number.</p>
            </div>
          ) : (
            <div className="divide-y">
              {filteredStaff.map((s, index) => (
                <div key={s.id} className="grid gap-3 p-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-900/30 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-sm font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-200">{String(index + 1).padStart(2, "0")}</div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{s.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{s.staffNo} <span className="mx-1">·</span> {s.position}{s.department ? " · " + s.department : ""}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {s.currentStatus ? (
                      <span className={cn("mr-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", STATUS_CONFIG[s.currentStatus].color)}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_CONFIG[s.currentStatus].dot)} />{STATUS_CONFIG[s.currentStatus].label}
                      </span>
                    ) : (
                      <span className="mr-1 rounded-full border border-dashed px-2.5 py-1 text-xs font-medium text-muted-foreground">Not marked</span>
                    )}
                    {canMarkStaff && (["PRESENT", "ABSENT", "LATE", "EXCUSED"] as AttendanceStatus[]).map((status) => (
                      <Button key={status} size="sm" variant="outline" disabled={isPending || loadingId === s.id} className={cn("h-8 rounded-lg px-2.5 text-xs", s.currentStatus === status && STATUS_CONFIG[status].color)} onClick={() => handleStaffStatus(s.id, status)}>
                        {loadingId === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : status === "PRESENT" ? <Check className="mr-1 h-3.5 w-3.5" /> : status === "ABSENT" ? <X className="mr-1 h-3.5 w-3.5" /> : status === "LATE" ? <Clock className="mr-1 h-3.5 w-3.5" /> : <AlertCircle className="mr-1 h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">{STATUS_CONFIG[status].label}</span>
                        <span className="sm:hidden">{status === "PRESENT" ? "P" : status === "ABSENT" ? "A" : status === "LATE" ? "L" : "E"}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </Card>

      <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-sm text-blue-950 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-100">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-blue-700 dark:text-blue-300" />
        <div>
          <p className="font-semibold">Attendance alerts are active</p>
          <p className="mt-1 leading-6 text-blue-900/75 dark:text-blue-100/75">
            Marking a student absent or late notifies school administrators and the student&apos;s linked parents or saved parent contact. Staff absence and lateness notify administrators. You can update a mark later; the latest status is retained.
          </p>
        </div>
      </div>
    </div>
  );
}

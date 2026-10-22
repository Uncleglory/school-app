import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";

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

function shiftDay(date: string, by: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().split("T")[0];
}

function niceDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-NG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function AttendanceSummaryPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const role = session.user.role;
  if (!["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(role)) redirect("/dashboard");

  const params = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date || "") ? params.date! : todayInLagos();
  const classFilter = params.classId || "";
  const list = (["absent", "present", "late", "unmarked"] as const).includes(
    params.list as ListKind
  )
    ? (params.list as ListKind)
    : "absent";
  const dayDate = new Date(date); // UTC midnight, same as the attendance register

  // Teachers only see the class(es) they are form teacher of.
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
            id: true,
            firstName: true,
            lastName: true,
            otherName: true,
            admissionNo: true,
            parentPhone: true,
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

  // Staff sign-in (Admin / Manager only)
  const showStaff = role === "ADMIN" || role === "MANAGER" || role === "REGISTRAR";
  const [staffList, staffRecords] = showStaff
    ? await Promise.all([
        db.staff.findMany({
          where: { user: { isActive: true } },
          select: {
            id: true,
            position: true,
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
  const timeLabel = (d: Date | null) =>
    d
      ? d.toLocaleTimeString("en-NG", {
          timeZone: "Africa/Lagos",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      : "";
  // Sign-in closes at 3:00 PM (Lagos). After that, a weekday with no sign-in counts as absent.
  const lagosHour = Number(
    new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", hour12: false })
  );
  const dayOfWeek = new Date(`${date}T00:00:00Z`).getUTCDay();
  const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
  const signInClosed = date < todayInLagos() || (date === todayInLagos() && lagosHour >= 15);
  const autoAbsent = signInClosed && isWeekday;
  const staffPeople = staffList.map((s) => {
    const rec = staffRecById.get(s.id);
    const signed = !!rec && ["PRESENT", "LATE", "HALF_DAY"].includes(rec.status);
    const absent = !signed && (rec?.status === "ABSENT" || (!rec && autoAbsent));
    return {
      absent,
      id: s.id,
      name: `${s.user.firstName} ${s.user.lastName}`.trim(),
      role: s.position || roleLabel(String(s.user.role)),
      signed,
      late: rec?.status === "LATE",
      status: rec?.status ?? null,
      time: timeLabel(rec?.checkIn ?? null),
      checkIn: rec?.checkIn ? rec.checkIn.getTime() : 0,
      note: rec?.note ?? null,
    };
  });
  const staffSigned = staffPeople.filter((s) => s.signed).sort((a, b) => a.checkIn - b.checkIn);
  const staffNotSigned = staffPeople
    .filter((s) => !s.signed)
    .sort((a, b) => a.name.localeCompare(b.name));
  const staffLate = staffSigned.filter((s) => s.late).length;

  const byStudent = new Map(records.map((r) => [r.studentId, r]));
  classes.sort((a, b) => classRank(a.name) - classRank(b.name) || a.name.localeCompare(b.name));

  type Row = {
    id: string;
    name: string;
    tutor: string;
    enrolled: number;
    present: number;
    late: number;
    absent: number;
    unmarked: number;
  };
  type Person = {
    id: string;
    name: string;
    className: string;
    admissionNo: string;
    parentPhone: string | null;
    note: string | null;
    kind: ListKind;
    excused: boolean;
  };

  const rows: Row[] = [];
  const people: Person[] = [];

  for (const c of classes) {
    const row: Row = {
      id: c.id,
      name: c.name,
      tutor: c.formTeacher
        ? `${c.formTeacher.user.firstName} ${c.formTeacher.user.lastName}`
        : "No tutor assigned",
      enrolled: c.students.length,
      present: 0,
      late: 0,
      absent: 0,
      unmarked: 0,
    };
    for (const s of c.students) {
      const rec = byStudent.get(s.id);
      let kind: ListKind;
      if (!rec) kind = "unmarked";
      else if (rec.status === "ABSENT" || rec.status === "EXCUSED") kind = "absent";
      else if (rec.status === "LATE") kind = "late";
      else kind = "present"; // PRESENT or HALF_DAY
      if (kind === "present") row.present++;
      else if (kind === "late") row.late++;
      else if (kind === "absent") row.absent++;
      else row.unmarked++;
      people.push({
        id: s.id,
        name: `${s.lastName} ${s.firstName}${s.otherName ? " " + s.otherName : ""}`.trim(),
        className: c.name,
        admissionNo: s.admissionNo,
        parentPhone: s.parentPhone,
        note: rec?.note ?? null,
        kind,
        excused: rec?.status === "EXCUSED",
      });
    }
    rows.push(row);
  }

  const total = rows.reduce(
    (t, r) => ({
      enrolled: t.enrolled + r.enrolled,
      present: t.present + r.present,
      late: t.late + r.late,
      absent: t.absent + r.absent,
      unmarked: t.unmarked + r.unmarked,
    }),
    { enrolled: 0, present: 0, late: 0, absent: 0, unmarked: 0 }
  );
  const inSchool = total.present + total.late;

  const selectedClass = classes.find((c) => c.id === classFilter) || null;
  const shown = people.filter(
    (p) => p.kind === list && (!selectedClass || p.className === selectedClass.name)
  );

  const link = (over: { date?: string; classId?: string; list?: ListKind }) => {
    const q = new URLSearchParams();
    q.set("date", over.date ?? date);
    if (over.classId ?? classFilter) q.set("classId", (over.classId ?? classFilter) as string);
    q.set("list", over.list ?? list);
    return `/dashboard/attendance/summary?${q.toString()}#list`;
  };
  const linkAll = (l: ListKind) => {
    const q = new URLSearchParams({ date, list: l });
    return `/dashboard/attendance/summary?${q.toString()}#list`;
  };

  const listTitle: Record<ListKind, string> = {
    absent: "Absent students",
    present: "Present students",
    late: "Late students",
    unmarked: "Attendance not marked",
  };

  const Num = ({ n, kind, id, tone }: { n: number; kind: ListKind; id: string; tone: string }) =>
    n === 0 ? (
      <span className="text-muted-foreground">0</span>
    ) : (
      <Link
        href={link({ classId: id, list: kind })}
        className={`inline-block min-w-8 rounded-md px-2 py-0.5 font-semibold underline-offset-2 hover:underline ${tone}`}
      >
        {n}
      </Link>
    );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard/attendance"
          className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to marking attendance
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Attendance summary</h1>
        <p className="text-muted-foreground">
          How many students are in school and who is absent, per class and tutor, plus which staff have signed in.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/dashboard/attendance/summary?date=${shiftDay(date, -1)}`}
          className="inline-flex h-9 items-center rounded-md border px-3 text-sm hover:bg-muted"
        >
          <ChevronLeft className="h-4 w-4" /> Previous day
        </Link>
        <form className="flex items-center gap-2" method="get">
          <input
            type="date"
            name="date"
            defaultValue={date}
            max={todayInLagos()}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          />
          <button type="submit" className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">
            Show
          </button>
        </form>
        <Link
          href={`/dashboard/attendance/summary?date=${shiftDay(date, 1)}`}
          className="inline-flex h-9 items-center rounded-md border px-3 text-sm hover:bg-muted"
        >
          Next day <ChevronRight className="h-4 w-4" />
        </Link>
        {date !== todayInLagos() && (
          <Link href="/dashboard/attendance/summary" className="text-sm text-primary">
            Back to today
          </Link>
        )}
      </div>
      <p className="-mt-3 text-sm font-medium">{niceDate(date)}</p>

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Enrolled</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{total.enrolled}</div>
            <p className="text-xs text-muted-foreground">Active students</p>
          </CardContent>
        </Card>
        <Link href={linkAll("present")}>
          <Card className="h-full transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">In school</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-emerald-600">{inSchool}</div>
              <p className="text-xs text-muted-foreground">
                {total.late > 0 ? `${total.present} present + ${total.late} late` : "Present"}
              </p>
            </CardContent>
          </Card>
        </Link>
        <Link href={linkAll("absent")}>
          <Card className="h-full transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Absent</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-rose-600">{total.absent}</div>
              <p className="text-xs text-muted-foreground">Tap to see the list</p>
            </CardContent>
          </Card>
        </Link>
        <Link href={linkAll("unmarked")}>
          <Card className="h-full transition-shadow hover:shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Not marked yet</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-amber-600">{total.unmarked}</div>
              <p className="text-xs text-muted-foreground">Register not filled</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>By class and tutor</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Class</th>
                <th className="py-2 pr-3 font-medium">Tutor</th>
                <th className="py-2 pr-3 text-center font-medium">Enrolled</th>
                <th className="py-2 pr-3 text-center font-medium">Present</th>
                <th className="py-2 pr-3 text-center font-medium">Late</th>
                <th className="py-2 pr-3 text-center font-medium">Absent</th>
                <th className="py-2 text-center font-medium">Not marked</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="py-2 pr-3 font-medium">{r.name}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{r.tutor}</td>
                  <td className="py-2 pr-3 text-center">{r.enrolled}</td>
                  <td className="py-2 pr-3 text-center">
                    <Num n={r.present} kind="present" id={r.id} tone="text-emerald-700 bg-emerald-50" />
                  </td>
                  <td className="py-2 pr-3 text-center">
                    <Num n={r.late} kind="late" id={r.id} tone="text-orange-700 bg-orange-50" />
                  </td>
                  <td className="py-2 pr-3 text-center">
                    <Num n={r.absent} kind="absent" id={r.id} tone="text-rose-700 bg-rose-50" />
                  </td>
                  <td className="py-2 text-center">
                    <Num n={r.unmarked} kind="unmarked" id={r.id} tone="text-amber-700 bg-amber-50" />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-muted-foreground">
                    No classes to show.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 1 && (
              <tfoot>
                <tr className="border-t-2 font-bold">
                  <td className="py-2 pr-3">Total</td>
                  <td className="py-2 pr-3" />
                  <td className="py-2 pr-3 text-center">{total.enrolled}</td>
                  <td className="py-2 pr-3 text-center">{total.present}</td>
                  <td className="py-2 pr-3 text-center">{total.late}</td>
                  <td className="py-2 pr-3 text-center">{total.absent}</td>
                  <td className="py-2 text-center">{total.unmarked}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </CardContent>
      </Card>

      {showStaff && (
        <Card id="staff">
          <CardHeader>
            <CardTitle>Staff sign-in</CardTitle>
            <p className="text-sm text-muted-foreground">
              Who has signed in and who has not on {niceDate(date)}. Staff who have not signed in by 3:00 PM are counted absent.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border p-3">
                <div className="text-2xl font-bold">{staffPeople.length}</div>
                <p className="text-xs text-muted-foreground">Staff</p>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-2xl font-bold text-emerald-600">{staffSigned.length}</div>
                <p className="text-xs text-muted-foreground">
                  Signed in{staffLate > 0 ? ` (${staffLate} late)` : ""}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-2xl font-bold text-rose-600">{staffNotSigned.length}</div>
                <p className="text-xs text-muted-foreground">
                  {autoAbsent ? "Absent" : "Not signed in yet"}
                </p>
              </div>
            </div>

            <div>
              <h3 className="mb-1 text-sm font-semibold text-rose-700">
                {autoAbsent ? "Absent \u2013 did not sign in" : "Not signed in yet"} ({staffNotSigned.length})
              </h3>
              {staffNotSigned.length === 0 ? (
                <p className="text-sm text-muted-foreground">Everyone has signed in.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {staffNotSigned.map((s, i) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-medium">
                        {i + 1}. {s.name}
                        {s.absent && (
                          <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-xs font-normal text-rose-700">
                            Absent
                          </span>
                        )}
                        {s.status === "EXCUSED" && (
                          <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-normal">
                            Excused
                          </span>
                        )}
                      </span>
                      <span className="text-muted-foreground">
                        {s.role}
                        {s.note ? ` · ${s.note}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="mb-1 text-sm font-semibold text-emerald-700">
                Signed in ({staffSigned.length})
              </h3>
              {staffSigned.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nobody has signed in yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {staffSigned.map((s, i) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-medium">
                        {i + 1}. {s.name}
                        {s.late && (
                          <span className="ml-2 rounded bg-orange-50 px-1.5 py-0.5 text-xs font-normal text-orange-700">
                            Late
                          </span>
                        )}
                      </span>
                      <span className="text-muted-foreground">
                        {s.role}
                        {s.time ? ` · ${s.time}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card id="list">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>
            {listTitle[list]}
            {selectedClass ? ` — ${selectedClass.name}` : " — whole school"} ({shown.length})
          </CardTitle>
          <div className="flex flex-wrap gap-1 text-xs">
            {(["absent", "present", "late", "unmarked"] as const).map((k) => (
              <Link
                key={k}
                href={link({ list: k })}
                className={`rounded-full border px-3 py-1 ${
                  k === list ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                }`}
              >
                {k === "unmarked" ? "Not marked" : k[0].toUpperCase() + k.slice(1)}
              </Link>
            ))}
            {selectedClass && (
              <Link href={link({ classId: "" })} className="rounded-full border px-3 py-1 hover:bg-muted">
                All classes
              </Link>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">No students in this list.</p>
          ) : (
            <ul className="divide-y text-sm">
              {shown.map((p, i) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-medium">
                    {i + 1}. {p.name}
                    {p.excused && (
                      <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-normal">Excused</span>
                    )}
                  </span>
                  <span className="text-muted-foreground">
                    {p.className} · {p.admissionNo}
                    {p.parentPhone ? (
                      <>
                        {" · "}
                        <a href={`tel:${p.parentPhone}`} className="text-primary">
                          {p.parentPhone}
                        </a>
                      </>
                    ) : (
                      " · no parent phone"
                    )}
                    {p.note ? ` · ${p.note}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

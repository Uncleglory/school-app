"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ClassTransferPanel } from "@/components/classes/class-transfer-panel";
import { createClass, updateClass, deleteClass } from "@/server/actions/classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BookOpen, Users, UserRound, GraduationCap, Plus, Search, Pencil, Trash2,
  X, Building2, ChevronDown, School, CheckCircle2, AlertCircle, Layers3,
} from "lucide-react";

type ClassItem = {
  id: string;
  name: string;
  level: string;
  capacity: number;
  formTeacherId: string | null;
  formTeacher: { user: { firstName: string; lastName: string } } | null;
  _count: { students: number };
  genderCounts: { male: number; female: number; other: number };
};

type StaffItem = {
  id: string;
  staffNo: string;
  user: { firstName: string; lastName: string };
};

interface Props {
  classes: ClassItem[];
  staff: StaffItem[];
  userRole: string;
}

const SUGGESTED_CLASSES = [
  "Creche", "KG 1", "KG 2", "Nursery 1", "Nursery 2", "Primary 1", "Primary 2",
  "Primary 3", "Primary 4", "Primary 5", "Primary 6", "JSS 1", "JSS 2",
  "JSS 3", "SSS 1", "SSS 2", "SSS 3",
];

const LEVEL_GROUPS = [
  { label: "All classes", value: "all" },
  { label: "Early years", value: "early" },
  { label: "Primary", value: "primary" },
  { label: "Junior secondary", value: "jss" },
  { label: "Senior secondary", value: "sss" },
];

function groupForLevel(value: string) {
  const level = value.toLowerCase();
  if (level.includes("creche") || level.includes("kg") || level.includes("nursery")) return "early";
  if (level.includes("primary")) return "primary";
  if (level.includes("jss")) return "jss";
  if (level.includes("sss") || level.includes("ss ")) return "sss";
  return "other";
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function ClassesClient({ classes: initial, staff, userRole }: Props) {
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ClassItem | null>(null);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const canManage = ["ADMIN", "MANAGER"].includes(userRole);

  const totals = useMemo(() => {
    const students = initial.reduce((sum, item) => sum + item._count.students, 0);
    const capacity = initial.reduce((sum, item) => sum + item.capacity, 0);
    const assigned = initial.filter((item) => item.formTeacherId).length;
    const unassigned = initial.length - assigned;
    return { classes: initial.length, students, capacity, assigned, unassigned, available: Math.max(capacity - students, 0) };
  }, [initial]);

  const levelSummaries = LEVEL_GROUPS.filter((group) => group.value !== "all").map((group) => {
    const matching = initial.filter((item) => groupForLevel(item.level) === group.value);
    return {
      ...group,
      classes: matching.length,
      students: matching.reduce((sum, item) => sum + item._count.students, 0),
    };
  });

  const availableSuggestions = SUGGESTED_CLASSES.filter(
    (name) => !initial.some((item) => item.name.toLowerCase() === name.toLowerCase())
  );

  const filtered = initial.filter((item) => {
    const term = search.trim().toLowerCase();
    const matchesSearch = !term ||
      item.name.toLowerCase().includes(term) ||
      item.level.toLowerCase().includes(term) ||
      `${item.formTeacher?.user.lastName ?? ""} ${item.formTeacher?.user.firstName ?? ""}`.toLowerCase().includes(term);
    const matchesLevel = levelFilter === "all" || groupForLevel(item.level) === levelFilter;
    return matchesSearch && matchesLevel;
  });

  function notify(text: string, type: "success" | "error" = "success") {
    setMessage(text);
    setMessageType(type);
  }

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await createClass({
          name: fd.get("name") as string,
          level: fd.get("level") as string,
          capacity: Number(fd.get("capacity")) || 100,
          formTeacherId: (fd.get("formTeacherId") as string) || undefined,
        });
        setShowForm(false);
        notify("Class created successfully.");
      } catch (err: any) {
        notify(err.message || "Unable to create class.", "error");
      }
    });
  }

  function handleUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await updateClass(editing.id, {
          name: fd.get("name") as string,
          level: fd.get("level") as string,
          capacity: Number(fd.get("capacity")) || 100,
          formTeacherId: (fd.get("formTeacherId") as string) || null,
        });
        setEditing(null);
        notify("Class details updated successfully.");
      } catch (err: any) {
        notify(err.message || "Unable to update class.", "error");
      }
    });
  }

  function handleDelete(id: string, name: string) {
    if (!confirm(`Delete class "${name}"? This cannot be undone.`)) return;
    startTransition(async () => {
      try {
        await deleteClass(id);
        notify(`${name} deleted.`);
      } catch (err: any) {
        notify(err.message || "Unable to delete class.", "error");
      }
    });
  }

  function quickAdd(name: string) {
    startTransition(async () => {
      try {
        await createClass({ name, level: name, capacity: 100 });
        notify(`${name} added successfully.`);
      } catch (err: any) {
        notify(err.message || `Unable to add ${name}.`, "error");
      }
    });
  }

  function renderForm(isEditing: boolean) {
    const selected = isEditing ? editing : null;
    return (
      <Card className="overflow-hidden border-indigo-100 shadow-sm">
        <CardHeader className="border-b bg-slate-50/80 px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">{isEditing ? "Update class details" : "Class setup"}</p>
              <CardTitle className="mt-1 text-lg text-slate-900">{isEditing ? `Edit ${selected?.name}` : "Create a new class"}</CardTitle>
            </div>
            <button type="button" onClick={() => { setShowForm(false); setEditing(null); }} className="rounded-full p-2 text-slate-500 hover:bg-white hover:text-slate-900" aria-label="Close form"><X className="h-4 w-4" /></button>
          </div>
        </CardHeader>
        <CardContent className="p-5">
          <form onSubmit={isEditing ? handleUpdate : handleCreate} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Class name</Label>
              <Input name="name" required defaultValue={selected?.name ?? ""} placeholder="e.g. Primary 3A" />
            </div>
            <div className="space-y-1.5">
              <Label>School level</Label>
              <Input name="level" required defaultValue={selected?.level ?? ""} placeholder="e.g. Primary 3" />
            </div>
            <div className="space-y-1.5">
              <Label>Student capacity</Label>
              <Input name="capacity" type="number" defaultValue={selected?.capacity ?? 100} min={1} />
            </div>
            <div className="space-y-1.5">
              <Label>Form teacher</Label>
              <select name="formTeacherId" defaultValue={selected?.formTeacherId ?? ""} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="">Not assigned</option>
                {staff.map((member) => <option key={member.id} value={member.id}>{member.user.lastName} {member.user.firstName} ({member.staffNo})</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
              <Button type="submit" disabled={isPending} className="bg-indigo-600 hover:bg-indigo-700">{isPending ? "Saving..." : isEditing ? "Save changes" : "Create class"}</Button>
              <Button type="button" variant="outline" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-indigo-800 px-5 py-6 text-white shadow-lg sm:px-7 sm:py-8">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[28px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-1/3 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100"><School className="h-3.5 w-3.5 text-amber-300" /> ACADEMIC STRUCTURE</div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Class management</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100/85">A clear view of every learning group at Glory Schools, from Early Years through Senior Secondary.</p>
          </div>
          {canManage && <Button onClick={() => { setShowForm(!showForm); setEditing(null); }} className="w-full bg-amber-400 font-semibold text-slate-950 shadow-sm hover:bg-amber-300 sm:w-auto"><Plus className="mr-2 h-4 w-4" /> Add a class</Button>}
        </div>
        <div className="relative mt-7 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          {[
            { label: "Total classes", value: totals.classes, icon: Layers3 },
            { label: "Enrolled students", value: totals.students, icon: Users },
            { label: "Total capacity", value: totals.capacity, icon: Building2 },
            { label: "Form teachers assigned", value: totals.assigned, icon: UserRound },
            { label: "Classes needing a teacher", value: totals.unassigned, icon: AlertCircle },
            { label: "Available spaces", value: totals.available, icon: Building2 },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-white/10 bg-white/[0.08] p-3.5 backdrop-blur-sm sm:p-4">
              <div className="flex items-center justify-between gap-2"><span className="text-xs text-indigo-100/80">{metric.label}</span><metric.icon className="h-4 w-4 text-amber-300" /></div>
              <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{metric.value.toLocaleString()}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {levelSummaries.map((group) => (
          <div key={group.value} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.label}</p>
            <div className="mt-2 flex items-end justify-between gap-2">
              <p className="text-2xl font-bold tabular-nums text-slate-900">{group.classes}</p>
              <span className="text-xs text-slate-500">{group.students.toLocaleString()} students</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Classes in this school stage</p>
          </div>
        ))}
      </section>

      {message && (
        <div role="status" className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${messageType === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
          <span className="flex items-center gap-2">{messageType === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}{message}</span>
          <button onClick={() => setMessage("")} className="text-xs font-semibold underline underline-offset-2">Dismiss</button>
        </div>
      )}

      {showForm && canManage && renderForm(false)}
      {editing && canManage && renderForm(true)}

      {canManage && availableSuggestions.length > 0 && (
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-amber-50 p-2.5 text-amber-700"><GraduationCap className="h-5 w-5" /></div>
                <div><h3 className="font-semibold text-slate-900">Quick setup</h3><p className="text-xs text-slate-500">Add a standard Nigerian school class in one step.</p></div>
              </div>
              <div className="flex flex-wrap gap-2">
                {availableSuggestions.map((name) => <button key={name} type="button" onClick={() => quickAdd(name)} disabled={isPending} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50">+ {name}</button>)}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div><h3 className="text-lg font-bold text-slate-900">School class register</h3><p className="mt-1 text-sm text-slate-500">Browse class sizes, available spaces and form-teacher assignments.</p></div>
          <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
            <div className="relative flex-1 sm:min-w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input aria-label="Search classes" placeholder="Search class or form teacher..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-10 border-slate-200 bg-white pl-9" />
            </div>
            <div className="relative">
              <select aria-label="Filter by school level" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="h-10 w-full appearance-none rounded-md border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm text-slate-700 sm:w-52">
                {LEVEL_GROUPS.map((group) => <option key={group.value} value={group.value}>{group.label}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Showing <strong className="text-slate-800">{filtered.length}</strong> of <strong className="text-slate-800">{initial.length}</strong> classes</span>
          {search || levelFilter !== "all" ? <button onClick={() => { setSearch(""); setLevelFilter("all"); }} className="font-semibold text-indigo-700 hover:underline">Clear filters</button> : <span>{totals.available.toLocaleString()} total spaces available</span>}
        </div>

        {filtered.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {filtered.map((item) => {
              const count = item._count.students;
              const capacity = Math.max(item.capacity, 0);
              const percentage = capacity > 0 ? Math.min(Math.round((count / capacity) * 100), 100) : 0;
              const full = capacity > 0 && count >= capacity;
              const teacherName = item.formTeacher ? `${item.formTeacher.user.lastName} ${item.formTeacher.user.firstName}` : "Not assigned";
              const group = groupForLevel(item.level);
              return (
                <Card key={item.id} className="group overflow-hidden border-slate-200 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md">
                  <CardContent className="p-0">
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-sm font-bold text-indigo-700">{initials(item.name)}</div>
                        <div className="min-w-0"><h4 className="truncate font-bold text-slate-900">{item.name}</h4><p className="mt-0.5 text-xs text-slate-500">{item.level}</p></div>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">{group === "early" ? "Early years" : group === "primary" ? "Primary" : group.toUpperCase()}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 px-4 py-4 sm:px-5">
                      <div className="rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-1.5 text-xs text-slate-500"><Users className="h-3.5 w-3.5" /> Enrolled</div><p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{count.toLocaleString()}</p></div>
                      <div className="rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-1.5 text-xs text-slate-500"><Building2 className="h-3.5 w-3.5" /> Capacity</div><p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{capacity.toLocaleString()}</p></div>
                    </div>
                    <div className="px-4 pb-4 sm:px-5">
                      <div className="mb-2 flex items-center justify-between text-xs"><span className="font-medium text-slate-600">Class occupancy</span><span className={full ? "font-semibold text-amber-700" : "font-semibold text-indigo-700"}>{percentage}%</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full transition-all ${full ? "bg-amber-500" : "bg-indigo-600"}`} style={{ width: `${percentage}%` }} /></div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500"><span>{full ? "At capacity" : `${Math.max(capacity - count, 0)} spaces remaining`}</span><span>{full ? "Review capacity" : "Available"}</span></div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 px-4 pb-4 sm:px-5">
                      <div className="rounded-lg bg-sky-50 px-2 py-2 text-center"><p className="text-[10px] font-medium text-sky-700">Male</p><p className="text-base font-bold tabular-nums text-sky-900">{item.genderCounts.male}</p></div>
                      <div className="rounded-lg bg-rose-50 px-2 py-2 text-center"><p className="text-[10px] font-medium text-rose-700">Female</p><p className="text-base font-bold tabular-nums text-rose-900">{item.genderCounts.female}</p></div>
                      <div className="rounded-lg bg-slate-100 px-2 py-2 text-center"><p className="text-[10px] font-medium text-slate-600">Other</p><p className="text-base font-bold tabular-nums text-slate-800">{item.genderCounts.other}</p></div>
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-bold text-slate-600 ring-1 ring-slate-200"><UserRound className="h-4 w-4" /></div>
                        <div className="min-w-0"><p className="text-[10px] uppercase tracking-wide text-slate-400">Form teacher</p><p className="truncate text-xs font-semibold text-slate-700">{teacherName}</p></div>
                      </div>
                      {canManage && <div className="flex shrink-0 items-center gap-1"><Button size="sm" variant="ghost" className="h-8 px-2 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700" onClick={() => { setEditing(item); setShowForm(false); }} disabled={isPending}><Pencil className="mr-1 h-3.5 w-3.5" /><span className="text-xs">Edit</span></Button><Button size="sm" variant="ghost" className="h-8 px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => handleDelete(item.id, item.name)} disabled={isPending}><Trash2 className="h-3.5 w-3.5" /><span className="sr-only">Delete {item.name}</span></Button></div>}
                    </div>
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 px-4 py-3 sm:grid-cols-4 sm:px-5">
                      <Link href={`/dashboard/students?classId=${encodeURIComponent(item.id)}`} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-center text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">Student register</Link>
                      <Link href={`/dashboard/attendance?classId=${encodeURIComponent(item.id)}`} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-center text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">Attendance</Link>
                      {userRole === "ADMIN" && <Link href="/dashboard/fees" className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-center text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">Fees</Link>}
                      <Link href="/dashboard/results" className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-center text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">Results</Link>
                    </div>
                    {canManage && <ClassTransferPanel sourceClassId={item.id} sourceClassName={item.name} sourceCount={count} classes={initial.filter((candidate) => candidate.id !== item.id).map((candidate) => ({ id: candidate.id, name: candidate.name, capacity: candidate.capacity }))} />}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="border-dashed border-slate-300 shadow-none">
            <CardContent className="flex flex-col items-center px-5 py-12 text-center">
              <div className="rounded-2xl bg-indigo-50 p-4 text-indigo-600"><BookOpen className="h-7 w-7" /></div>
              <h4 className="mt-4 font-semibold text-slate-900">{initial.length === 0 ? "Your class register is ready" : "No matching classes"}</h4>
              <p className="mt-1 max-w-sm text-sm text-slate-500">{initial.length === 0 ? "Start by adding your school levels, from Creche and Nursery to JSS and SSS." : "Try another search term or clear the current filters."}</p>
              {initial.length === 0 && canManage && <Button onClick={() => setShowForm(true)} className="mt-4 bg-indigo-600 hover:bg-indigo-700"><Plus className="mr-2 h-4 w-4" /> Create first class</Button>}
              {(search || levelFilter !== "all") && <Button variant="outline" onClick={() => { setSearch(""); setLevelFilter("all"); }} className="mt-4">Clear filters</Button>}
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}

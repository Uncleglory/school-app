"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  createSubject,
  updateSubject,
  deleteSubject,
  assignSubjectToClass,
  updateAssignmentTeacher,
  removeAssignment,
} from "@/server/actions/subjects";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers3,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
  FolderOpen,
} from "lucide-react";

type Level = "JUNIOR" | "SENIOR" | "BOTH";
type Tab = "LOWER" | "JUNIOR" | "SENIOR";

type AssignmentItem = {
  id: string;
  classId: string;
  teacherId: string | null;
  class: { id: string; name: string; level: string };
  teacher: { user: { firstName: string; lastName: string } } | null;
};

type SubjectItem = {
  id: string;
  name: string;
  code: string;
  level: Level;
  classes: AssignmentItem[];
  examQuestions: { classId: string }[];
};

type ClassOption = { id: string; name: string; level: string };

type StaffItem = {
  id: string;
  staffNo: string;
  user: { firstName: string; lastName: string };
};

interface Props {
  subjects: SubjectItem[];
  classes: ClassOption[];
  staff: StaffItem[];
  userRole: string;
  noteMap?: Record<string, string[]>;
}

function classLevel(name: string): Tab {
  const n = name.trim().toLowerCase();
  if (/^(jss|junior)/.test(n)) return "JUNIOR";
  if (/^(sss?\s*\d|senior)/.test(n)) return "SENIOR";
  return "LOWER";
}

function teacherName(t: AssignmentItem["teacher"]) {
  return t ? `${t.user.lastName} ${t.user.firstName}` : "";
}

const tabs: { key: Tab; label: string; description: string; short: string }[] = [
  { key: "LOWER", label: "Lower Classes", description: "Creche to Primary 6", short: "Early years & primary" },
  { key: "JUNIOR", label: "Junior Secondary", description: "JSS 1–3", short: "Junior secondary" },
  { key: "SENIOR", label: "Senior Secondary", description: "SSS 1–3", short: "Senior secondary" },
];

export function SubjectsClient({ subjects: initial, classes, staff, userRole, noteMap = {} }: Props) {
  const [isPending, startTransition] = useTransition();
  const [tab, setTab] = useState<Tab>("LOWER");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SubjectItem | null>(null);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const canManage = ["ADMIN", "MANAGER"].includes(userRole);

  const q = search.trim().toLowerCase();
  const sectionSubjects = useMemo(() => initial.filter((s) => {
    const examClassIds = new Set(s.examQuestions.map((item) => item.classId));
    return s.examQuestions.length > 0 && s.classes.some(
      (a) => examClassIds.has(a.classId) && classLevel(a.class.name) === tab
    );
  }), [initial, tab]);

  const visible = sectionSubjects.filter((s) =>
    s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
  );

  function assignmentsFor(s: SubjectItem) {
    const examClassIds = new Set(s.examQuestions.map((item) => item.classId));
    return s.classes.filter(
      (a) => examClassIds.has(a.classId) && classLevel(a.class.name) === tab
    );
  }

  function classesFor(s: SubjectItem) {
    const taken = new Set(s.classes.map((a) => a.classId));
    return classes.filter((c) => !taken.has(c.id) && classLevel(c.name) === tab);
  }

  const sectionAssignments = sectionSubjects.flatMap(assignmentsFor);
  const assignedClassCount = sectionAssignments.length;
  const teacherCount = sectionAssignments.filter((a) => Boolean(a.teacherId)).length;
  const withoutTeacher = assignedClassCount - teacherCount;
  const tabCounts = tabs.map((item) => {
    const examCount = initial.filter((s) => {
      const examClassIds = new Set(s.examQuestions.map((entry) => entry.classId));
      return s.examQuestions.length > 0 && s.classes.some(
        (a) => examClassIds.has(a.classId) && classLevel(a.class.name) === item.key
      );
    }).length;
    return { ...item, count: examCount };
  });

  function notify(text: string, error = false) {
    setMessage(text);
    setMessageError(error);
  }

  function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      name: fd.get("name") as string,
      code: fd.get("code") as string,
      level: fd.get("level") as Level,
    };
    startTransition(async () => {
      try {
        if (editing) {
          await updateSubject(editing.id, payload);
          setEditing(null);
          notify("Subject details updated successfully.");
        } else {
          await createSubject(payload);
          setShowForm(false);
          notify("New subject created successfully.");
        }
      } catch (err: any) {
        notify(err.message || "Unable to save subject.", true);
      }
    });
  }

  function handleDelete(s: SubjectItem) {
    if (!confirm(`Delete subject "${s.name}"? This cannot be undone.`)) return;
    startTransition(async () => {
      try {
        await deleteSubject(s.id);
        notify("Subject deleted.");
      } catch (err: any) {
        notify(err.message || "Unable to delete subject.", true);
      }
    });
  }

  function handleAssign(e: React.FormEvent<HTMLFormElement>, subjectId: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const classId = fd.get("classId") as string;
    if (!classId) {
      notify("Choose a class before assigning this subject.", true);
      return;
    }
    startTransition(async () => {
      try {
        await assignSubjectToClass({
          subjectId,
          classId,
          teacherId: (fd.get("teacherId") as string) || undefined,
        });
        form.reset();
        notify("Subject assigned to class.");
      } catch (err: any) {
        notify(err.message || "Unable to assign subject.", true);
      }
    });
  }

  function handleTeacherChange(assignmentId: string, teacherId: string) {
    startTransition(async () => {
      try {
        await updateAssignmentTeacher(assignmentId, teacherId || null);
        notify("Class teacher assignment updated.");
      } catch (err: any) {
        notify(err.message || "Unable to update teacher.", true);
      }
    });
  }

  function handleRemove(a: AssignmentItem, subjectName: string) {
    if (!confirm(`Remove ${subjectName} from ${a.class.name}?`)) return;
    startTransition(async () => {
      try {
        await removeAssignment(a.id);
        notify("Subject removed from class.");
      } catch (err: any) {
        notify(err.message || "Unable to remove assignment.", true);
      }
    });
  }

  const defaultLevel: Level = tab === "JUNIOR" ? "JUNIOR" : tab === "SENIOR" ? "SENIOR" : "BOTH";

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[24px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-1/4 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-amber-200">
              <BookOpen className="h-3.5 w-3.5" /> ACADEMIC MANAGEMENT
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Subjects Management</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/80">
              Organise the subjects taught across Glory Schools, manage class assignments and keep teacher responsibilities clear.
            </p>
          </div>
          {canManage && (
            <Button
              className="shrink-0 bg-amber-400 text-slate-950 hover:bg-amber-300"
              onClick={() => { setShowForm(!showForm); setEditing(null); }}
            >
              <Plus className="mr-2 h-4 w-4" /> Add subject
            </Button>
          )}
        </div>
      </section>

      {message && (
        <div className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${messageError ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
          <div className="flex items-center gap-2">
            {messageError ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {message}
          </div>
          <button aria-label="Dismiss message" className="rounded p-1 hover:bg-black/5" onClick={() => setMessage("")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-indigo-50 p-3 text-indigo-700"><BookOpen className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active subjects</p><p className="text-2xl font-bold text-slate-900">{sectionSubjects.length}</p><p className="text-xs text-muted-foreground">With exam questions in this section</p></div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><Layers3 className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Class assignments</p><p className="text-2xl font-bold text-slate-900">{assignedClassCount}</p><p className="text-xs text-muted-foreground">Subject-to-class links</p></div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><Users className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Teachers assigned</p><p className="text-2xl font-bold text-slate-900">{teacherCount}</p><p className="text-xs text-muted-foreground">Across listed class assignments</p></div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-xl bg-amber-50 p-3 text-amber-700"><GraduationCap className="h-5 w-5" /></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Teacher needed</p><p className="text-2xl font-bold text-slate-900">{withoutTeacher}</p><p className="text-xs text-muted-foreground">Assignments without a teacher</p></div>
          </CardContent>
        </Card>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold text-slate-900">Academic sections</h2><p className="text-xs text-muted-foreground">Choose the school level to view its subjects.</p></div>
          <span className="text-xs text-muted-foreground">{visible.length} matching subject{visible.length === 1 ? "" : "s"}</span>
        </div>
        <div className="grid gap-2 md:grid-cols-3">
          {tabCounts.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`rounded-xl border p-3 text-left transition ${tab === item.key ? "border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-sm font-semibold ${tab === item.key ? "text-indigo-950" : "text-slate-800"}`}>{item.label}</span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tab === item.key ? "bg-indigo-900 text-white" : "bg-slate-100 text-slate-600"}`}>{item.count}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
            </button>
          ))}
        </div>
      </div>

      {(showForm || editing) && canManage && (
        <Card className="border-indigo-200 shadow-sm">
          <CardHeader className="border-b bg-slate-50/80">
            <CardTitle className="text-base">{editing ? `Edit subject: ${editing.name}` : "Create a new subject"}</CardTitle>
            <p className="text-sm text-muted-foreground">Enter the subject details below. The existing subject classification is retained.</p>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <form key={editing?.id ?? "new"} onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5"><Label>Subject name</Label><Input name="name" required defaultValue={editing?.name ?? ""} placeholder="e.g. Yoruba" /></div>
              <div className="space-y-1.5"><Label>Subject code</Label><Input name="code" required defaultValue={editing?.code ?? ""} placeholder="e.g. YOR-S" /></div>
              <div className="space-y-1.5"><Label>Classification</Label><select name="level" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" defaultValue={editing?.level ?? defaultLevel}><option value="JUNIOR">Junior</option><option value="SENIOR">Senior</option><option value="BOTH">Shared / general subject record</option></select></div>
              <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
                <Button type="submit" disabled={isPending}>{isPending ? "Saving..." : editing ? "Save changes" : "Create subject"}</Button>
                <Button type="button" variant="outline" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="text-lg font-bold text-slate-900">{tabs.find((item) => item.key === tab)?.label} subjects</h2><p className="text-sm text-muted-foreground">Subject register, assigned classes and teaching staff.</p></div>
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search name or subject code..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {visible.map((s) => {
          const assigned = assignmentsFor(s);
          const available = classesFor(s);
          const staffed = assigned.filter((a) => Boolean(a.teacherId)).length;
          const notedClasses = noteMap[s.id] ?? [];
          const noted = assigned.filter((a) => notedClasses.includes(a.classId) || notedClasses.includes("*")).length;
          return (
            <Card key={s.id} className="overflow-hidden border-slate-200 shadow-sm transition hover:shadow-md">
              <CardHeader className="border-b bg-gradient-to-r from-slate-50 to-white p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="rounded-xl bg-indigo-100 p-2.5 text-indigo-800"><BookOpen className="h-5 w-5" /></div>
                    <div className="min-w-0"><CardTitle className="truncate text-base text-slate-900">{s.name}</CardTitle><div className="mt-1 flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-slate-700">{s.code}</span><span className="text-xs text-muted-foreground">{assigned.length} class{assigned.length === 1 ? "" : "es"}</span></div></div>
                  </div>
                  {canManage && <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit ${s.name}`} onClick={() => { setEditing(s); setShowForm(false); }} disabled={isPending}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700" aria-label={`Delete ${s.name}`} onClick={() => handleDelete(s)} disabled={isPending}><Trash2 className="h-4 w-4" /></Button></div>}
                </div>
              </CardHeader>
              <CardContent className="space-y-4 p-4 sm:p-5">
                <Link href={`/dashboard/subjects/${s.id}`} className="group flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-3 transition hover:border-emerald-400 hover:shadow-sm">
                  <span className="flex items-center gap-3"><span className="rounded-lg bg-emerald-600 p-2 text-white"><FolderOpen className="h-4 w-4" /></span><span><span className="block text-sm font-bold text-emerald-950">E-notes & exam questions</span><span className={`block text-xs ${noted === assigned.length && assigned.length > 0 ? "text-emerald-800/80" : "font-medium text-amber-700"}`}>E-notes ready for {noted} of {assigned.length} class{assigned.length === 1 ? "" : "es"}</span></span></span>
                  <span className="text-lg text-emerald-500 transition group-hover:translate-x-0.5">→</span>
                </Link>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Classes</p><p className="mt-1 text-lg font-bold text-slate-900">{assigned.length}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Teachers assigned</p><p className="mt-1 text-lg font-bold text-slate-900">{staffed}<span className="ml-1 text-xs font-normal text-muted-foreground">/ {assigned.length}</span></p></div>
                </div>
                {assigned.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No class assignments yet.</p> : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between"><h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Class assignments</h3><span className="text-xs text-muted-foreground">{assigned.length} listed</span></div>
                    {assigned.map((a) => (
                      <div key={a.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2"><div className="rounded-lg bg-blue-50 p-2 text-blue-700"><GraduationCap className="h-4 w-4" /></div><div><p className="text-sm font-semibold text-slate-900">{a.class.name}</p><p className={`text-xs ${a.teacher ? "text-muted-foreground" : "font-medium text-amber-700"}`}>{a.teacher ? teacherName(a.teacher) : "Teacher not assigned"}</p></div></div>
                        {canManage ? <div className="flex items-center gap-2"><select aria-label={`Teacher for ${a.class.name}`} className="h-9 min-w-0 flex-1 rounded-md border bg-white px-2 text-xs sm:max-w-[190px]" value={a.teacherId || ""} onChange={(e) => handleTeacherChange(a.id, e.target.value)} disabled={isPending}><option value="">No teacher assigned</option>{staff.map((t) => <option key={t.id} value={t.id}>{t.user.lastName} {t.user.firstName}</option>)}</select><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-red-600 hover:bg-red-50" aria-label={`Remove ${s.name} from ${a.class.name}`} onClick={() => handleRemove(a, s.name)} disabled={isPending}><X className="h-4 w-4" /></Button></div> : <span className="text-xs text-muted-foreground">{a.teacher ? "Assigned" : "Pending"}</span>}
                      </div>
                    ))}
                  </div>
                )}
                {canManage && available.length > 0 && (
                  <form onSubmit={(e) => handleAssign(e, s.id)} className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/50 p-3">
                    <p className="mb-2 text-xs font-semibold text-indigo-950">Add this subject to a class</p>
                    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <select name="classId" defaultValue="" aria-label="Choose class" className="h-9 min-w-0 rounded-md border bg-white px-2 text-xs"><option value="">Choose class...</option>{available.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                      <select name="teacherId" defaultValue="" aria-label="Choose teacher" className="h-9 min-w-0 rounded-md border bg-white px-2 text-xs"><option value="">Choose teacher (optional)</option>{staff.map((t) => <option key={t.id} value={t.id}>{t.user.lastName} {t.user.firstName} ({t.staffNo})</option>)}</select>
                      <Button type="submit" size="sm" disabled={isPending}><Plus className="mr-1 h-3.5 w-3.5" /> Assign</Button>
                    </div>
                  </form>
                )}
                {canManage && available.length === 0 && <p className="text-xs text-muted-foreground">This subject is already assigned to all available classes in this section.</p>}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {visible.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500"><Search className="h-5 w-5" /></div>
          <h3 className="font-semibold text-slate-900">No subjects found</h3>
          <p className="mt-1 text-sm text-muted-foreground">{search ? "Try another subject name or code." : "There are no subjects with exam questions in this section yet."}</p>
          {canManage && !search && <Button className="mt-4" size="sm" onClick={() => { setShowForm(true); setEditing(null); }}><Plus className="mr-2 h-4 w-4" /> Add subject</Button>}
        </div>
      )}
    </div>
  );
}

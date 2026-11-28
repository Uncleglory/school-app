"use client";

import { useRef, useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { createStudent, updateStudent, deleteStudent, updateStudentPhoto } from "@/server/actions/students";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Camera, Plus, Search, Trash2, Sparkles, GraduationCap, Users, UserCheck, School, ArrowUpRight } from "lucide-react";

type Student = {
  id: string;
  admissionNo: string;
  firstName: string;
  lastName: string;
  otherName: string | null;
  gender: string;
  dateOfBirth: string;
  photoUrl?: string | null;
  address?: string | null;
  parentName?: string | null;
  parentPhone?: string | null;
  parentEmail?: string | null;
  status: string;
  class: { id: string; name: string } | null;
};

interface Props {
  students: Student[];
  classes: { id: string; name: string }[];
  userRole: string;
  initialClassId?: string;
}

export function StudentsClient({ students: initial, classes, userRole, initialClassId }: Props) {
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<Student | null>(null);
  const canManage = ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"].includes(userRole);
  const canSeeParentContact = ["ADMIN", "MANAGER"].includes(userRole);
  const [photoBusyId, setPhotoBusyId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoTargetId, setPhotoTargetId] = useState<string | null>(null);

  const sortedClasses = [...classes].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );

  const [classFilter, setClassFilter] = useState<string>(initialClassId ?? sortedClasses[0]?.id ?? "");

  const countFor = (id: string) =>
    initial.filter((s) => (id === "NONE" ? !s.class : s.class?.id === id)).length;

  const filtered = initial.filter((s) => {
    const inClass =
      classFilter === ""
        ? true
        : classFilter === "NONE"
        ? !s.class
        : s.class?.id === classFilter;
    const q = search.toLowerCase();
    const matches =
      s.firstName.toLowerCase().includes(q) ||
      s.lastName.toLowerCase().includes(q) ||
      s.admissionNo.toLowerCase().includes(q) ||
      (canSeeParentContact && (
        (s.parentName ?? "").toLowerCase().includes(q) ||
        (s.parentPhone ?? "").toLowerCase().includes(q)
      ));
    return (search ? matches : inClass) && (statusFilter === "ALL" || s.status === statusFilter);
  }).sort((a, b) =>
    `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
  );

  const currentLabel =
    classFilter === ""
      ? "All students"
      : classFilter === "NONE"
      ? "No class yet"
      : sortedClasses.find((c) => c.id === classFilter)?.name ?? "";
  const activeCount = initial.filter((s) => s.status === "ACTIVE").length;
  const classAssignedCount = initial.filter((s) => s.class).length;
  const classCoverage = initial.length ? Math.round((classAssignedCount / initial.length) * 100) : 0;

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await createStudent({
          firstName: fd.get("firstName") as string,
          lastName: fd.get("lastName") as string,
          otherName: (fd.get("otherName") as string) || undefined,
          gender: fd.get("gender") as any,
          dateOfBirth: fd.get("dateOfBirth") as string,
          address: (fd.get("address") as string) || undefined,
          classId: (fd.get("classId") as string) || undefined,
          parentName: (fd.get("parentName") as string) || undefined,
          parentPhone: (fd.get("parentPhone") as string) || undefined,
          parentEmail: (fd.get("parentEmail") as string) || undefined,
        });
        setShowForm(false);
        setMessage("Student created successfully");
      } catch (err: any) {
        setMessage(err.message || "Failed");
      }
    });
  }

  function handleEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const fd = new FormData(e.currentTarget);
    const firstName = ((fd.get("firstName") as string) || "").trim();
    const lastName = ((fd.get("lastName") as string) || "").trim();
    const otherName = ((fd.get("otherName") as string) || "").trim();
    const gender = fd.get("gender") as string;
    const dateOfBirth = fd.get("dateOfBirth") as string;
    const address = ((fd.get("address") as string) || "").trim();
    const parentName = ((fd.get("parentName") as string) || "").trim();
    const parentPhone = ((fd.get("parentPhone") as string) || "").trim();
    const parentEmail = ((fd.get("parentEmail") as string) || "").trim();

    if (!firstName || !lastName) {
      setMessage("First name and last name cannot be empty");
      return;
    }

    const changes: Parameters<typeof updateStudent>[1] = {};
    if (firstName !== editing.firstName) changes.firstName = firstName;
    if (lastName !== editing.lastName) changes.lastName = lastName;
    if (otherName !== (editing.otherName ?? "")) changes.otherName = otherName;
    if (gender !== editing.gender) changes.gender = gender as any;
    if (dateOfBirth && dateOfBirth !== editing.dateOfBirth.slice(0, 10)) {
      changes.dateOfBirth = dateOfBirth;
    }
    if (address !== (editing.address ?? "")) changes.address = address;
    if (parentName !== (editing.parentName ?? "")) changes.parentName = parentName;
    if (parentPhone !== (editing.parentPhone ?? "")) changes.parentPhone = parentPhone;
    if (parentEmail !== (editing.parentEmail ?? "")) changes.parentEmail = parentEmail;

    if (Object.keys(changes).length === 0) {
      setEditing(null);
      setMessage("No changes to save");
      return;
    }

    startTransition(async () => {
      try {
        await updateStudent(editing.id, changes);
        setEditing(null);
        setMessage("Student updated");
      } catch (err: any) {
        setMessage(err.message || "Failed to update student");
      }
    });
  }

  function handleStatusChange(id: string, status: string) {
    startTransition(async () => {
      await updateStudent(id, { status: status as any });
      setMessage("Status updated");
    });
  }

  function handleDelete(id: string) {
    if (!confirm("Delete this student permanently?")) return;
    startTransition(async () => {
      try {
        await deleteStudent(id);
        setMessage("Student deleted");
      } catch (err: any) {
        setMessage(err.message);
      }
    });
  }

  function pickPhoto(studentId: string) {
    setPhotoTargetId(studentId);
    photoInputRef.current?.click();
  }

  // Shrinks a phone photo to ~600px JPEG (about 50-80 KB) before it is uploaded,
  // so photos for hundreds of students use only a few MB of storage.
  async function shrinkPhoto(file: File): Promise<File> {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const max = 600;
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const w = Math.round(bitmap.width * scale);
      const h = Math.round(bitmap.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
      const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.82));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    } catch {
      return file;
    }
  }

  // Admin tool: shrink photos already saved at full size. Safe order: upload the
  // small copy first, then save it (which deletes the big original). Stops on the
  // first failure so no photo is ever lost; just press it again to continue.
  const [shrinkMsg, setShrinkMsg] = useState("");
  const [shrinking, setShrinking] = useState(false);
  async function shrinkAllPhotos() {
    const list = initial.filter((x) => x.photoUrl);
    if (!confirm(`Shrink all saved student photos (${list.length} students) to save storage? Photos that are already small are skipped.`)) return;
    setShrinking(true);
    let done = 0, skipped = 0, savedBytes = 0;
    try {
      for (let i = 0; i < list.length; i++) {
        const st = list[i];
        setShrinkMsg(`Working… ${i + 1} of ${list.length} (shrunk ${done}, skipped ${skipped})`);
        const head = await fetch(st.photoUrl!, { method: "HEAD" });
        const size = Number(head.headers.get("content-length") || 0);
        if (size && size < 250 * 1024) { skipped++; continue; }
        const original = await (await fetch(st.photoUrl!)).blob();
        const small = await shrinkPhoto(new File([original], "photo.jpg", { type: original.type || "image/jpeg" }));
        if (small.size >= original.size) { skipped++; continue; }
        const blob = await upload(`student-photos/${st.id}-${Date.now()}.jpg`, small, {
          access: "public",
          handleUploadUrl: "/api/upload",
          multipart: false,
        });
        await updateStudentPhoto(st.id, blob.url);
        done++;
        savedBytes += original.size - small.size;
      }
      setShrinkMsg(`Finished. Shrunk ${done} photos, skipped ${skipped}. Freed about ${(savedBytes / 1048576).toFixed(0)} MB.`);
    } catch (err: any) {
      setShrinkMsg(`Stopped after shrinking ${done} photos: ${err?.message || "error"}. No photo was lost. Free some space or press the button again to continue.`);
    } finally {
      setShrinking(false);
    }
  }

  async function onPhotoChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const studentId = photoTargetId;
    e.target.value = "";
    if (!file || !studentId) return;
    if (!file.type.startsWith("image/")) {
      setMessage("Please choose a photo (JPG, PNG, or similar).");
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      setMessage("Photo is too large. Please use a file under 30 MB.");
      return;
    }
    setPhotoBusyId(studentId);
    setMessage("");
    try {
      const small = await shrinkPhoto(file);
      const blob = await upload(`student-photos/${studentId}-${small.name}`, small, {
        access: "public",
        handleUploadUrl: "/api/upload",
        multipart: false,
      });
      await updateStudentPhoto(studentId, blob.url);
      setMessage("Photo saved. It will show on Student ID Cards.");
    } catch (err: any) {
      setMessage(err?.message || "Could not upload the photo. Try again.");
    } finally {
      setPhotoBusyId(null);
      setPhotoTargetId(null);
    }
  }

  function clearPhoto(studentId: string) {
    if (!confirm("Remove this student's photo from ID cards?")) return;
    setPhotoBusyId(studentId);
    startTransition(async () => {
      try {
        await updateStudentPhoto(studentId, null);
        setMessage("Photo removed.");
      } catch (err: any) {
        setMessage(err?.message || "Could not remove photo.");
      } finally {
        setPhotoBusyId(null);
      }
    });
  }

  const statusColor: Record<string, string> = {
    ACTIVE: "bg-emerald-100 text-emerald-800",
    GRADUATED: "bg-blue-100 text-blue-800",
    TRANSFERRED: "bg-amber-100 text-amber-800",
    SUSPENDED: "bg-red-100 text-red-800",
    WITHDRAWN: "bg-slate-100 text-slate-800",
  };

  return (
    <div className="space-y-6">
      <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 right-1/4 h-48 w-48 rounded-full bg-blue-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> GLORY SCHOOLS · STUDENT MANAGEMENT
            </div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Every student, clearly organised.</h2>
            <p className="mt-2 text-sm leading-6 text-blue-100/80">Manage admissions, class placement, student profiles and learner status from one simple register.</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <div className="rounded-xl bg-amber-400/15 p-2.5 text-amber-300"><GraduationCap className="h-6 w-6" /></div>
            <div><p className="text-2xl font-bold tabular-nums">{initial.length.toLocaleString()}</p><p className="text-xs text-blue-100/75">Student records</p></div>
          </div>
        </div>
      </section>
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="overflow-hidden rounded-2xl border-blue-100 bg-gradient-to-br from-blue-50 to-white shadow-sm dark:from-blue-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-blue-800/70 dark:text-blue-300">All students</span><span className="rounded-xl bg-blue-100 p-2 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"><Users className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-blue-950 dark:text-blue-100">{initial.length.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">Records in the register</p></CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-emerald-100 bg-gradient-to-br from-emerald-50 to-white shadow-sm dark:from-emerald-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-emerald-800/70 dark:text-emerald-300">Active</span><span className="rounded-xl bg-emerald-100 p-2 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"><UserCheck className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-emerald-800 dark:text-emerald-300">{activeCount.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">Currently enrolled</p></CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-violet-100 bg-gradient-to-br from-violet-50 to-white shadow-sm dark:from-violet-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-violet-800/70 dark:text-violet-300">Classes</span><span className="rounded-xl bg-violet-100 p-2 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300"><School className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-violet-800 dark:text-violet-300">{sortedClasses.length.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">Available class groups</p></CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-amber-100 bg-gradient-to-br from-amber-50 to-white shadow-sm dark:from-amber-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-amber-800/70 dark:text-amber-300">Class placement</span><span className="rounded-xl bg-amber-100 p-2 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"><ArrowUpRight className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-amber-800 dark:text-amber-300">{classCoverage}%</p><p className="mt-1 text-xs text-muted-foreground">{classAssignedCount} assigned · {initial.length - classAssignedCount} unassigned</p></CardContent>
        </Card>
      </section>
      {message && (
        <div className="rounded-md bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm text-emerald-800">
          {message}
          <button className="ml-3 underline" onClick={() => setMessage("")}>dismiss</button>
        </div>
      )}

      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onPhotoChosen}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={canSeeParentContact ? "Search name, admission no, parent..." : "Search name or admission no..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        {userRole === "ADMIN" && (
          <Button size="sm" variant="outline" disabled={shrinking} onClick={shrinkAllPhotos}>
            {shrinking ? "Shrinking…" : "Shrink photos"}
          </Button>
        )}
        {canManage && (
          <Button size="sm" onClick={() => setShowForm(!showForm)}>
            <Plus className="h-4 w-4 mr-1.5" /> Add Student
          </Button>
        )}
      </div>

      <Card className="rounded-2xl shadow-sm">
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-semibold tracking-tight">Browse by class</h3><p className="text-xs text-muted-foreground">Choose a class to narrow the student register.</p></div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-200">{filtered.length} shown</span>
          </div>
          <div className="flex flex-wrap gap-2">
        {sortedClasses.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setClassFilter(c.id)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium",
              classFilter === c.id
                ? "bg-primary text-primary-foreground border-primary"
                : "hover:bg-muted"
            )}
          >
            {c.name} ({countFor(c.id)})
          </button>
        ))}
        {countFor("NONE") > 0 && (
          <button
            type="button"
            onClick={() => setClassFilter("NONE")}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium",
              classFilter === "NONE"
                ? "bg-primary text-primary-foreground border-primary"
                : "hover:bg-muted"
            )}
          >
            No class ({countFor("NONE")})
          </button>
        )}
        <button
          type="button"
          onClick={() => setClassFilter("")}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium",
            classFilter === ""
              ? "bg-primary text-primary-foreground border-primary"
              : "hover:bg-muted"
          )}
        >
          All ({initial.length})
        </button>
          </div>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        {["ALL", "ACTIVE", "SUSPENDED", "TRANSFERRED", "GRADUATED", "WITHDRAWN"].map((st) => (
          <button key={st} type="button" onClick={() => setStatusFilter(st)} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", statusFilter === st ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted")}>
            {st === "ALL" ? "All statuses" : st} ({initial.filter((s) => st === "ALL" || s.status === st).length})
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {search
          ? `Search results across all classes: ${filtered.length}`
          : `${currentLabel}: ${filtered.length} student${filtered.length === 1 ? "" : "s"}`}
      </p>

      {shrinkMsg && <p className="text-sm text-muted-foreground">{shrinkMsg}</p>}

      {showForm && canManage && (
        <Card>
          <CardHeader><CardTitle className="text-base">New Student</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Admission No</Label>
                <Input disabled value="Assigned automatically" readOnly />
              </div>
              <div className="space-y-1.5">
                <Label>First Name</Label>
                <Input name="firstName" required />
              </div>
              <div className="space-y-1.5">
                <Label>Last Name</Label>
                <Input name="lastName" required />
              </div>
              <div className="space-y-1.5">
                <Label>Other Name</Label>
                <Input name="otherName" />
              </div>
              <div className="space-y-1.5">
                <Label>Gender</Label>
                <select name="gender" required className="flex h-9 w-full rounded-md border px-3 text-sm">
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Date of Birth</Label>
                <Input name="dateOfBirth" type="date" required />
              </div>
              <div className="space-y-1.5">
                <Label>Class</Label>
                <select
                  name="classId"
                  defaultValue={classFilter !== "" && classFilter !== "NONE" ? classFilter : ""}
                  className="flex h-9 w-full rounded-md border px-3 text-sm"
                >
                  <option value="">Unassigned</option>
                  {sortedClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Address</Label>
                <Input name="address" />
              </div>
              <div className="space-y-1.5">
                <Label>Parent Name</Label>
                <Input name="parentName" placeholder="Mr / Mrs ..." />
              </div>
              <div className="space-y-1.5">
                <Label>Parent Phone</Label>
                <Input name="parentPhone" type="tel" inputMode="tel" placeholder="08012345678" />
              </div>
              <div className="space-y-1.5">
                <Label>Parent Email</Label>
                <Input name="parentEmail" type="email" placeholder="optional" />
              </div>
              <p className="sm:col-span-2 lg:col-span-3 text-xs text-muted-foreground">
                The parent is alerted automatically when this student is marked absent or late.
              </p>
              <div className="sm:col-span-2 lg:col-span-3 flex gap-2">
                <Button type="submit" disabled={isPending}>Save</Button>
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {editing && canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Edit Student <span className="font-mono text-xs text-muted-foreground">({editing.admissionNo})</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form key={editing.id} onSubmit={handleEdit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label>First Name</Label>
                <Input name="firstName" required defaultValue={editing.firstName.trim()} />
              </div>
              <div className="space-y-1.5">
                <Label>Last Name</Label>
                <Input name="lastName" required defaultValue={editing.lastName.trim()} />
              </div>
              <div className="space-y-1.5">
                <Label>Other Name</Label>
                <Input name="otherName" defaultValue={(editing.otherName ?? "").trim()} />
              </div>
              <div className="space-y-1.5">
                <Label>Gender</Label>
                <select name="gender" defaultValue={editing.gender} className="flex h-9 w-full rounded-md border px-3 text-sm">
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Date of Birth</Label>
                <Input name="dateOfBirth" type="date" defaultValue={editing.dateOfBirth.slice(0, 10)} />
              </div>
              <div className="space-y-1.5">
                <Label>Address</Label>
                <Input name="address" defaultValue={editing.address ?? ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Parent Name</Label>
                <Input name="parentName" defaultValue={editing.parentName ?? ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Parent Phone</Label>
                <Input name="parentPhone" type="tel" inputMode="tel" placeholder="08012345678" defaultValue={editing.parentPhone ?? ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Parent Email</Label>
                <Input name="parentEmail" type="email" placeholder="optional" defaultValue={editing.parentEmail ?? ""} />
              </div>
              <p className="sm:col-span-2 lg:col-span-3 text-xs text-muted-foreground">
                The parent is alerted automatically when this student is marked absent or late.
              </p>
              <div className="sm:col-span-2 lg:col-span-3 flex gap-2">
                <Button type="submit" disabled={isPending}>Save changes</Button>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="flex flex-col gap-2 border-b bg-slate-50/80 px-4 py-4 dark:bg-slate-900/40 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div><h3 className="font-bold tracking-tight">Student register</h3><p className="text-xs text-muted-foreground">Student identity, class placement and enrolment status.</p></div>
          <span className="text-xs font-medium text-muted-foreground">{filtered.length} student{filtered.length === 1 ? "" : "s"} in this view</span>
        </div>
        <CardContent className="p-3 sm:p-4">
          <div className="space-y-3 md:hidden">
            {filtered.map((s) => (
              <article key={s.id} className="rounded-xl border bg-card p-3 shadow-sm">
                <div className="flex items-start gap-3">
                  {s.photoUrl ? (
                    <img src={s.photoUrl} alt="" className="h-16 w-14 shrink-0 rounded-lg border bg-muted object-cover" />
                  ) : (
                    <div className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg border bg-muted text-xs text-muted-foreground">No photo</div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold leading-tight">{s.lastName} {s.firstName} {s.otherName || ""}</h4>
                      <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold", statusColor[s.status])}>{s.status}</span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">{s.admissionNo}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{s.class?.name || "No class assigned"} · <span className="capitalize">{s.gender.toLowerCase()}</span></p>
                  </div>
                </div>
                {canSeeParentContact && (
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2 text-xs">
                    <div><p className="text-muted-foreground">Parent</p><p className="font-medium">{s.parentName || "—"}</p></div>
                    <div><p className="text-muted-foreground">Parent phone</p><p className="font-mono font-medium">{s.parentPhone || "—"}</p></div>
                  </div>
                )}
                {canManage && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                    <Button size="sm" variant="outline" className="h-8" onClick={() => { setEditing(s); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit profile</Button>
                    <Button type="button" size="sm" variant="outline" className="h-8" disabled={photoBusyId === s.id} onClick={() => pickPhoto(s.id)}>
                      <Camera className="mr-1.5 h-3.5 w-3.5" /> {s.photoUrl ? "Change photo" : "Add photo"}
                    </Button>
                    {s.photoUrl && <Button type="button" size="sm" variant="ghost" className="h-8 text-red-600" disabled={photoBusyId === s.id} onClick={() => clearPhoto(s.id)}>Remove photo</Button>}
                    <select aria-label={`Change status for ${s.firstName} ${s.lastName}`} className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs" value={s.status} onChange={(e) => handleStatusChange(s.id, e.target.value)} disabled={isPending}>
                      {["ACTIVE", "SUSPENDED", "TRANSFERRED", "GRADUATED", "WITHDRAWN"].map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                    {userRole === "ADMIN" && <Button size="sm" variant="ghost" className="h-8 text-red-600" onClick={() => handleDelete(s.id)}>Delete</Button>}
                  </div>
                )}
                {photoBusyId === s.id && <p className="mt-2 text-xs text-muted-foreground">Saving photo…</p>}
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="pb-2 font-medium">Photo</th>
                  <th className="pb-2 font-medium">Adm No</th>
                  <th className="pb-2 font-medium">Name</th>
                  <th className="pb-2 font-medium">Class</th>
                  <th className="pb-2 font-medium">Gender</th>
                  {canSeeParentContact && <><th className="pb-2 font-medium">Parent</th><th className="pb-2 font-medium">Parent Phone</th></>}
                  <th className="pb-2 font-medium">Status</th>
                  {canManage && <th className="pb-2 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2">
                      <div className="flex items-center gap-1">
                        {s.photoUrl ? <img src={s.photoUrl} alt="" className="h-10 w-9 rounded border bg-muted object-cover" /> : <div className="flex h-10 w-9 items-center justify-center rounded border bg-muted text-[9px] text-muted-foreground">—</div>}
                        {canManage && <div className="flex flex-col gap-0.5">
                          <Button type="button" size="sm" variant="outline" className="h-6 px-1.5" disabled={photoBusyId === s.id} onClick={() => pickPhoto(s.id)} title="Add or change photo"><Camera className="h-3.5 w-3.5" /></Button>
                          {s.photoUrl && <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-red-600" disabled={photoBusyId === s.id} onClick={() => clearPhoto(s.id)} title="Remove photo"><Trash2 className="h-3 w-3" /></Button>}
                        </div>}
                      </div>
                      {photoBusyId === s.id && <span className="text-[10px] text-muted-foreground">Saving…</span>}
                    </td>
                    <td className="py-3 font-mono text-xs">{s.admissionNo}</td>
                    <td className="py-3 font-medium">{s.lastName} {s.firstName}</td>
                    <td className="py-3 text-muted-foreground">{s.class?.name || "—"}</td>
                    <td className="py-3 capitalize">{s.gender.toLowerCase()}</td>
                    {canSeeParentContact && <><td className="py-3 text-muted-foreground">{s.parentName || "—"}</td><td className="py-3 font-mono text-xs">{s.parentPhone || "—"}</td></>}
                    <td className="py-3"><span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", statusColor[s.status])}>{s.status}</span></td>
                    {canManage && <td className="py-3 text-right space-x-1">
                      <Button size="sm" variant="outline" className="h-7" onClick={() => { setEditing(s); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</Button>
                      <select aria-label={`Change status for ${s.firstName} ${s.lastName}`} className="h-7 rounded border bg-background px-1 text-xs" value={s.status} onChange={(e) => handleStatusChange(s.id, e.target.value)} disabled={isPending}>
                        {["ACTIVE", "SUSPENDED", "TRANSFERRED", "GRADUATED", "WITHDRAWN"].map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                      {userRole === "ADMIN" && <Button size="sm" variant="ghost" className="h-7 text-red-600" onClick={() => handleDelete(s.id)}>Delete</Button>}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No students found.</p>}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { createStaff, updateStaff } from "@/server/actions/staff";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Pencil, Plus, Search, Users, UserCheck, GraduationCap, BriefcaseBusiness, Sparkles } from "lucide-react";

type StaffMember = {
  id: string;
  staffNo: string;
  department: string | null;
  position: string | null;
  hireDate: string;
  isTeaching: boolean;
  user: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    isActive: boolean;
    role: string;
  };
  formClasses: { name: string }[];
};

export function StaffClient({ staff, userRole }: { staff: StaffMember[]; userRole: string }) {
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [staffTypeFilter, setStaffTypeFilter] = useState("ALL");
  const activeCount = staff.filter((s) => s.user.isActive).length;
  const teachingCount = staff.filter((s) => s.isTeaching).length;
  const supportCount = staff.length - teachingCount;
  const filteredStaff = staff.filter((s) => {
    const q = search.trim().toLowerCase();
    if (accountFilter === "ACTIVE" && !s.user.isActive) return false;
    if (accountFilter === "INACTIVE" && s.user.isActive) return false;
    if (staffTypeFilter === "TEACHING" && !s.isTeaching) return false;
    if (staffTypeFilter === "SUPPORT" && s.isTeaching) return false;
    if (!q) return true;
    return [
      s.staffNo,
      s.user.firstName,
      s.user.lastName,
      s.user.email,
      s.user.phone ?? "",
      s.department ?? "",
      s.position ?? "",
      s.user.role,
    ].some((value) => value.toLowerCase().includes(q));
  });
  const hasActiveFilters = Boolean(search.trim()) || accountFilter !== "ALL" || staffTypeFilter !== "ALL";
  function clearFilters() {
    setSearch("");
    setAccountFilter("ALL");
    setStaffTypeFilter("ALL");
  }

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await createStaff({
          email: fd.get("email") as string,
          firstName: fd.get("firstName") as string,
          lastName: fd.get("lastName") as string,
          phone: (fd.get("phone") as string) || undefined,
          staffNo: fd.get("staffNo") as string,
          department: (fd.get("department") as string) || undefined,
          position: (fd.get("position") as string) || undefined,
          hireDate: fd.get("hireDate") as string,
          isTeaching: fd.get("role") === "TEACHER",
          role: (fd.get("role") as "TEACHER" | "STAFF" | "LIBRARIAN" | "ACCOUNTANT") || "STAFF",
          password: (fd.get("password") as string) || "password123",
        });
        setShowForm(false);
        setMessage(
          "Staff saved. A login was created automatically. They can sign in with this email and password."
        );
      } catch (err: unknown) {
        setMessage(err instanceof Error ? err.message : "Failed");
      }
    });
  }

  function handleUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await updateStaff(editing.id, {
          firstName: fd.get("firstName") as string,
          lastName: fd.get("lastName") as string,
          phone: (fd.get("phone") as string) || "",
          department: (fd.get("department") as string) || "",
          position: (fd.get("position") as string) || "",
        });
        setEditing(null);
        setMessage("Staff details updated.");
      } catch (err: unknown) {
        setMessage(err instanceof Error ? err.message : "Failed");
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 right-1/4 h-48 w-48 rounded-full bg-blue-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> GLORY SCHOOLS · PEOPLE & STAFF
            </div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">The people behind every success.</h2>
            <p className="mt-2 text-sm leading-6 text-blue-100/80">A clear view of your teaching and support team, staff records and account status.</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <div className="rounded-xl bg-amber-400/15 p-2.5 text-amber-300"><Users className="h-6 w-6" /></div>
            <div><p className="text-2xl font-bold tabular-nums">{staff.length.toLocaleString()}</p><p className="text-xs text-blue-100/75">Staff records</p></div>
          </div>
        </div>
      </section>
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="overflow-hidden rounded-2xl border-blue-100 bg-gradient-to-br from-blue-50 to-white shadow-sm dark:from-blue-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-blue-800/70 dark:text-blue-300">Total staff</span><span className="rounded-xl bg-blue-100 p-2 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"><Users className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-blue-950 dark:text-blue-100">{staff.length.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">All registered personnel</p></CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-emerald-100 bg-gradient-to-br from-emerald-50 to-white shadow-sm dark:from-emerald-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-emerald-800/70 dark:text-emerald-300">Active accounts</span><span className="rounded-xl bg-emerald-100 p-2 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"><UserCheck className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-emerald-800 dark:text-emerald-300">{activeCount.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">Enabled staff logins</p></CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-violet-100 bg-gradient-to-br from-violet-50 to-white shadow-sm dark:from-violet-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-violet-800/70 dark:text-violet-300">Teaching team</span><span className="rounded-xl bg-violet-100 p-2 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300"><GraduationCap className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-violet-800 dark:text-violet-300">{teachingCount.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">Teaching personnel</p></CardContent>
        </Card>
        <Card className="overflow-hidden rounded-2xl border-amber-100 bg-gradient-to-br from-amber-50 to-white shadow-sm dark:from-amber-950/30 dark:to-card">
          <CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-amber-800/70 dark:text-amber-300">Support team</span><span className="rounded-xl bg-amber-100 p-2 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"><BriefcaseBusiness className="h-4 w-4" /></span></div><p className="mt-3 text-3xl font-bold tabular-nums text-amber-800 dark:text-amber-300">{supportCount.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">Administrative and support</p></CardContent>
        </Card>
      </section>
      {message && (
        <div className="rounded-md border border-gold/40 bg-gold/10 px-4 py-2 text-sm text-navy">
          {message}
          <button className="ml-3 underline" onClick={() => setMessage("")}>
            dismiss
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex flex-col gap-2 sm:flex-row"><select aria-label="Filter account status" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className="h-11 rounded-xl border border-input bg-background px-3 text-sm"><option value="ALL">All account statuses</option><option value="ACTIVE">Active accounts</option><option value="INACTIVE">Inactive accounts</option></select><select aria-label="Filter staff category" value={staffTypeFilter} onChange={(e) => setStaffTypeFilter(e.target.value)} className="h-11 rounded-xl border border-input bg-background px-3 text-sm"><option value="ALL">All staff</option><option value="TEACHING">Teaching team</option><option value="SUPPORT">Support team</option></select></div>{hasActiveFilters && <Button type="button" size="sm" variant="ghost" className="self-start sm:self-auto" onClick={clearFilters}>Clear filters</Button>}</div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-lg flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search staff name, staff number, role, department or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 rounded-xl pl-9"
          />
        </div>
        <Button size="sm" className="h-11 rounded-xl px-5" onClick={() => { setShowForm(!showForm); setEditing(null); }}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Staff
        </Button>
      </div>

      {showForm && (
        <Card className="gold-card">
          <CardHeader>
            <CardTitle className="text-base">New Staff Member</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Staff No</Label>
                <Input name="staffNo" required placeholder="TCH-002" />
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
                <Label>Email</Label>
                <Input name="email" type="email" required />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input name="phone" />
              </div>
              <div className="space-y-1.5">
                <Label>Password (optional)</Label>
                <Input name="password" type="password" placeholder="password123" />
              </div>
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Input name="department" placeholder="Academic" />
              </div>
              <div className="space-y-1.5">
                <Label>Position</Label>
                <Input name="position" placeholder="Teacher / Bursar / Clerk" />
              </div>
              <div className="space-y-1.5">
                <Label>Role (login type)</Label>
                <select
                  name="role"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                  defaultValue="TEACHER"
                >
                  <option value="TEACHER">Teacher</option>
                  <option value="STAFF">Staff</option>
                  {userRole === "ADMIN" && <option value="ACCOUNTANT">Accountant</option>}
                  <option value="LIBRARIAN">Librarian</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Hire Date</Label>
                <Input name="hireDate" type="date" required />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex gap-2">
                <Button type="submit" disabled={isPending}>Save</Button>
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {editing && (
        <Card className="gold-card">
          <CardHeader>
            <CardTitle className="text-base">Edit {editing.user.firstName} {editing.user.lastName}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpdate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label>First Name</Label>
                <Input name="firstName" required defaultValue={editing.user.firstName} />
              </div>
              <div className="space-y-1.5">
                <Label>Last Name</Label>
                <Input name="lastName" required defaultValue={editing.user.lastName} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input name="phone" defaultValue={editing.user.phone || ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Input name="department" defaultValue={editing.department || ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Position</Label>
                <Input name="position" defaultValue={editing.position || ""} />
              </div>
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
          <div><h3 className="font-bold tracking-tight">Staff register</h3><p className="text-xs text-muted-foreground">Staff identity, role, department and account status.</p></div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-200">{filteredStaff.length} of {staff.length} staff</span>
        </div>
        <CardContent className="p-3 sm:p-4"><div className="grid gap-3 md:hidden">{filteredStaff.map((s) => (<div key={s.id} className="rounded-2xl border bg-card p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{s.user.lastName} {s.user.firstName}</p><p className="mt-1 font-mono text-xs text-muted-foreground">{s.staffNo}</p></div><span className={cn("rounded-full px-2 py-1 text-xs font-medium",s.user.isActive ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800")}>{s.user.isActive ? "Active" : "Inactive"}</span></div><div className="mt-3 space-y-1 text-sm"><p className="text-muted-foreground break-all">{s.user.email}</p>{s.user.phone && <p>{s.user.phone}</p>}<p>{s.position || "Position not set"} · {s.department || "Department not set"}</p><p className="capitalize">{s.user.role.toLowerCase()} · {s.isTeaching ? "Teaching" : "Support"}</p></div><Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => { setEditing(s); setShowForm(false); }}><Pencil className="h-3.5 w-3.5 mr-1" /> Edit staff</Button></div>))}</div><div className="hidden overflow-x-auto md:block"><table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="pb-2 font-medium">Staff No</th>
                <th className="pb-2 font-medium">Name</th>
                <th className="pb-2 font-medium">Email</th>
                <th className="pb-2 font-medium">Position</th>
                <th className="pb-2 font-medium">Role</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map((s) => (
                <tr key={s.id} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="py-3 font-mono text-xs">{s.staffNo}</td>
                  <td className="py-3 font-medium">{s.user.lastName} {s.user.firstName}</td>
                  <td className="py-3 text-muted-foreground">{s.user.email}</td>
                  <td className="py-3">{s.position || "—"}</td>
                  <td className="py-3 capitalize">{s.user.role.toLowerCase()}</td>
                  <td className="py-3">
                    <span className={cn(
                      "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                      s.user.isActive ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                    )}>
                      {s.user.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => { setEditing(s); setShowForm(false); }}
                    >
                      <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {filteredStaff.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {staff.length === 0 ? "No staff records are available yet." : hasActiveFilters ? "No staff match these filters. Adjust your search or clear the filters." : "No staff records are available yet."}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

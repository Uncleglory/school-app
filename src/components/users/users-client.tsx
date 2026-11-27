"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createUser, updateUser, deleteUser, toggleUserActive } from "@/server/actions/users";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  Clock3,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserRound,
  UserX,
  X,
} from "lucide-react";

type UserItem = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  staff: { id: string; staffNo: string; position: string | null } | null;
  parent: { id: string; relationship: string } | null;
  student: { id: string; admissionNo: string } | null;
};

interface Props {
  users: UserItem[];
}

const ROLE_LABEL: Record<string, string> = { MANAGER: "SCHOOL MANAGER" };
const roleLabel = (role: string) => ROLE_LABEL[role] || role;

const ROLES = [
  "ADMIN",
  "MANAGER",
  "TEACHER",
  "STAFF",
  "PARENT",
  "LIBRARIAN",
  "ACCOUNTANT",
  "REGISTRAR",
] as const;

const roleStyles: Record<string, string> = {
  ADMIN: "bg-violet-50 text-violet-700 ring-violet-200",
  MANAGER: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  REGISTRAR: "bg-pink-50 text-pink-700 ring-pink-200",
  TEACHER: "bg-blue-50 text-blue-700 ring-blue-200",
  STAFF: "bg-slate-100 text-slate-700 ring-slate-200",
  PARENT: "bg-amber-50 text-amber-700 ring-amber-200",
  LIBRARIAN: "bg-teal-50 text-teal-700 ring-teal-200",
  ACCOUNTANT: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  STUDENT: "bg-rose-50 text-rose-700 ring-rose-200",
};

function RolePill({ role }: { role: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide ring-1 ring-inset", roleStyles[role] || "bg-gray-100 text-gray-700 ring-gray-200")}>
      {roleLabel(role)}
    </span>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs font-semibold text-slate-600">{label}</Label>
      {children}
    </div>
  );
}

export function UsersClient({ users: initial }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<UserItem | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  const activeCount = initial.filter((user) => user.isActive).length;
  const inactiveCount = initial.length - activeCount;
  const adminCount = initial.filter((user) => user.role === "ADMIN").length;

  const filtered = useMemo(() => initial.filter((user) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [
      user.firstName,
      user.lastName,
      user.email,
      user.phone || "",
      user.staff?.staffNo || "",
    ].some((value) => value.toLowerCase().includes(query));
    const matchesRole = !roleFilter || user.role === roleFilter;
    const matchesStatus = statusFilter === "ALL" || (statusFilter === "ACTIVE" ? user.isActive : !user.isActive);
    return matchesSearch && matchesRole && matchesStatus;
  }), [initial, search, roleFilter, statusFilter]);

  function notify(text: string, isError = false) {
    setMessage(text);
    setMessageError(isError);
  }

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await createUser({
          email: fd.get("email") as string,
          password: fd.get("password") as string,
          firstName: fd.get("firstName") as string,
          lastName: fd.get("lastName") as string,
          phone: (fd.get("phone") as string) || undefined,
          role: fd.get("role") as any,
          staffNo: (fd.get("staffNo") as string) || undefined,
          department: (fd.get("department") as string) || undefined,
          position: (fd.get("position") as string) || undefined,
          isTeaching: fd.get("isTeaching") === "on",
          relationship: (fd.get("relationship") as string) || undefined,
        });
        setShowForm(false);
        notify("User account created successfully. The user can now sign in.");
        router.refresh();
      } catch (err: any) {
        notify(err.message || "Failed to create user.", true);
      }
    });
  }

  function handleUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const fd = new FormData(e.currentTarget);
    const newPassword = ((fd.get("password") as string) || "").trim();
    if (newPassword && newPassword.length < 6) {
      notify("The new password must be at least 6 characters.", true);
      return;
    }

    startTransition(async () => {
      try {
        await updateUser(editing.id, {
          firstName: fd.get("firstName") as string,
          lastName: fd.get("lastName") as string,
          email: fd.get("email") as string,
          phone: (fd.get("phone") as string) || "",
          role: fd.get("role") as any,
          ...(newPassword ? { password: newPassword } : {}),
        });
        setEditing(null);
        setShowPassword(false);
        notify(newPassword ? "User details and password updated." : "User details updated successfully.");
        router.refresh();
      } catch (err: any) {
        notify(err.message || "Failed to update user.", true);
      }
    });
  }

  function handleToggleActive(id: string) {
    startTransition(async () => {
      try {
        const result = await toggleUserActive(id);
        notify(result.isActive ? "Account activated." : "Account deactivated.");
        router.refresh();
      } catch (err: any) {
        notify(err.message || "Could not change account status.", true);
      }
    });
  }

  function handleDelete(id: string, name: string) {
    if (!confirm(`Permanently delete user "${name}"? This cannot be undone.`)) return;
    startTransition(async () => {
      try {
        await deleteUser(id);
        notify("User account deleted.");
        router.refresh();
      } catch (err: any) {
        notify(err.message || "Could not delete user.", true);
      }
    });
  }

  const selectClass = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#102b55] via-[#164477] to-[#1d6590] p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full border-[28px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-24 right-28 h-52 w-52 rounded-full bg-amber-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-100">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-300" /> Access & identity control
            </div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Users & Login Management</h2>
            <p className="mt-2 max-w-lg text-sm leading-6 text-blue-100/90">
              Manage the people who access Glory Schools 360, their roles and account status from one workspace.
            </p>
          </div>
          <Button
            onClick={() => { setShowForm((value) => !value); setEditing(null); }}
            className="h-11 shrink-0 rounded-xl bg-amber-400 px-5 font-bold text-slate-950 shadow-md hover:bg-amber-300"
          >
            {showForm ? <X className="mr-2 h-4 w-4" /> : <UserPlus className="mr-2 h-4 w-4" />}
            {showForm ? "Close form" : "Create user"}
          </Button>
        </div>
        <div className="relative mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-xs text-blue-100"><UserRound className="h-4 w-4" /> Total accounts</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{initial.length}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-xs text-blue-100"><UserCheck className="h-4 w-4" /> Active accounts</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{activeCount}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-xs text-blue-100"><UserX className="h-4 w-4" /> Inactive accounts</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{inactiveCount}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-xs text-blue-100"><ShieldCheck className="h-4 w-4" /> Administrators</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{adminCount}</div>
          </div>
        </div>
      </section>

      {message && (
        <div className={cn("flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm", messageError ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>
          <div className="flex items-start gap-2">
            {messageError ? <X className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{message}</span>
          </div>
          <button className="text-xs font-semibold underline underline-offset-2" onClick={() => setMessage("")}>Dismiss</button>
        </div>
      )}

      {showForm && (
        <Card className="overflow-hidden rounded-3xl border-blue-100 shadow-sm">
          <CardHeader className="border-b border-slate-100 bg-blue-50/60">
            <CardTitle className="flex items-center gap-2 text-lg text-[#153c68]"><UserPlus className="h-5 w-5" /> Create a new login</CardTitle>
            <CardDescription>Set up an account and assign the correct school role.</CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="First name"><Input name="firstName" required placeholder="First name" className="h-10 rounded-xl" /></Field>
              <Field label="Last name"><Input name="lastName" required placeholder="Last name" className="h-10 rounded-xl" /></Field>
              <Field label="Email address (login)"><Input name="email" type="email" required placeholder="name@school.com" className="h-10 rounded-xl" /></Field>
              <Field label="Temporary password"><Input name="password" type="password" required minLength={6} autoComplete="new-password" placeholder="At least 6 characters" className="h-10 rounded-xl" /></Field>
              <Field label="Phone number (optional)"><Input name="phone" placeholder="+234..." className="h-10 rounded-xl" /></Field>
              <Field label="Account role">
                <select name="role" required className={selectClass}>{ROLES.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</select>
              </Field>
              <div className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Additional profile details</p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Staff number (auto-generated if blank)"><Input name="staffNo" placeholder="STF-001" className="h-10 rounded-xl bg-white" /></Field>
                  <Field label="Position"><Input name="position" placeholder="Class Teacher / Accounts" className="h-10 rounded-xl bg-white" /></Field>
                  <Field label="Department"><Input name="department" placeholder="Science / Administration" className="h-10 rounded-xl bg-white" /></Field>
                  <Field label="Parent relationship">
                    <select name="relationship" className={selectClass}><option value="Father">Father</option><option value="Mother">Mother</option><option value="Guardian">Guardian</option></select>
                  </Field>
                  <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700">
                    <input type="checkbox" name="isTeaching" className="h-4 w-4 rounded border-slate-300 accent-blue-700" /> Teaching staff
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
                <Button type="submit" disabled={isPending} className="h-10 rounded-xl bg-[#174b7b] px-5 hover:bg-[#10385e]">{isPending ? "Creating account..." : "Create login"}</Button>
                <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => setShowForm(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {editing && (
        <Card className="overflow-hidden rounded-3xl border-amber-200 shadow-sm">
          <CardHeader className="border-b border-amber-100 bg-amber-50/70">
            <CardTitle className="text-lg text-slate-800">Edit account · {editing.firstName} {editing.lastName}</CardTitle>
            <CardDescription>Update profile information, role or set a new password. The existing password cannot be viewed.</CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <form key={editing.id} onSubmit={handleUpdate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="First name"><Input name="firstName" required defaultValue={editing.firstName} className="h-10 rounded-xl" /></Field>
              <Field label="Last name"><Input name="lastName" required defaultValue={editing.lastName} className="h-10 rounded-xl" /></Field>
              <Field label="Email address (login)"><Input name="email" type="email" required defaultValue={editing.email} className="h-10 rounded-xl" /></Field>
              <Field label="Phone number"><Input name="phone" defaultValue={editing.phone || ""} className="h-10 rounded-xl" /></Field>
              <Field label="Account role"><select name="role" required defaultValue={editing.role} className={selectClass}>{ROLES.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</select></Field>
              <Field label="Set a new password (optional)">
                <Input name="password" type={showPassword ? "text" : "password"} minLength={6} autoComplete="new-password" placeholder="Leave blank to keep current" className="h-10 rounded-xl" />
                <label className="flex items-center gap-2 pt-1 text-xs text-slate-500"><input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} className="h-3.5 w-3.5 accent-blue-700" /> Show password</label>
              </Field>
              <p className="text-xs leading-5 text-slate-500 sm:col-span-2 lg:col-span-3">Changing a Parent account to a staff role creates the corresponding staff profile automatically when required.</p>
              <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
                <Button type="submit" disabled={isPending} className="h-10 rounded-xl bg-[#174b7b] px-5 hover:bg-[#10385e]">{isPending ? "Saving..." : "Save changes"}</Button>
                <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => { setEditing(null); setShowPassword(false); }}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden rounded-3xl border-slate-200 shadow-sm">
        <CardHeader className="gap-4 border-b border-slate-100 bg-white p-5 sm:p-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-lg text-slate-900">School accounts</CardTitle>
              <CardDescription className="mt-1">Search accounts, filter by role and manage access.</CardDescription>
            </div>
            <span className="text-xs font-semibold text-slate-500">{filtered.length} of {initial.length} accounts</span>
          </div>
          <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_190px_160px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, phone or staff no." className="h-11 rounded-xl border-slate-200 pl-9" />
            </div>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={selectClass}>
              <option value="">All roles</option>
              {ROLES.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass}>
              <option value="ALL">All statuses</option><option value="ACTIVE">Active only</option><option value="INACTIVE">Inactive only</option>
            </select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Search className="h-5 w-5" /></div>
              <p className="font-semibold text-slate-700">No matching accounts</p>
              <p className="mt-1 text-sm text-slate-500">Try another search term or clear your filters.</p>
              <Button variant="outline" size="sm" className="mt-4 rounded-xl" onClick={() => { setSearch(""); setRoleFilter(""); setStatusFilter("ALL"); }}>Clear filters</Button>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                    <tr><th className="px-5 py-3 font-bold">User</th><th className="px-4 py-3 font-bold">Role</th><th className="px-4 py-3 font-bold">Contact</th><th className="px-4 py-3 font-bold">Last sign-in</th><th className="px-4 py-3 font-bold">Status</th><th className="px-5 py-3 text-right font-bold">Actions</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((user) => (
                      <tr key={user.id} className="transition hover:bg-blue-50/40">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-100 to-slate-100 text-sm font-bold text-[#174b7b]">{user.firstName.charAt(0)}{user.lastName.charAt(0)}</div>
                            <div className="min-w-0"><p className="font-semibold text-slate-800">{user.lastName} {user.firstName}</p><p className="mt-0.5 text-xs text-slate-500">{user.staff ? `${user.staff.staffNo}${user.staff.position ? ` · ${user.staff.position}` : ""}` : user.parent ? user.parent.relationship : user.student ? user.student.admissionNo : "School account"}</p></div>
                          </div>
                        </td>
                        <td className="px-4 py-4"><RolePill role={user.role} /></td>
                        <td className="px-4 py-4"><p className="max-w-[210px] truncate text-slate-700">{user.email}</p><p className="mt-1 text-xs text-slate-500">{user.phone || "No phone added"}</p></td>
                        <td className="px-4 py-4 text-xs text-slate-500">{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString() : "Never signed in"}</td>
                        <td className="px-4 py-4"><span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", user.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}><span className={cn("h-1.5 w-1.5 rounded-full", user.isActive ? "bg-emerald-500" : "bg-rose-500")} />{user.isActive ? "Active" : "Inactive"}</span></td>
                        <td className="px-5 py-4"><div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="outline" className="h-8 rounded-lg px-2.5 text-xs" onClick={() => { setEditing(user); setShowForm(false); setShowPassword(false); window.scrollTo({ top: 0, behavior: "smooth" }); }} disabled={isPending}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>
                          <Button size="sm" variant="outline" className="h-8 rounded-lg px-2.5 text-xs" onClick={() => handleToggleActive(user.id)} disabled={isPending}>{user.isActive ? "Deactivate" : "Activate"}</Button>
                          <Button size="sm" variant="ghost" className="h-8 rounded-lg px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => handleDelete(user.id, `${user.firstName} ${user.lastName}`)} disabled={isPending} aria-label={`Delete ${user.firstName} ${user.lastName}`}><Trash2 className="h-4 w-4" /></Button>
                        </div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="divide-y divide-slate-100 md:hidden">
                {filtered.map((user) => (
                  <article key={user.id} className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-100 to-slate-100 font-bold text-[#174b7b]">{user.firstName.charAt(0)}{user.lastName.charAt(0)}</div>
                      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-slate-900">{user.lastName} {user.firstName}</p><RolePill role={user.role} /></div><p className="mt-1 break-all text-xs text-slate-500">{user.email}</p></div>
                      <span className={cn("shrink-0 rounded-full px-2 py-1 text-[10px] font-bold", user.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{user.isActive ? "ACTIVE" : "INACTIVE"}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{user.phone || "No phone"}</span>
                      <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" />{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString() : "Never signed in"}</span>
                    </div>
                    <div className="flex gap-2 border-t border-slate-100 pt-3">
                      <Button size="sm" variant="outline" className="h-9 flex-1 rounded-xl" onClick={() => { setEditing(user); setShowForm(false); setShowPassword(false); window.scrollTo({ top: 0, behavior: "smooth" }); }} disabled={isPending}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>
                      <Button size="sm" variant="outline" className="h-9 flex-1 rounded-xl" onClick={() => handleToggleActive(user.id)} disabled={isPending}>{user.isActive ? "Deactivate" : "Activate"}</Button>
                      <Button size="sm" variant="ghost" className="h-9 rounded-xl px-3 text-rose-600" onClick={() => handleDelete(user.id, `${user.firstName} ${user.lastName}`)} disabled={isPending} aria-label={`Delete ${user.firstName} ${user.lastName}`}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-xs leading-5 text-blue-900">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
        <p><strong>Account security:</strong> Passwords are never displayed after creation. Use Edit to set a new password, and deactivate an account when access should be paused rather than deleting it.</p>
      </div>
    </div>
  );
}

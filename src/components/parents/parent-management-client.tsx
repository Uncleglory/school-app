"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Users, Phone, Mail, GraduationCap, KeyRound, MessageSquare } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type Family = {
  key: string; name: string; phone: string; email: string | null;
  students: { id: string; name: string; admissionNo: string; className: string; status: string }[];
  loginStatus: string; studentCount: number; classes: string[];
};

export function ParentManagementClient({ families }: { families: Family[] }) {
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [loginFilter, setLoginFilter] = useState("all");

  const classes = useMemo(() => Array.from(new Set(families.flatMap((f) => f.classes))).sort(), [families]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return families.filter((family) => {
      const searchable = [family.name, family.phone, family.email || "", ...family.students.flatMap((s) => [s.name, s.admissionNo, s.className])].join(" ").toLowerCase();
      return (!q || searchable.includes(q))
        && (classFilter === "all" || family.classes.includes(classFilter))
        && (loginFilter === "all" || family.loginStatus === loginFilter);
    });
  }, [families, query, classFilter, loginFilter]);

  const withPhone = families.filter((f) => !!f.phone).length;
  const withLogin = families.filter((f) => f.loginStatus === "Active login").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Parent contacts</p><p className="mt-1 text-2xl font-bold">{families.length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">With phone number</p><p className="mt-1 text-2xl font-bold">{withPhone}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Active parent logins</p><p className="mt-1 text-2xl font-bold">{withLogin}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Linked students</p><p className="mt-1 text-2xl font-bold">{families.reduce((sum, f) => sum + f.studentCount, 0)}</p></CardContent></Card>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search parent, phone, email or student..." className="pl-9" />
        </div>
        <select aria-label="Filter by class" value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm sm:w-48">
          <option value="all">All classes</option>
          {classes.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select aria-label="Filter by login status" value={loginFilter} onChange={(e) => setLoginFilter(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm sm:w-48">
          <option value="all">All login statuses</option>
          <option value="Active login">Active login</option>
          <option value="Inactive login">Inactive login</option>
          <option value="No login">No login</option>
        </select>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>Showing {filtered.length} of {families.length} parent contacts</span>
        <span>Grouped by parent phone number</span>
      </div>

      {filtered.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">No parent contacts match your search or filters.</CardContent></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((family) => (
            <Card key={family.key} className="overflow-hidden">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{family.name}</h2>
                    <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><Phone className="h-3.5 w-3.5" />{family.phone || "No phone recorded"}</p>
                    {family.email && <p className="mt-1 flex items-center gap-2 break-all text-sm text-muted-foreground"><Mail className="h-3.5 w-3.5" />{family.email}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${family.loginStatus === "Active login" ? "bg-emerald-100 text-emerald-800" : family.loginStatus === "Inactive login" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{family.loginStatus}</span>
                </div>
                <div className="rounded-lg bg-muted/60 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><GraduationCap className="h-4 w-4" />Linked children ({family.studentCount})</div>
                  <div className="space-y-2">
                    {family.students.map((student) => (
                      <div key={student.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div><p className="font-medium">{student.name}</p><p className="text-xs text-muted-foreground">{student.admissionNo} · {student.className}</p></div>
                        <span className="text-xs text-muted-foreground">{student.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline"><Link href="/dashboard/parent-logins"><KeyRound className="mr-1.5 h-4 w-4" />Parent logins</Link></Button>
                  <Button asChild size="sm" variant="outline"><Link href="/dashboard/messages"><MessageSquare className="mr-1.5 h-4 w-4" />Messaging</Link></Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

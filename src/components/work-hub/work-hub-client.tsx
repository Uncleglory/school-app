"use client";

import { useMemo, useState, useTransition } from "react";
import {
  addProgram,
  addProject,
  addTask,
  deleteProgram,
  deleteTask,
  markProgramDone,
  sendDigestToMe,
  setTaskStatus,
  type HubProgram,
  type HubProject,
  type HubTask,
} from "@/server/actions/work-hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

const FREQ: Record<string, string> = { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", TERMLY: "Every term" };
const PRIORITY_STYLE: Record<string, string> = {
  HIGH: "bg-red-100 text-red-800",
  NORMAL: "bg-slate-100 text-slate-700",
  LOW: "bg-sky-100 text-sky-800",
};
const SELECT = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const pretty = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function WorkHubClient({ tasks, projects, programs }: { tasks: HubTask[]; projects: HubProject[]; programs: HubProgram[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [projectFilter, setProjectFilter] = useState("");

  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState("NORMAL");
  const [dueDate, setDueDate] = useState("");
  const [projectId, setProjectId] = useState("");
  const [assignee, setAssignee] = useState("");

  const [digestNote, setDigestNote] = useState("");
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");

  const [progName, setProgName] = useState("");
  const [progFreq, setProgFreq] = useState("WEEKLY");
  const [progNext, setProgNext] = useState("");
  const [progNotes, setProgNotes] = useState("");

  function run(fn: () => Promise<unknown>, after?: () => void) {
    setError("");
    start(async () => {
      try {
        await fn();
        after?.();
      } catch (e: any) {
        setError(e?.message || "Something went wrong. Please try again.");
      }
    });
  }

  const shown = useMemo(() => {
    const order = { HIGH: 0, NORMAL: 1, LOW: 2 } as Record<string, number>;
    return tasks
      .filter((t) => (filter === "open" ? t.status !== "DONE" : filter === "done" ? t.status === "DONE" : true))
      .filter((t) => !projectFilter || t.projectId === projectFilter)
      .sort(
        (a, b) =>
          Number(a.status === "DONE") - Number(b.status === "DONE") ||
          (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
          order[a.priority] - order[b.priority],
      );
  }, [tasks, filter, projectFilter]);

  const openCount = tasks.filter((t) => t.status !== "DONE").length;
  const overdue = tasks.filter((t) => t.status !== "DONE" && t.dueDate && t.dueDate < today()).length;
  const programsDue = programs.filter((g) => g.nextDueAt && g.nextDueAt <= today()).length;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-sky-400/10 blur-2xl" />
        <div className="relative max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-200">Glory Schools · Administration</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Work Hub</h2>
          <p className="mt-2 text-sm leading-6 text-blue-100/85">A central workspace for school priorities, ongoing projects and recurring responsibilities. Keep the team focused and see what needs attention.</p>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2 text-xs text-blue-100">
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">Tasks & priorities</span>
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">Project progress</span>
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">Recurring routines</span>
        </div>
      </section>
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {error}
          <button className="ml-3 underline" onClick={() => setError("")}>dismiss</button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4 shadow-sm"><div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Open tasks</div><div className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{openCount}</div><p className="mt-1 text-xs text-muted-foreground">Items awaiting completion</p></div>
        <div className={`rounded-2xl border p-4 shadow-sm ${overdue ? "border-red-300 bg-red-50" : "bg-card"}`}><div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Overdue</div><div className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{overdue}</div><p className="mt-1 text-xs text-muted-foreground">Open tasks past their due date</p></div>
        <div className={`rounded-2xl border p-4 shadow-sm ${programsDue ? "border-amber-300 bg-amber-50" : "bg-card"}`}><div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Routines due</div><div className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{programsDue}</div><p className="mt-1 text-xs text-muted-foreground">Recurring responsibilities to complete</p></div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 text-sm shadow-sm">
        <span className="flex-1">Every Friday afternoon a summary of tasks, fees owed and absentees is emailed to the admin.</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(async () => {
              setDigestNote("");
              const r = await sendDigestToMe();
              setDigestNote(r.sent > 0 ? "Sent. Check your email." : `Not sent. ${r.error || ""}`);
            })
          }
        >
          Email me the summary now
        </Button>
        {digestNote && <span className="basis-full text-xs">{digestNote}</span>}
      </div>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Tasks</CardTitle>
          <CardDescription>Things to do once. Tick them off as you go.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(["open", "done", "all"] as const).map((f) => (
              <Button key={f} type="button" size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
                {f === "open" ? "Open" : f === "done" ? "Done" : "All"}
              </Button>
            ))}
            <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className={SELECT}>
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            {shown.length === 0 && <p className="rounded-md bg-muted px-3 py-2 text-sm">Nothing here.</p>}
            {shown.map((t) => {
              const late = t.status !== "DONE" && t.dueDate && t.dueDate < today();
              return (
                <div key={t.id} className={`flex items-start gap-3 rounded-md border p-3 ${t.status === "DONE" ? "opacity-60" : ""}`}>
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={t.status === "DONE"}
                    disabled={pending}
                    onChange={() => run(() => setTaskStatus(t.id, t.status === "DONE" ? "TODO" : "DONE"))}
                    aria-label="Done"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className={`text-sm font-medium ${t.status === "DONE" ? "line-through" : ""}`}>{t.title}</p>
                    {t.notes && <p className="text-xs text-muted-foreground">{t.notes}</p>}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`rounded px-1.5 py-0.5 ${PRIORITY_STYLE[t.priority]}`}>{t.priority === "NORMAL" ? "Normal" : t.priority === "HIGH" ? "High" : "Low"}</span>
                      {t.projectName && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">{t.projectName}</span>}
                      {t.dueDate && <span className={late ? "font-medium text-red-700" : "text-muted-foreground"}>{late ? "Overdue: " : "Due "}{pretty(t.dueDate)}</span>}
                      {t.assignee && <span className="text-muted-foreground">· {t.assignee}</span>}
                      {t.status !== "DONE" && (
                        <button type="button" className="underline" disabled={pending} onClick={() => run(() => setTaskStatus(t.id, t.status === "DOING" ? "TODO" : "DOING"))}>
                          {t.status === "DOING" ? "In progress (click to reset)" : "Mark in progress"}
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="text-xs text-muted-foreground underline"
                    disabled={pending}
                    onClick={() => {
                      if (confirm("Delete this task?")) run(() => deleteTask(t.id));
                    }}
                  >
                    Delete
                  </button>
                </div>
              );
            })}
          </div>

          <form
            className="grid gap-2 rounded-xl border border-dashed bg-muted/20 p-4 sm:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => addTask({ title, notes, priority, dueDate, projectId, assignee }),
                () => {
                  setTitle("");
                  setNotes("");
                  setDueDate("");
                  setAssignee("");
                },
              );
            }}
          >
            <Input className="sm:col-span-6" placeholder="New task, e.g. Print ID cards for Primary 3" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input className="sm:col-span-6" placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className={`${SELECT} sm:col-span-1`}>
              <option value="HIGH">High</option>
              <option value="NORMAL">Normal</option>
              <option value="LOW">Low</option>
            </select>
            <Input type="date" className="sm:col-span-2" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={`${SELECT} sm:col-span-2`}>
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <Input className="sm:col-span-1" placeholder="Who?" value={assignee} onChange={(e) => setAssignee(e.target.value)} />
            <div className="sm:col-span-6">
              <Button type="submit" disabled={pending || !title.trim()}>Add task</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Projects</CardTitle>
          <CardDescription>Bigger pieces of work that group several tasks.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {projects.map((p) => {
              const total = p.open + p.done;
              const pct = total ? Math.round((p.done / total) * 100) : 0;
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setProjectFilter(projectFilter === p.id ? "" : p.id)}
                  className={`rounded-md border p-3 text-left text-sm hover:bg-accent ${projectFilter === p.id ? "border-primary" : ""}`}
                >
                  <span className="font-medium">{p.name}</span>
                  {p.description && <span className="block text-xs text-muted-foreground">{p.description}</span>}
                  <span className="mt-2 block h-1.5 w-full rounded bg-muted"><span className="block h-1.5 rounded bg-emerald-600" style={{ width: `${pct}%` }} /></span>
                  <span className="mt-1 block text-xs text-muted-foreground">{p.done} of {total} done · {p.open} open</span>
                </button>
              );
            })}
          </div>
          <form
            className="flex flex-wrap gap-2 rounded-md border border-dashed p-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addProject({ name: projName, description: projDesc }), () => { setProjName(""); setProjDesc(""); });
            }}
          >
            <Input className="w-56" placeholder="New project name" value={projName} onChange={(e) => setProjName(e.target.value)} />
            <Input className="min-w-56 flex-1" placeholder="What is it for? (optional)" value={projDesc} onChange={(e) => setProjDesc(e.target.value)} />
            <Button type="submit" disabled={pending || !projName.trim()}>Add project</Button>
          </form>
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Programs (routines that repeat)</CardTitle>
          <CardDescription>Press Done when you have finished one; the next due date moves forward by itself.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {programs.map((g) => {
            const due = g.nextDueAt && g.nextDueAt <= today();
            return (
              <div key={g.id} className={`flex flex-wrap items-start gap-3 rounded-xl border p-4 ${due ? "border-amber-300 bg-amber-50" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{g.name} <span className="text-xs font-normal text-muted-foreground">· {FREQ[g.frequency]}</span></p>
                  {g.notes && <p className="text-xs text-muted-foreground">{g.notes}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {g.lastDoneAt ? `Last done ${pretty(g.lastDoneAt)}` : "Not done yet"}
                    {g.nextDueAt ? ` · ${due ? "Due since" : "Next due"} ${pretty(g.nextDueAt)}` : g.frequency === "TERMLY" ? " · Date it when the term starts" : ""}
                  </p>
                </div>
                <Button type="button" size="sm" disabled={pending} onClick={() => run(() => markProgramDone(g.id))}>Done today</Button>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline"
                  disabled={pending}
                  onClick={() => {
                    if (confirm("Delete this routine?")) run(() => deleteProgram(g.id));
                  }}
                >
                  Delete
                </button>
              </div>
            );
          })}
          <form
            className="grid gap-2 rounded-xl border border-dashed bg-muted/20 p-4 sm:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addProgram({ name: progName, frequency: progFreq, notes: progNotes, nextDueAt: progNext }), () => { setProgName(""); setProgNotes(""); setProgNext(""); });
            }}
          >
            <Input className="sm:col-span-3" placeholder="New routine, e.g. Pay staff salaries" value={progName} onChange={(e) => setProgName(e.target.value)} />
            <select value={progFreq} onChange={(e) => setProgFreq(e.target.value)} className={`${SELECT} sm:col-span-1`}>
              {Object.entries(FREQ).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <Input type="date" className="sm:col-span-2" value={progNext} onChange={(e) => setProgNext(e.target.value)} />
            <Input className="sm:col-span-6" placeholder="Notes (optional)" value={progNotes} onChange={(e) => setProgNotes(e.target.value)} />
            <div className="sm:col-span-6"><Button type="submit" disabled={pending || !progName.trim()}>Add routine</Button></div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

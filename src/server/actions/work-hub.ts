"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { sendWeeklyDigest } from "@/lib/digest";

async function requireStaff() {
  const session = await auth();
  if (!session?.user || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    throw new Error("Only the proprietor or school manager can use the Work Hub");
  }
  return session;
}

const STATUSES = ["TODO", "DOING", "DONE"];
const PRIORITIES = ["LOW", "NORMAL", "HIGH"];
const FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY", "TERMLY"];

function parseDate(v?: string | null) {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error("Invalid date");
  return new Date(`${v}T00:00:00.000Z`);
}
function text(v: string | undefined | null, max: number) {
  return (v ?? "").trim().slice(0, max);
}
function refresh() {
  revalidatePath("/dashboard/work-hub");
}

export type HubTask = {
  id: string;
  title: string;
  notes: string;
  status: string;
  priority: string;
  dueDate: string | null;
  projectId: string | null;
  projectName: string | null;
  assignee: string;
};
export type HubProject = { id: string; name: string; description: string; status: string; open: number; done: number };
export type HubProgram = {
  id: string;
  name: string;
  notes: string;
  frequency: string;
  lastDoneAt: string | null;
  nextDueAt: string | null;
};

export async function getWorkHub() {
  await requireStaff();
  const [tasks, projects, programs] = await Promise.all([
    db.workTask.findMany({
      include: { project: { select: { name: true } } },
      orderBy: [{ createdAt: "asc" }],
    }),
    db.workProject.findMany({ orderBy: { createdAt: "asc" }, include: { tasks: { select: { status: true } } } }),
    db.workProgram.findMany({ orderBy: [{ nextDueAt: "asc" }, { createdAt: "asc" }] }),
  ]);
  return {
    tasks: tasks.map(
      (t): HubTask => ({
        id: t.id,
        title: t.title,
        notes: t.notes ?? "",
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null,
        projectId: t.projectId,
        projectName: t.project?.name ?? null,
        assignee: t.assignee ?? "",
      }),
    ),
    projects: projects.map(
      (p): HubProject => ({
        id: p.id,
        name: p.name,
        description: p.description ?? "",
        status: p.status,
        open: p.tasks.filter((t) => t.status !== "DONE").length,
        done: p.tasks.filter((t) => t.status === "DONE").length,
      }),
    ),
    programs: programs.map(
      (g): HubProgram => ({
        id: g.id,
        name: g.name,
        notes: g.notes ?? "",
        frequency: g.frequency,
        lastDoneAt: g.lastDoneAt ? g.lastDoneAt.toISOString().slice(0, 10) : null,
        nextDueAt: g.nextDueAt ? g.nextDueAt.toISOString().slice(0, 10) : null,
      }),
    ),
  };
}

export async function addTask(data: {
  title: string;
  notes?: string;
  priority?: string;
  dueDate?: string;
  projectId?: string;
  assignee?: string;
}) {
  const session = await requireStaff();
  const title = text(data.title, 200);
  if (!title) throw new Error("Please type the task");
  await db.workTask.create({
    data: {
      title,
      notes: text(data.notes, 1000) || null,
      priority: PRIORITIES.includes(data.priority ?? "") ? data.priority! : "NORMAL",
      dueDate: parseDate(data.dueDate),
      projectId: data.projectId || null,
      assignee: text(data.assignee, 80) || null,
      createdById: session.user.id,
    },
  });
  refresh();
}

export async function setTaskStatus(id: string, status: string) {
  await requireStaff();
  if (!STATUSES.includes(status)) throw new Error("Invalid status");
  await db.workTask.update({
    where: { id },
    data: { status, completedAt: status === "DONE" ? new Date() : null },
  });
  refresh();
}

export async function deleteTask(id: string) {
  await requireStaff();
  await db.workTask.delete({ where: { id } });
  refresh();
}

export async function addProject(data: { name: string; description?: string }) {
  await requireStaff();
  const name = text(data.name, 120);
  if (!name) throw new Error("Please type the project name");
  await db.workProject.create({ data: { name, description: text(data.description, 400) || null } });
  refresh();
}

export async function addProgram(data: { name: string; frequency: string; notes?: string; nextDueAt?: string }) {
  await requireStaff();
  const name = text(data.name, 120);
  if (!name) throw new Error("Please type the program name");
  if (!FREQUENCIES.includes(data.frequency)) throw new Error("Choose how often it repeats");
  await db.workProgram.create({
    data: { name, frequency: data.frequency, notes: text(data.notes, 600) || null, nextDueAt: parseDate(data.nextDueAt) },
  });
  refresh();
}

function lagosDay() {
  return new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" })}T00:00:00.000Z`);
}

/** Tick a routine as done today and move its next due date forward. */
export async function markProgramDone(id: string) {
  await requireStaff();
  const g = await db.workProgram.findUnique({ where: { id } });
  if (!g) throw new Error("Program not found");
  const today = lagosDay();
  const next = new Date(today);
  if (g.frequency === "DAILY") next.setUTCDate(next.getUTCDate() + 1);
  else if (g.frequency === "WEEKLY") next.setUTCDate(next.getUTCDate() + 7);
  else if (g.frequency === "MONTHLY") next.setUTCMonth(next.getUTCMonth() + 1);
  const nextDueAt = g.frequency === "TERMLY" ? null : next; // termly routines are re-dated by hand
  await db.workProgram.update({ where: { id }, data: { lastDoneAt: today, nextDueAt } });
  refresh();
}

export async function deleteProgram(id: string) {
  await requireStaff();
  await db.workProgram.delete({ where: { id } });
  refresh();
}

/** Sends the weekly summary right now, to the signed-in person only (useful to check it looks right). */
export async function sendDigestToMe() {
  const session = await requireStaff();
  const me = await db.user.findUnique({ where: { id: session.user.id }, select: { email: true } });
  if (!me || !me.email.includes("@") || me.email.endsWith(".local")) throw new Error("Your account has no email address to send to");
  return sendWeeklyDigest([me.email]);
}

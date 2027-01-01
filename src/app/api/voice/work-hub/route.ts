import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_ATTENDANCE_ROLES, lagosToday } from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  status: z.enum(["ALL", "TODO", "DOING", "DONE"]).default("ALL"),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_ATTENDANCE_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid task status or page." }, { status: 400 });

  const today = lagosToday();
  const [tasks, projects, programs] = await Promise.all([
    db.workTask.findMany({
      where: parsed.data.search ? {
        OR: [
          { title: { contains: parsed.data.search, mode: "insensitive" } },
          { notes: { contains: parsed.data.search, mode: "insensitive" } },
          { assignee: { contains: parsed.data.search, mode: "insensitive" } },
        ],
      } : {},
      select: {
        title: true,
        notes: true,
        status: true,
        priority: true,
        dueDate: true,
        assignee: true,
        project: { select: { name: true } },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    }),
    db.workProject.findMany({
      select: { name: true, status: true, tasks: { select: { status: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.workProgram.findMany({
      select: { name: true, notes: true, frequency: true, lastDoneAt: true, nextDueAt: true },
      orderBy: [{ nextDueAt: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const taskRows = tasks.map((task) => ({
    title: task.title,
    notes: task.notes,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
    assignee: task.assignee ?? "Unassigned",
    project: task.project?.name ?? "No project",
    overdue: Boolean(task.dueDate && task.dueDate < today.date && task.status !== "DONE"),
  }));

  const counts = taskRows.reduce(
    (total, task) => {
      total.total += 1;
      if (task.status === "TODO") total.todo += 1;
      else if (task.status === "DOING") total.doing += 1;
      else if (task.status === "DONE") total.done += 1;
      if (task.overdue) total.overdue += 1;
      if (task.priority === "HIGH" && task.status !== "DONE") total.highPriorityOpen += 1;
      return total;
    },
    { total: 0, todo: 0, doing: 0, done: 0, overdue: 0, highPriorityOpen: 0 }
  );

  const filtered = parsed.data.status === "ALL"
    ? taskRows
    : taskRows.filter((task) => task.status === parsed.data.status);
  const start = (parsed.data.page - 1) * parsed.data.pageSize;
  const selected = filtered.slice(start, start + parsed.data.pageSize);

  return NextResponse.json({
    date: today.iso,
    taskCounts: counts,
    projects: projects.map((project) => ({
      name: project.name,
      status: project.status,
      openTasks: project.tasks.filter((task) => task.status !== "DONE").length,
      completedTasks: project.tasks.filter((task) => task.status === "DONE").length,
    })),
    programs: programs.map((program) => ({
      name: program.name,
      frequency: program.frequency,
      nextDueAt: program.nextDueAt?.toISOString().slice(0, 10) ?? null,
      lastDoneAt: program.lastDoneAt?.toISOString().slice(0, 10) ?? null,
      notes: program.notes,
    })),
    statusFilter: parsed.data.status,
    resultCount: filtered.length,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    totalPages: Math.max(1, Math.ceil(filtered.length / parsed.data.pageSize)),
    hasMore: start + selected.length < filtered.length,
    tasks: selected,
    readOnly: true,
    message:
      "This is a read-only Work Hub report. It does not create, complete, reassign or delete tasks or programs.",
  });
}

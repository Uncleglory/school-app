import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

const prepareSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("PREPARE_CREATE_TASK"),
    title: z.string().trim().min(2).max(160),
    notes: z.string().trim().max(1000).optional(),
    priority: z.enum(["LOW", "NORMAL", "HIGH"]).default("NORMAL"),
    dueDate: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).optional(),
    projectName: z.string().trim().min(1).max(120).optional(),
    assignee: z.string().trim().min(1).max(120).optional(),
  }),
  z.object({
    action: z.literal("PREPARE_UPDATE_TASK_STATUS"),
    title: z.string().trim().min(2).max(160),
    projectName: z.string().trim().min(1).max(120).optional(),
    status: z.enum(["TODO", "DOING", "DONE"]),
  }),
]);
const commitSchema = z.object({ action: z.literal("COMMIT_WORK_HUB"), approvalToken: z.string().min(40).max(8000) });
type Prepared = { uid: string; sessionHash: string; exp: number; nonce: string; operation: "CREATE_TASK" | "UPDATE_TASK_STATUS"; data: Record<string, unknown> };
const bad = (message: string, status = 400) => NextResponse.json({ success: false, error: message }, { status });
const norm = (value: string) => value.trim().toLocaleLowerCase().replace(/\\s+/g, " ");

function approvalKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", secret).update("glory-work-hub-voice-v1").digest();
}
function sign(encoded: string) {
  return crypto.createHmac("sha256", approvalKey()).update(encoded).digest("base64url");
}
function createApproval(userId: string, sessionToken: string, operation: Prepared["operation"], data: Record<string, unknown>) {
  const payload: Prepared = {
    uid: userId,
    sessionHash: crypto.createHash("sha256").update(sessionToken).digest("base64url"),
    exp: Math.floor(Date.now() / 1000) + 180,
    nonce: crypto.randomBytes(24).toString("base64url"),
    operation,
    data,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
}
function verifyApproval(token: string, userId: string, sessionToken: string): Prepared | null {
  try {
    const [encoded, supplied, extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected = Buffer.from(sign(encoded));
    const actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Prepared;
    const sessionHash = crypto.createHash("sha256").update(sessionToken).digest("base64url");
    if (payload.uid !== userId || payload.sessionHash !== sessionHash || payload.exp * 1000 < Date.now() ||
      typeof payload.nonce !== "string" || !["CREATE_TASK", "UPDATE_TASK_STATUS"].includes(payload.operation)) return null;
    return payload;
  } catch { return null; }
}

async function prepare(userId: string, sessionToken: string, input: z.infer<typeof prepareSchema>) {
  if (input.action === "PREPARE_CREATE_TASK") {
    let project: { id: string; name: string } | null = null;
    if (input.projectName) {
      const matches = await db.workProject.findMany({
        where: { name: { equals: input.projectName, mode: "insensitive" } },
        select: { id: true, name: true },
        take: 3,
      });
      if (matches.length !== 1) return bad(matches.length ? "That project name is ambiguous. Please specify the exact project." : "I could not find that project.");
      project = matches[0];
    }
    let dueDate: Date | null = null;
    if (input.dueDate) {
      dueDate = new Date(input.dueDate + "T00:00:00.000Z");
      if (Number.isNaN(dueDate.getTime()) || dueDate.toISOString().slice(0, 10) !== input.dueDate) return bad("The due date is invalid.");
    }
    const data = {
      title: input.title,
      notes: input.notes ?? null,
      priority: input.priority,
      dueDate: input.dueDate ?? null,
      projectId: project?.id ?? null,
      projectName: project?.name ?? null,
      assignee: input.assignee ?? null,
    };
    return NextResponse.json({
      prepared: true,
      approvalToken: createApproval(userId, sessionToken, "CREATE_TASK", data),
      expiresInSeconds: 180,
      readback: { action: "create Work Hub task", title: data.title, notes: data.notes, priority: data.priority, dueDate: data.dueDate, project: data.projectName ?? "No project", assignee: data.assignee ?? "Unassigned", initialStatus: "TODO" },
      confirmationInstruction: "Read back the complete task details and ask for a clear spoken yes in the next turn. Do not commit in the same turn.",
    });
  }

  const where = {
    title: { equals: input.title, mode: "insensitive" as const },
    ...(input.projectName ? { project: { name: { equals: input.projectName, mode: "insensitive" as const } } } : {}),
  };
  const matches = await db.workTask.findMany({
    where,
    select: { id: true, title: true, status: true, project: { select: { name: true } }, assignee: true },
    take: 4,
  });
  if (matches.length !== 1) {
    return NextResponse.json({
      success: false,
      error: matches.length ? "More than one task has that exact title. Specify its project." : "I could not find a task with that exact title.",
      matches: matches.map((task) => ({ title: task.title, project: task.project?.name ?? "No project", status: task.status, assignee: task.assignee ?? "Unassigned" })),
    }, { status: 400 });
  }
  const task = matches[0];
  const data = { taskId: task.id, title: task.title, projectName: task.project?.name ?? null, previousStatus: task.status, status: input.status };
  return NextResponse.json({
    prepared: true,
    approvalToken: createApproval(userId, sessionToken, "UPDATE_TASK_STATUS", data),
    expiresInSeconds: 180,
    readback: { action: "update Work Hub task status", ...data },
    confirmationInstruction: "Read back the exact task, project, previous status and new status. Ask for a clear spoken yes in the next turn. Do not commit in the same turn.",
  });
}

async function commit(userId: string, sessionToken: string, token: string) {
  const approval = verifyApproval(token, userId, sessionToken);
  if (!approval) return bad("This approval is invalid, expired or belongs to another voice session. Nothing was changed.", 403);
  const marker = "[voice-work-hub-approval:" + approval.nonce + "]";
  try {
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
      const used = await tx.auditLog.findFirst({
        where: { action: "VOICE_WORK_HUB_APPROVAL_USED", meta: { path: ["marker"], equals: marker } },
        select: { id: true },
      });
      if (used) throw new Error("This approval has already been used. Nothing else was changed.");
      await tx.auditLog.create({ data: { actorId: userId, action: "VOICE_WORK_HUB_APPROVAL_USED", entity: "WorkTask", entityId: approval.nonce, meta: { marker } } });

      if (approval.operation === "CREATE_TASK") {
        const data = approval.data as { title: string; notes: string | null; priority: "LOW" | "NORMAL" | "HIGH"; dueDate: string | null; projectId: string | null; projectName: string | null; assignee: string | null };
        if (data.projectId) {
          const project = await tx.workProject.findUnique({ where: { id: data.projectId }, select: { id: true, name: true, status: true } });
          if (!project || project.status !== "ACTIVE") throw new Error("The selected project is no longer active. Nothing was created.");
        }
        const task = await tx.workTask.create({
          data: { title: data.title, notes: data.notes, priority: data.priority, dueDate: data.dueDate ? new Date(data.dueDate + "T00:00:00.000Z") : null, projectId: data.projectId, assignee: data.assignee, status: "TODO", createdById: userId },
          select: { title: true, status: true, priority: true },
        });
        await tx.auditLog.create({ data: { actorId: userId, action: "VOICE_WORK_TASK_CREATED", entity: "WorkTask", meta: { title: task.title, status: task.status, priority: task.priority, marker } } });
        return { message: "Work Hub task created: " + task.title + ". Status TODO, priority " + task.priority + "." };
      }

      const data = approval.data as { taskId: string; title: string; previousStatus: string; status: "TODO" | "DOING" | "DONE"; projectName: string | null };
      const current = await tx.workTask.findUnique({ where: { id: data.taskId }, select: { title: true, status: true } });
      if (!current || current.title !== data.title || current.status !== data.previousStatus) throw new Error("The task changed after preparation. Nothing was updated; please look it up again.");
      const task = await tx.workTask.update({
        where: { id: data.taskId },
        data: { status: data.status, completedAt: data.status === "DONE" ? new Date() : null },
        select: { title: true, status: true },
      });
      await tx.auditLog.create({ data: { actorId: userId, action: "VOICE_WORK_TASK_STATUS_UPDATED", entity: "WorkTask", entityId: data.taskId, meta: { previousStatus: data.previousStatus, status: data.status, marker } } });
      return { message: "Work Hub task " + task.title + " updated from " + data.previousStatus + " to " + task.status + "." };
    }, { isolationLevel: "Serializable" });
    revalidatePath("/dashboard/work-hub");
    return NextResponse.json({ success: true, message: result.message });
  } catch (error) {
    console.error("[voice-work-hub-write] failed", error);
    return bad(error instanceof Error ? error.message : "The approved Work Hub action failed. Check the task before retrying.", 409);
  }
}

export async function POST(req: Request) {
  const sessionToken = req.headers.get("x-voice-session") ?? "";
  const raw = await req.json().catch(() => null);
  const commitInput = commitSchema.safeParse(raw);
  if (commitInput.success) {
    const gate = await authorizeVoiceRequest(req, ["ADMIN", "MANAGER"]);
    if ("error" in gate) return gate.error;
    return commit(gate.caller.userId, sessionToken, commitInput.data.approvalToken);
  }
  const parsed = prepareSchema.safeParse(raw);
  if (!parsed.success) return bad("Invalid Work Hub voice action. Nothing was changed.");
  const gate = await authorizeVoiceRequest(req, ["ADMIN", "MANAGER"]);
  if ("error" in gate) return gate.error;
  return prepare(gate.caller.userId, sessionToken, parsed.data);
}

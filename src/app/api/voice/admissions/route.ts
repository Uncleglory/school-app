import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { getTeacherAssignments } from "@/server/teacher-access";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

const prepareSchema = z.object({
  action: z.literal("PREPARE_ADMISSION"),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  otherName: z.string().trim().max(80).optional(),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  className: z.string().trim().min(1).max(80).optional(),
  admissionNo: z.string().trim().min(1).max(40).optional(),
  address: z.string().trim().max(300).optional(),
  parentName: z.string().trim().max(160).optional(),
  parentPhone: z.string().trim().max(40).optional(),
  parentEmail: z.string().trim().email().max(160).optional(),
});
const commitSchema = z.object({ action: z.literal("COMMIT_ADMISSION"), approvalToken: z.string().min(40).max(8000) });
type AdmissionData = z.infer<typeof prepareSchema>;
type Signed = { uid: string; sessionHash: string; exp: number; nonce: string; data: Omit<AdmissionData, "action" | "className"> & { classId: string | null; className: string | null; admissionNo: string } };

const secret = () => {
  if (!process.env.AUTH_SECRET) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256", process.env.AUTH_SECRET).update("glory-voice-admission-v1").digest();
};
const sign = (value: string) => crypto.createHmac("sha256", secret()).update(value).digest("base64url");
const issue = (uid: string, session: string, data: Signed["data"]) => {
  const payload: Signed = { uid, sessionHash: crypto.createHash("sha256").update(session).digest("base64url"), exp: Math.floor(Date.now()/1000)+180, nonce: crypto.randomBytes(24).toString("base64url"), data };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
};
const verify = (token: string, uid: string, session: string): Signed | null => {
  try {
    const [encoded, supplied, extra] = token.split(".");
    if (!encoded || !supplied || extra) return null;
    const expected = Buffer.from(sign(encoded)), actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const p = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Signed;
    const hash = crypto.createHash("sha256").update(session).digest("base64url");
    if (p.uid !== uid || p.sessionHash !== hash || p.exp * 1000 < Date.now() || !p.nonce || !p.data) return null;
    return p;
  } catch { return null; }
};
const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });
const cleanName = (value?: string) => value?.trim().replace(/\s+/g, " ").toLocaleUpperCase() || null;

async function prepare(input: AdmissionData, uid: string, role: string, session: string) {
  let klass: { id: string; name: string } | null = null;
  if (input.className) {
    klass = await db.class.findFirst({ where: { name: { equals: input.className, mode: "insensitive" } }, select: { id: true, name: true } });
    if (!klass) return bad("I could not find that exact class.");
  }
  if (role === "TEACHER") {
    const assignments = await getTeacherAssignments(uid);
    if (!klass || !assignments.classIds.includes(klass.id)) return bad("Teachers may admit students only into their assigned classes.", 403);
  }
  const dob = new Date(input.dateOfBirth + "T00:00:00.000Z");
  if (Number.isNaN(dob.getTime()) || dob.toISOString().slice(0,10) !== input.dateOfBirth || dob.getTime() > Date.now()) return bad("The date of birth is invalid or in the future.");
  let admissionNo = input.admissionNo?.trim() || "";
  if (admissionNo) {
    if (await db.student.findUnique({ where: { admissionNo }, select: { id: true } })) return bad("That admission number already exists.");
  } else {
    const rows = await db.student.findMany({ select: { admissionNo: true } });
    let best: { prefix: string; num: number; width: number } | null = null;
    for (const row of rows) {
      const match = row.admissionNo.match(/^(.*?)(\d+)$/);
      if (!match) continue;
      const num = Number(match[2]);
      if (!best || num > best.num) best = { prefix: match[1], num, width: match[2].length };
    }
    admissionNo = best ? best.prefix + String(best.num + 1).padStart(best.width, "0") : "GS-" + new Date().getFullYear() + "-001";
    if (await db.student.findUnique({ where: { admissionNo }, select: { id: true } })) return bad("The next admission number is already in use. Please retry.");
  }
  const data: Signed["data"] = {
    firstName: cleanName(input.firstName) || "", lastName: cleanName(input.lastName) || "",
    otherName: cleanName(input.otherName) || undefined, gender: input.gender, dateOfBirth: input.dateOfBirth,
    classId: klass?.id || null, className: klass?.name || null, admissionNo,
    address: input.address?.trim() || undefined, parentName: cleanName(input.parentName) || undefined,
    parentPhone: input.parentPhone?.trim() || undefined, parentEmail: input.parentEmail?.trim().toLowerCase() || undefined,
  };
  return NextResponse.json({
    prepared: true, approvalToken: issue(uid, session, data), expiresInSeconds: 180,
    readback: { action: "register a new student", admissionNo, student: [data.firstName, data.otherName, data.lastName].filter(Boolean).join(" "), gender: data.gender, dateOfBirth: data.dateOfBirth, class: data.className || "Not assigned to a class", parentOrGuardian: data.parentName || "Not supplied", parentPhone: data.parentPhone || "Not supplied", parentEmail: data.parentEmail || "Not supplied", address: data.address || "Not supplied" },
    confirmationInstruction: "Read every field back accurately and ask for a clear spoken yes in the next turn. Do not commit in the same turn.",
  });
}

async function commit(token: string, uid: string, role: string, session: string) {
  const approval = verify(token, uid, session);
  if (!approval) return bad("This admission approval is invalid, expired or belongs to another voice session. Nothing was saved.", 403);
  const marker = "[voice-admission:" + approval.nonce + "]";
  try {
    const student = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
      const used = await tx.auditLog.findFirst({ where: { action: "VOICE_ADMISSION_APPROVAL_USED", meta: { path: ["marker"], equals: marker } }, select: { id: true } });
      if (used) throw new Error("This admission approval has already been used.");
      await tx.auditLog.create({ data: { actorId: uid, action: "VOICE_ADMISSION_APPROVAL_USED", entity: "VoiceAdmissionApproval", entityId: approval.nonce, meta: { marker } } });
      if (approval.data.classId) {
        const klass = await tx.class.findUnique({ where: { id: approval.data.classId }, select: { id: true, name: true } });
        if (!klass || klass.name !== approval.data.className) throw new Error("The selected class has changed. Nothing was saved.");
      }
      if (role === "TEACHER") {
        const assignments = await getTeacherAssignments(uid);
        if (!approval.data.classId || !assignments.classIds.includes(approval.data.classId)) throw new Error("Your class assignment has changed. Nothing was saved.");
      } else if (!["ADMIN", "MANAGER", "REGISTRAR"].includes(role)) throw new Error("Your role cannot register students.");
      const exists = await tx.student.findUnique({ where: { admissionNo: approval.data.admissionNo }, select: { id: true } });
      if (exists) throw new Error("The admission number has already been used. Nothing was saved.");
      const created = await tx.student.create({ data: {
        admissionNo: approval.data.admissionNo, firstName: approval.data.firstName, lastName: approval.data.lastName,
        otherName: approval.data.otherName || null, gender: approval.data.gender, dateOfBirth: new Date(approval.data.dateOfBirth + "T00:00:00.000Z"),
        address: approval.data.address || null, classId: approval.data.classId, parentName: approval.data.parentName || null,
        parentPhone: approval.data.parentPhone || null, parentEmail: approval.data.parentEmail || null, status: "ACTIVE",
      }, select: { id: true, admissionNo: true, firstName: true, lastName: true, otherName: true, class: { select: { name: true } } } });
      await tx.auditLog.create({ data: { actorId: uid, action: "VOICE_STUDENT_ADMITTED", entity: "Student", entityId: created.id, meta: { admissionNo: created.admissionNo, className: created.class?.name || null, marker } } });
      return created;
    }, { isolationLevel: "Serializable" });
    // Preserve the normal admission flow: best-effort auto-invoicing for released class fee structures.
    if (student.class?.name) {
      try {
        const saved = await db.student.findUnique({ where: { id: student.id }, select: { id: true, classId: true, status: true } });
        if (saved?.classId && saved.status === "ACTIVE") {
          const structures = await db.feeStructure.findMany({ where: { autoGenerate: true, OR: [{ classId: saved.classId }, { classId: null, invoices: { some: { student: { classId: saved.classId } } } }], invoices: { some: {} } } });
          const existing = await db.invoice.findMany({ where: { studentId: saved.id, feeStructureId: { in: structures.map(item => item.id) } }, select: { feeStructureId: true } });
          const have = new Set(existing.map(item => item.feeStructureId));
          const year = new Date().getFullYear(); const prefix = "INV-" + year + "-";
          const last = await db.invoice.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: "desc" }, select: { number: true } });
          let sequence = last ? parseInt(last.number.slice(prefix.length), 10) || 0 : 0;
          for (const fee of structures) {
            if (have.has(fee.id)) continue;
            sequence += 1;
            await db.invoice.create({ data: { number: prefix + String(sequence).padStart(5, "0"), studentId: saved.id, feeStructureId: fee.id, termId: fee.termId, description: fee.name, amount: fee.amount, amountPaid: 0, status: "UNPAID", dueDate: fee.dueDate } });
          }
        }
      } catch (error) { console.error("[voice-admission] auto-invoice failed", { studentId: student.id, error }); }
    }
    try {
      const recipients = await db.user.findMany({ where: { role: { in: ["ADMIN", "MANAGER", "REGISTRAR"] }, isActive: true }, select: { id: true } });
      const fullName = [student.lastName, student.firstName, student.otherName].filter(Boolean).join(" ");
      if (recipients.length) await db.notification.createMany({ data: recipients.map(user => ({ userId: user.id, type: "GENERAL", title: "[ADMISSION] New student admitted — " + fullName, message: fullName + " has been registered with admission number " + student.admissionNo + ".", link: "/dashboard/students/" + student.id })) });
    } catch (error) { console.error("[voice-admission] notification failed", { studentId: student.id, error }); }
    revalidatePath("/dashboard/students"); revalidatePath("/dashboard/notifications"); revalidatePath("/dashboard/fees"); revalidatePath("/dashboard");
    return NextResponse.json({ success: true, message: "Student " + [student.firstName, student.otherName, student.lastName].filter(Boolean).join(" ") + " was registered with admission number " + student.admissionNo + (student.class?.name ? " in " + student.class.name : "") + "." });
  } catch (error) {
    console.error("[voice-admission] failed", error);
    return bad(error instanceof Error ? error.message : "Admission failed. Check the student register before retrying.", 409);
  }
}

export async function POST(req: Request) {
  const sessionToken = req.headers.get("x-voice-session") || "";
  const raw = await req.json().catch(() => null);
  const commitInput = commitSchema.safeParse(raw);
  if (commitInput.success) {
    const gate = await authorizeVoiceRequest(req, ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"]);
    if ("error" in gate) return gate.error;
    return commit(commitInput.data.approvalToken, gate.caller.userId, gate.caller.role, sessionToken);
  }
  const input = prepareSchema.safeParse(raw);
  if (!input.success) return bad("Invalid admission details. Nothing was saved.");
  const gate = await authorizeVoiceRequest(req, ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER"]);
  if ("error" in gate) return gate.error;
  return prepare(input.data, gate.caller.userId, gate.caller.role, sessionToken);
}

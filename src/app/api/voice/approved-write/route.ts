import { NextResponse } from "next/server";
import { z } from "zod";
import { AttendanceStatus, Prisma } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { createVoiceWriteApproval, verifyVoiceWriteApproval, type VoiceWritePayload } from "@/lib/voice-write-approval";
import { getTeacherAssignments, teacherHasSubjectAssignment } from "@/server/teacher-access";
import { gradeFor } from "@/lib/quick-mark";
import { revalidatePath } from "next/cache";
import { notifyAbsence } from "@/lib/notify";

export const dynamic = "force-dynamic";
const attendanceSchema = z.object({
  action: z.literal("PREPARE_ATTENDANCE"),
  classId: z.string().min(1),
  date: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/),
  entries: z.array(z.object({
    studentId: z.string().min(1),
    status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED", "HALF_DAY"]),
    note: z.string().max(300).optional(),
  })).min(1).max(100),
});
const resultsSchema = z.object({
  action: z.literal("PREPARE_RESULTS"),
  examId: z.string().min(1),
  classId: z.string().min(1),
  entries: z.array(z.object({
    studentId: z.string().min(1),
    subjectId: z.string().min(1),
    score: z.number().finite().min(0).max(100),
    remark: z.string().max(300).optional(),
  })).min(1).max(300),
});
const commitSchema = z.object({ action: z.literal("COMMIT"), approvalToken: z.string().min(30).max(16000) });

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message, success: false }, { status });
}
function unique(values: string[]) { return new Set(values).size === values.length; }

async function prepareAttendance(userId: string, role: string, input: z.infer<typeof attendanceSchema>, sessionToken: string) {
  const date = new Date(input.date + "T00:00:00.000Z");
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 86400000) return bad("Attendance date is invalid or in the future.");
  const ids = input.entries.map((item) => item.studentId);
  if (!unique(ids)) return bad("A student appears more than once in this attendance batch.");
  if (role === "TEACHER") {
    const assignments = await getTeacherAssignments(userId);
    if (!assignments.classIds.includes(input.classId)) return bad("Teachers may mark attendance only for their assigned/form classes.", 403);
  } else if (!["ADMIN", "MANAGER", "REGISTRAR"].includes(role)) return bad("Your role cannot mark student attendance.", 403);
  const students = await db.student.findMany({
    where: { id: { in: ids }, classId: input.classId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, class: { select: { name: true } } },
  });
  if (students.length !== ids.length) return bad("Every selected student must be active and belong to the selected class.");
  const klass = await db.class.findUnique({ where: { id: input.classId }, select: { name: true } });
  if (!klass) return bad("Class not found.");
  const write: VoiceWritePayload = { kind: "STUDENT_ATTENDANCE", classId: input.classId, date: input.date, entries: input.entries };
  const approvalToken = createVoiceWriteApproval(userId, sessionToken, write);
  const labels = input.entries.map((entry) => {
    const student = students.find((s) => s.id === entry.studentId)!;
    return { student: student.lastName + " " + student.firstName, status: entry.status, note: entry.note || null };
  });
  return NextResponse.json({
    prepared: true, approvalToken, expiresInSeconds: 180,
    readback: { action: "mark student attendance", class: klass.name, date: input.date, count: labels.length, entries: labels },
    confirmationInstruction: "Read the class, date, each student and status aloud. Ask the administrator to say yes. Do not commit before a clear yes.",
  });
}

async function prepareResults(userId: string, role: string, input: z.infer<typeof resultsSchema>, sessionToken: string) {
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(role)) return bad("Your role cannot enter examination results.", 403);
  const keys = input.entries.map((e) => e.studentId + ":" + e.subjectId);
  if (!unique(keys)) return bad("A student and subject pair appears more than once.");
  const [exam, klass, students, classSubjects] = await Promise.all([
    db.exam.findUnique({ where: { id: input.examId }, select: { id: true, name: true, isPublished: true } }),
    db.class.findUnique({ where: { id: input.classId }, select: { id: true, name: true } }),
    db.student.findMany({ where: { id: { in: [...new Set(input.entries.map(e => e.studentId))] }, classId: input.classId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true } }),
    db.classSubject.findMany({ where: { classId: input.classId }, select: { subjectId: true, subject: { select: { name: true } } } }),
  ]);
  if (!exam || !klass) return bad("Examination or class not found.");
  if (exam.isPublished) return bad("This examination's results are already published. Voice entry is blocked.");
  const studentIds = [...new Set(input.entries.map(e => e.studentId))];
  if (students.length !== studentIds.length) return bad("Every student must be active and belong to the selected class.");
  let allowedSubjectIds = classSubjects.map(s => s.subjectId);
  if (allowedSubjectIds.length === 0 && role !== "TEACHER") allowedSubjectIds = (await db.subject.findMany({select:{id:true}})).map(s=>s.id);
  if (role === "TEACHER") {
    const assignments = await getTeacherAssignments(userId);
    if (!assignments.classIds.includes(input.classId)) return bad("You can only enter results for your assigned classes.", 403);
    allowedSubjectIds = allowedSubjectIds.filter(id => teacherHasSubjectAssignment(assignments, input.classId, id));
  }
  if (input.entries.some(e => !allowedSubjectIds.includes(e.subjectId))) return bad("One or more subjects are not assigned to this class or teacher.");
  const subjects = await db.subject.findMany({ where: { id: { in: [...new Set(input.entries.map(e=>e.subjectId))] } }, select: { id: true, name: true } });
  const write: VoiceWritePayload = { kind: "EXAM_RESULTS", examId: input.examId, classId: input.classId, entries: input.entries };
  const approvalToken = createVoiceWriteApproval(userId, sessionToken, write);
  const labels = input.entries.map(e => ({
    student: (() => { const s=students.find(x=>x.id===e.studentId)!; return s.lastName+" "+s.firstName; })(),
    subject: subjects.find(s=>s.id===e.subjectId)?.name || "Subject",
    score: e.score, grade: gradeFor(e.score), remark: e.remark || null,
  }));
  return NextResponse.json({ prepared:true, approvalToken, expiresInSeconds:180,
    readback:{ action:"enter examination results", exam:exam.name, class:klass.name, count:labels.length, entries:labels },
    confirmationInstruction:"Read the exam, class, every student, subject and score aloud. Ask for a clear yes. Do not commit before confirmation." });
}

async function commitWrite(userId: string, role: string, sessionToken: string, token: string) {
  const approval = verifyVoiceWriteApproval(token, userId, sessionToken);
  if (!approval) return bad("This approval is invalid, expired or belongs to another voice session. Nothing was changed.", 403);
  const marker = "[voice-write-approval:" + approval.nonce + "]";
  try {
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
      const used = await tx.auditLog.findFirst({ where: { action: "VOICE_WRITE_APPROVAL_USED", meta: { path: ["marker"], equals: marker } }, select: { id: true } });
      if (used) throw new Error("This approval has already been used. Nothing else was changed.");
      await tx.auditLog.create({data:{actorId:userId,action:"VOICE_WRITE_APPROVAL_USED",entity:"VoiceWriteApproval",entityId:approval.nonce,meta:{marker}}});
      const alerts: {recipientEmail?:string|null;recipientPhone?:string|null;studentName:string;status:string;date:string;note?:string;forParent?:boolean;recipientUserId?:string}[] = [];
      const write = approval.write;
      if (write.kind === "STUDENT_ATTENDANCE") {
        if (!["ADMIN","MANAGER","REGISTRAR","TEACHER"].includes(role)) throw new Error("Your role can no longer mark attendance.");
        const date = new Date(write.date + "T00:00:00.000Z");
        if (date.getTime() > Date.now() + 86400000) throw new Error("Attendance date is in the future.");
        if (role === "TEACHER") {
          const assignments = await getTeacherAssignments(userId);
          if (!assignments.classIds.includes(write.classId)) throw new Error("Your class assignment has changed.");
        }
        const ids = write.entries.map(e=>e.studentId);
        const students = await tx.student.findMany({ where:{id:{in:ids},classId:write.classId,status:"ACTIVE"}, include:{guardians:{include:{parent:{include:{user:true}}}}} });
        if (students.length !== ids.length) throw new Error("Student/class membership changed. Nothing was recorded.");
        for (const entry of write.entries) {
          const student = students.find(s=>s.id===entry.studentId)!;
          const previous = await tx.studentAttendance.findUnique({where:{studentId_date:{studentId:entry.studentId,date}},select:{status:true}});
          const changed = !previous || previous.status !== entry.status;
          await tx.studentAttendance.upsert({
            where:{studentId_date:{studentId:entry.studentId,date}},
            update:{status:entry.status,note:entry.note || null,markedById:userId},
            create:{studentId:entry.studentId,date,status:entry.status,note:entry.note || null,markedById:userId},
          });
          if (changed && (entry.status==="ABSENT" || entry.status==="LATE")) {
            const label = entry.status==="ABSENT" ? "absent" : "late";
            const fullName = student.firstName+" "+student.lastName;
            const admins = await tx.user.findMany({where:{role:"ADMIN",isActive:true},select:{id:true,email:true}});
            for (const admin of admins) {
              await tx.notification.create({data:{userId:admin.id,type:"ABSENCE_ALERT",title:"Student "+label+": "+fullName,message:fullName+" was marked "+label+" on "+write.date+(entry.note ? ". Note: "+entry.note : ""),link:"/dashboard/attendance?date="+write.date}});
              if (entry.status === "ABSENT" && admin.email && !admin.email.toLowerCase().endsWith(".local")) alerts.push({recipientEmail:admin.email,recipientUserId:admin.id,studentName:fullName,status:label,date:write.date,note:entry.note});
            }
            for (const guardian of student.guardians) {
              await tx.notification.create({data:{userId:guardian.parent.userId,type:"ABSENCE_ALERT",title:"Your child was marked "+label,message:fullName+" was marked "+label+" on "+write.date+(entry.note ? ". Note: "+entry.note : ""),link:"/dashboard/attendance?date="+write.date}});
              alerts.push({recipientEmail:guardian.parent.user.email,recipientPhone:guardian.parent.user.phone,recipientUserId:guardian.parent.userId,studentName:fullName,status:label,date:write.date,note:entry.note,forParent:true});
            }
            const accountEmails = new Set(student.guardians.map(g=>g.parent.user.email.toLowerCase()));
            const accountPhones = new Set(student.guardians.map(g=>(g.parent.user.phone || "").replace(/\\D/g,"").slice(-10)).filter(Boolean));
            const directEmail = student.parentEmail?.trim().toLowerCase() || null;
            const directPhone = student.parentPhone?.trim() || null;
            const phoneDigits = (directPhone || "").replace(/\\D/g,"").slice(-10);
            if ((directEmail && !accountEmails.has(directEmail)) || (directPhone && !accountPhones.has(phoneDigits))) {
              alerts.push({recipientEmail:directEmail && !accountEmails.has(directEmail) ? directEmail : null,recipientPhone:directPhone && !accountPhones.has(phoneDigits) ? directPhone : null,studentName:fullName,status:label,date:write.date,note:entry.note,forParent:true});
            }
          }
        }
        await tx.auditLog.create({data:{actorId:userId,action:"VOICE_STUDENT_ATTENDANCE_MARKED",entity:"StudentAttendance",entityId:write.classId,meta:{date:write.date,count:write.entries.length,marker}}});
        return {kind:write.kind,count:write.entries.length,alerts};
      }
      if (!["ADMIN","MANAGER","TEACHER"].includes(role)) throw new Error("Your role can no longer enter results.");
      const exam = await tx.exam.findUnique({where:{id:write.examId},select:{id:true,name:true,isPublished:true}});
      if (!exam || exam.isPublished) throw new Error("Exam is missing or published. No scores were changed.");
      const ids = [...new Set(write.entries.map(e=>e.studentId))];
      const students = await tx.student.findMany({where:{id:{in:ids},classId:write.classId,status:"ACTIVE"},select:{id:true}});
      if (students.length!==ids.length) throw new Error("Student/class membership changed. No scores were saved.");
      const classSubjects = await tx.classSubject.findMany({where:{classId:write.classId},select:{subjectId:true}});
      let allowed = classSubjects.map(x=>x.subjectId);
      if (allowed.length===0 && role!=="TEACHER") allowed=(await tx.subject.findMany({select:{id:true}})).map(x=>x.id);
      if (role==="TEACHER") {
        const assignments=await getTeacherAssignments(userId);
        if (!assignments.classIds.includes(write.classId)) throw new Error("Your class assignment has changed.");
        allowed=allowed.filter(id=>teacherHasSubjectAssignment(assignments,write.classId,id));
      }
      if (write.entries.some(e=>!allowed.includes(e.subjectId))) throw new Error("A subject is no longer assigned. No scores were saved.");
      const resultIds=[];
      for (const entry of write.entries) {
        await tx.examResult.upsert({
          where:{examId_studentId_subjectId:{examId:write.examId,studentId:entry.studentId,subjectId:entry.subjectId}},
          update:{score:new Decimal(entry.score),maxScore:new Decimal(100),grade:gradeFor(entry.score),remark:entry.remark || null,enteredById:userId,caScore:null,objectiveScore:null,theoryScore:null,objectiveMax:null,theoryMax:null},
          create:{examId:write.examId,studentId:entry.studentId,subjectId:entry.subjectId,score:new Decimal(entry.score),maxScore:new Decimal(100),grade:gradeFor(entry.score),remark:entry.remark || null,enteredById:userId},
        });
        resultIds.push(entry.studentId+":"+entry.subjectId);
      }
      await tx.auditLog.create({data:{actorId:userId,action:"VOICE_EXAM_RESULTS_SAVED",entity:"ExamResult",entityId:write.examId,meta:{classId:write.classId,count:resultIds.length,marker}}});
      return {kind:write.kind,count:resultIds.length,exam:exam.name,alerts:[]};
    }
    ,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if (result.kind === "STUDENT_ATTENDANCE") {
      for (const alert of result.alerts) {
        notifyAbsence(alert).catch((error) => console.error("[voice-attendance-notification] failed", error));
      }
    }
    revalidatePath("/dashboard/attendance"); revalidatePath("/dashboard/exams"); revalidatePath("/dashboard/results"); revalidatePath("/dashboard/reports");
    return NextResponse.json({success:true,kind:result.kind,count:result.count,message:result.kind==="STUDENT_ATTENDANCE" ? result.count+" student attendance records saved." : result.count+" examination scores saved for "+result.exam+"."});
  } catch (error) {
    console.error("[voice] approved write failed",error);
    return bad(error instanceof Error ? error.message : "The approved action failed. Check the School Hub before retrying.",409);
  }
}

export async function POST(req: Request) {
  const sessionToken = req.headers.get("x-voice-session") ?? "";
  const raw = await req.json().catch(()=>null);
  const commit = commitSchema.safeParse(raw);
  if (commit.success) {
    const gate = await authorizeVoiceRequest(req, ["ADMIN","MANAGER","REGISTRAR","TEACHER"]);
    if ("error" in gate) return gate.error;
    return commitWrite(gate.caller.userId,gate.caller.role,sessionToken,commit.data.approvalToken);
  }
  const attendance = attendanceSchema.safeParse(raw);
  if (attendance.success) {
    const gate = await authorizeVoiceRequest(req, ["ADMIN","MANAGER","REGISTRAR","TEACHER"]);
    if ("error" in gate) return gate.error;
    return prepareAttendance(gate.caller.userId,gate.caller.role,attendance.data,sessionToken);
  }
  const results = resultsSchema.safeParse(raw);
  if (results.success) {
    const gate = await authorizeVoiceRequest(req, ["ADMIN","MANAGER","TEACHER"]);
    if ("error" in gate) return gate.error;
    return prepareResults(gate.caller.userId,gate.caller.role,results.data,sessionToken);
  }
  return bad("Invalid voice write request. Nothing was changed.");
}

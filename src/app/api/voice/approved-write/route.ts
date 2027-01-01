import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { db } from "@/lib/db";
import { sendPushToUser } from "@/lib/web-push";
import { authorizeVoiceRequest, lagosToday } from "@/lib/voice-agent";
import { createVoiceWriteApproval, verifyVoiceWriteApproval, type VoiceWritePayload } from "@/lib/voice-write-approval";
import { getTeacherAssignments, teacherHasSubjectAssignment } from "@/server/teacher-access";
import { gradeFor } from "@/lib/quick-mark";
import { notifyAbsence } from "@/lib/notify";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
const attendanceSchema = z.object({
  action:z.literal("PREPARE_ATTENDANCE"), className:z.string().trim().min(1).max(80),
  date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  entries:z.array(z.object({admissionNo:z.string().trim().min(1).max(40),status:z.enum(["PRESENT","ABSENT","LATE","EXCUSED","HALF_DAY"]),note:z.string().max(300).optional()})).min(1).max(100),
});
const staffAttendanceSchema = z.object({
  action:z.literal("PREPARE_STAFF_ATTENDANCE"),
  date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  entries:z.array(z.object({
    staffNo:z.string().trim().min(1).max(40),
    status:z.enum(["PRESENT","ABSENT","LATE","EXCUSED","HALF_DAY"]),
    checkIn:z.string().datetime().optional(),
    checkOut:z.string().datetime().optional(),
    note:z.string().max(300).optional(),
  })).min(1).max(100),
});
const resultsSchema = z.object({
  action:z.literal("PREPARE_RESULTS"), className:z.string().trim().min(1).max(80),
  examName:z.string().trim().min(1).max(120).optional(),
  entries:z.array(z.object({admissionNo:z.string().trim().min(1).max(40),subjectName:z.string().trim().min(1).max(100),score:z.number().finite().min(0).max(100),remark:z.string().max(300).optional()} )).min(1).max(100),
});
const commitSchema=z.object({action:z.literal("COMMIT"),approvalToken:z.string().min(30).max(16000)});
const bad=(message:string,status=400)=>NextResponse.json({success:false,error:message},{status});
const norm=(s:string)=>s.trim().toLocaleLowerCase().replace(/\s+/g," ");
const unique=(values:string[])=>new Set(values).size===values.length;

async function prepareAttendance(userId:string,role:string,input:z.infer<typeof attendanceSchema>,sessionToken:string) {
  const date=input.date ?? lagosToday().iso;
  const dateValue=new Date(date+"T00:00:00.000Z");
  if(Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0,10)!==date || dateValue.getTime()>Date.now()+86400000) return bad("Attendance date is invalid or in the future.");
  const admissionNos=input.entries.map(e=>e.admissionNo);
  if(!unique(admissionNos)) return bad("An admission number appears more than once in this attendance batch.");
  const klass=await db.class.findFirst({where:{name:{equals:input.className,mode:"insensitive"}},select:{id:true,name:true}});
  if(!klass) return bad("I could not find that exact class in School Hub.");
  if(role==="TEACHER") {
    const assignments=await getTeacherAssignments(userId);
    if(!assignments.classIds.includes(klass.id)) return bad("Teachers may mark attendance only for their assigned/form-teacher classes.",403);
  } else if(!["ADMIN","MANAGER","REGISTRAR"].includes(role)) return bad("Your role cannot mark student attendance.",403);
  const students=await db.student.findMany({where:{admissionNo:{in:admissionNos},classId:klass.id,status:"ACTIVE"},select:{id:true,admissionNo:true,firstName:true,lastName:true,otherName:true}});
  if(students.length!==admissionNos.length) return bad("One or more admission numbers do not match active students in "+klass.name+". Nothing was prepared.");
  const existingRows=await db.studentAttendance.findMany({where:{studentId:{in:students.map(s=>s.id)},date:dateValue},select:{studentId:true,status:true}});
  const existingByStudent=new Map(existingRows.map(row=>[row.studentId,row.status]));
  const entries=input.entries.map(e=>{
    const s=students.find(x=>x.admissionNo===e.admissionNo)!;
    return {studentId:s.id,status:e.status,note:e.note,student:[s.firstName,s.otherName,s.lastName].filter(Boolean).join(" "),admissionNo:s.admissionNo,previousStatus:existingByStudent.get(s.id)??null};
  });
  const write:VoiceWritePayload={kind:"STUDENT_ATTENDANCE",classId:klass.id,date,entries:entries.map(e=>({studentId:e.studentId,status:e.status,note:e.note}))};
  return NextResponse.json({prepared:true,approvalToken:createVoiceWriteApproval(userId,sessionToken,write),expiresInSeconds:180,
    readback:{action:"mark student attendance",class:klass.name,date,count:entries.length,entries:entries.map(e=>({student:e.student,admissionNo:e.admissionNo,previousStatus:e.previousStatus,willReplaceExisting:e.previousStatus!==null,status:e.status,note:e.note||null}))},
    confirmationInstruction:"Read the class, date, each student and attendance status aloud. Ask for a clear yes. Do not commit before confirmation."});
}

async function prepareStaffAttendance(userId:string,role:string,input:z.infer<typeof staffAttendanceSchema>,sessionToken:string) {
  if(!["ADMIN","MANAGER"].includes(role)) return bad("Only administrators and managers can mark staff attendance.",403);
  const date=input.date ?? lagosToday().iso;
  const dateValue=new Date(date+"T00:00:00.000Z");
  if(Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0,10)!==date || dateValue.getTime()>Date.now()+86400000) return bad("Staff attendance date is invalid or in the future.");
  const staffNos=input.entries.map(e=>e.staffNo);
  if(!unique(staffNos)) return bad("A staff number appears more than once in this attendance batch.");
  const staff=await db.staff.findMany({where:{staffNo:{in:staffNos}},select:{id:true,staffNo:true,position:true,user:{select:{firstName:true,lastName:true}}}});
  if(staff.length!==staffNos.length) return bad("One or more staff numbers do not match the staff register.");
  const existing=await db.staffAttendance.findMany({where:{staffId:{in:staff.map(s=>s.id)},date:dateValue},select:{staffId:true,status:true}});
  const previousByStaff=new Map(existing.map(row=>[row.staffId,row.status]));
  const entries=input.entries.map(e=>{
    const s=staff.find(x=>x.staffNo===e.staffNo)!;
    return {staffId:s.id,staffNo:s.staffNo,name:s.user.firstName+" "+s.user.lastName,position:s.position||"Staff",status:e.status,checkIn:e.checkIn,checkOut:e.checkOut,note:e.note,previousStatus:previousByStaff.get(s.id)??null};
  });
  const write:VoiceWritePayload={kind:"STAFF_ATTENDANCE",date,entries:entries.map(e=>({staffId:e.staffId,status:e.status,checkIn:e.checkIn,checkOut:e.checkOut,note:e.note}))};
  return NextResponse.json({prepared:true,approvalToken:createVoiceWriteApproval(userId,sessionToken,write),expiresInSeconds:180,
    readback:{action:"mark staff attendance",date,count:entries.length,entries:entries.map(e=>({staff:e.name,staffNo:e.staffNo,position:e.position,previousStatus:e.previousStatus,willReplaceExisting:e.previousStatus!==null,status:e.status,checkIn:e.checkIn||null,checkOut:e.checkOut||null,note:e.note||null}))},
    confirmationInstruction:"Read the date, staff names, staff numbers and attendance statuses aloud. Mention previous statuses where present. Ask for a clear yes before committing."});
}

async function prepareResults(userId:string,role:string,input:z.infer<typeof resultsSchema>,sessionToken:string) {
  if(!["ADMIN","MANAGER","TEACHER"].includes(role)) return bad("Your role cannot enter examination results.",403);
  const keys=input.entries.map(e=>e.admissionNo+":"+norm(e.subjectName));
  if(!unique(keys)) return bad("A student and subject appears more than once.");
  const klass=await db.class.findFirst({where:{name:{equals:input.className,mode:"insensitive"}},select:{id:true,name:true}});
  if(!klass) return bad("I could not find that exact class in School Hub.");
  let exam;
  if(input.examName) {
    const matches=await db.exam.findMany({where:{name:{contains:input.examName,mode:"insensitive"}},include:{term:{select:{name:true}},academicYear:{select:{name:true}}},orderBy:{startDate:"desc"},take:10});
    const exact=matches.filter(e=>norm(e.name)===norm(input.examName!));
    if(exact.length!==1) return bad(exact.length>1?"More than one examination has that name. Please specify its term or year.":"I could not find that exact examination.");
    exam=exact[0];
  } else {
    const activeTerm=await db.term.findFirst({where:{isActive:true},orderBy:{startDate:"desc"},select:{id:true}});
    if(!activeTerm) return bad("There is no active term. Specify the examination name.");
    exam=await db.exam.findFirst({where:{termId:activeTerm.id},include:{term:{select:{name:true}},academicYear:{select:{name:true}}},orderBy:{startDate:"desc"}});
    if(!exam) return bad("There is no examination in the active term. Specify the examination name.");
  }
  if(exam.isPublished) return bad("Results for "+exam.name+" have already been published. Voice entry is blocked.");
  const admissionNos=input.entries.map(e=>e.admissionNo);
  const students=await db.student.findMany({where:{admissionNo:{in:[...new Set(admissionNos)]},classId:klass.id,status:"ACTIVE"},select:{id:true,admissionNo:true,firstName:true,lastName:true,otherName:true}});
  if(students.length!==new Set(admissionNos).size) return bad("One or more admission numbers do not match active students in "+klass.name+".");
  const classSubjects=await db.classSubject.findMany({where:{classId:klass.id},include:{subject:{select:{id:true,name:true}}}});
  let available=classSubjects.map(s=>s.subject);
  if(!available.length && role!=="TEACHER") available=await db.subject.findMany({select:{id:true,name:true}});
  if(role==="TEACHER") {
    const assignments=await getTeacherAssignments(userId);
    if(!assignments.classIds.includes(klass.id)) return bad("You can only enter results for your assigned classes.",403);
    available=available.filter(s=>teacherHasSubjectAssignment(assignments,klass.id,s.id));
  }
  const entries=[];
  for(const e of input.entries) {
    const student=students.find(s=>s.admissionNo===e.admissionNo)!;
    const subjectMatches=available.filter(s=>norm(s.name)===norm(e.subjectName));
    if(subjectMatches.length!==1) return bad(subjectMatches.length>1?"The subject name is ambiguous.":"Subject "+e.subjectName+" is not assigned to "+klass.name+".");
    entries.push({studentId:student.id,subjectId:subjectMatches[0].id,score:e.score,remark:e.remark,student:[student.firstName,student.otherName,student.lastName].filter(Boolean).join(" "),subject:subjectMatches[0].name,admissionNo:student.admissionNo});
  }
  const existingRows=await db.examResult.findMany({
    where:{examId:exam.id,studentId:{in:[...new Set(entries.map(e=>e.studentId))]},subjectId:{in:[...new Set(entries.map(e=>e.subjectId))]}},
    select:{studentId:true,subjectId:true,score:true,grade:true},
  });
  const existingByKey=new Map(existingRows.map(row=>[row.studentId+":"+row.subjectId,{score:row.score.toNumber(),grade:row.grade}]));
  const write:VoiceWritePayload={kind:"EXAM_RESULTS",examId:exam.id,classId:klass.id,entries:entries.map(e=>({studentId:e.studentId,subjectId:e.subjectId,score:e.score,remark:e.remark}))};
  return NextResponse.json({prepared:true,approvalToken:createVoiceWriteApproval(userId,sessionToken,write),expiresInSeconds:180,
    readback:{action:"enter examination results",exam:exam.name,term:exam.term?.name??"No term",academicYear:exam.academicYear.name,class:klass.name,count:entries.length,
      entries:entries.map(e=>({student:e.student,admissionNo:e.admissionNo,subject:e.subject,previousScore:existingByKey.get(e.studentId+":"+e.subjectId)?.score??null,previousGrade:existingByKey.get(e.studentId+":"+e.subjectId)?.grade??null,willReplaceExisting:existingByKey.has(e.studentId+":"+e.subjectId),score:e.score,grade:gradeFor(e.score),remark:e.remark||null}))},
    confirmationInstruction:"Read the exam, term, academic year, class, each student, subject and score aloud. Ask for a clear yes. Do not commit before confirmation."});
}

async function commitWrite(userId:string,role:string,sessionToken:string,token:string) {
  const approval=verifyVoiceWriteApproval(token,userId,sessionToken);
  if(!approval) return bad("This approval is invalid, expired or belongs to another voice session. Nothing was changed.",403);
  const marker="[voice-write-approval:"+approval.nonce+"]";
  try {
    const result=await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${approval.nonce}))`;
      const used=await tx.auditLog.findFirst({where:{action:"VOICE_WRITE_APPROVAL_USED",meta:{path:["marker"],equals:marker}},select:{id:true}});
      if(used) throw new Error("This approval has already been used. Nothing else was changed.");
      await tx.auditLog.create({data:{actorId:userId,action:"VOICE_WRITE_APPROVAL_USED",entity:"VoiceWriteApproval",entityId:approval.nonce,meta:{marker}}});
      const write=approval.write;
      if(write.kind==="STUDENT_ATTENDANCE") {
        if(!["ADMIN","MANAGER","REGISTRAR","TEACHER"].includes(role)) throw new Error("Your role can no longer mark attendance.");
        const date=new Date(write.date+"T00:00:00.000Z");
        if(date.getTime()>Date.now()+86400000) throw new Error("Attendance date is in the future.");
        if(role==="TEACHER") {
          const assignments=await getTeacherAssignments(userId);
          if(!assignments.classIds.includes(write.classId)) throw new Error("Your class assignment has changed.");
        }
        const ids=write.entries.map(e=>e.studentId);
        const students=await tx.student.findMany({where:{id:{in:ids},classId:write.classId,status:"ACTIVE"},include:{class:{select:{name:true}},guardians:{include:{parent:{include:{user:true}}}}}});
        if(students.length!==ids.length) throw new Error("Student/class membership changed. Nothing was recorded.");
        const alerts:{recipientEmail?:string|null;recipientPhone?:string|null;studentName:string;status:string;date:string;note?:string;forParent?:boolean;recipientUserId?:string}[]=[];
        const pushAlerts:{userId:string;studentName:string;className:string;status:string}[]=[];
        for(const entry of write.entries) {
          const student=students.find(s=>s.id===entry.studentId)!;
          const previous=await tx.studentAttendance.findUnique({where:{studentId_date:{studentId:entry.studentId,date}},select:{status:true}});
          const changed=!previous || previous.status!==entry.status;
          await tx.studentAttendance.upsert({where:{studentId_date:{studentId:entry.studentId,date}},update:{status:entry.status,note:entry.note||null,markedById:userId},create:{studentId:entry.studentId,date,status:entry.status,note:entry.note||null,markedById:userId}});
          if(changed && (entry.status==="ABSENT" || entry.status==="LATE")) {
            const label=entry.status==="ABSENT"?"absent":"late";
            const fullName=[student.firstName,student.otherName,student.lastName].filter(Boolean).join(" ");
            const className=student.class?.name||"Class not assigned";
            const admins=await tx.user.findMany({where:{role:"ADMIN",isActive:true},select:{id:true,email:true}});
            for(const admin of admins) {
              await tx.notification.create({data:{userId:admin.id,type:"ABSENCE_ALERT",title:"Student "+label+": "+fullName,message:fullName+" ("+className+") was marked "+label+" on "+write.date+(entry.note?". Note: "+entry.note:""),link:"/dashboard/attendance?date="+write.date}});
              pushAlerts.push({userId:admin.id,studentName:fullName,className,status:label});
              if(entry.status==="ABSENT" && admin.email && !admin.email.toLowerCase().endsWith(".local")) alerts.push({recipientEmail:admin.email,recipientUserId:admin.id,studentName:fullName,status:label,date:write.date,note:entry.note});
            }
            for(const guardian of student.guardians) {
              await tx.notification.create({data:{userId:guardian.parent.userId,type:"ABSENCE_ALERT",title:"Your child was marked "+label,message:fullName+" was marked "+label+" on "+write.date+(entry.note?". Note: "+entry.note:""),link:"/dashboard/attendance?date="+write.date}});
              alerts.push({recipientEmail:guardian.parent.user.email,recipientPhone:guardian.parent.user.phone,recipientUserId:guardian.parent.userId,studentName:fullName,status:label,date:write.date,note:entry.note,forParent:true});
            }
            const accountEmails=new Set(student.guardians.map(g=>g.parent.user.email.toLowerCase()));
            const accountPhones=new Set(student.guardians.map(g=>(g.parent.user.phone||"").replace(/\D/g,"").slice(-10)).filter(Boolean));
            const directEmail=student.parentEmail?.trim().toLowerCase()||null;
            const directPhone=student.parentPhone?.trim()||null;
            const phoneDigits=(directPhone||"").replace(/\D/g,"").slice(-10);
            if((directEmail&&!accountEmails.has(directEmail))||(directPhone&&!accountPhones.has(phoneDigits))) alerts.push({recipientEmail:directEmail&&!accountEmails.has(directEmail)?directEmail:null,recipientPhone:directPhone&&!accountPhones.has(phoneDigits)?directPhone:null,studentName:fullName,status:label,date:write.date,note:entry.note,forParent:true});
          }
        }
        await tx.auditLog.create({data:{actorId:userId,action:"VOICE_STUDENT_ATTENDANCE_MARKED",entity:"StudentAttendance",entityId:write.classId,meta:{date:write.date,count:write.entries.length,marker}}});
        return {kind:write.kind,count:write.entries.length,date:write.date,alerts,pushAlerts};
      }
      if(write.kind==="STAFF_ATTENDANCE") {
        if(!["ADMIN","MANAGER"].includes(role)) throw new Error("Only administrators and managers can mark staff attendance.");
        const date=new Date(write.date+"T00:00:00.000Z");
        if(date.getTime()>Date.now()+86400000) throw new Error("Staff attendance date is in the future.");
        const ids=write.entries.map(e=>e.staffId);
        const staff=await tx.staff.findMany({where:{id:{in:ids}},include:{user:{select:{firstName:true,lastName:true}},attendance:{where:{date},select:{status:true}}}});
        if(staff.length!==ids.length) throw new Error("A staff record changed. Nothing was recorded.");
        const pushAlerts:{userId:string;staffName:string;status:string}[]=[];
        for(const entry of write.entries) {
          const person=staff.find(s=>s.id===entry.staffId)!;
          const previous=person.attendance[0]?.status;
          const changed=!previous || previous!==entry.status;
          await tx.staffAttendance.upsert({
            where:{staffId_date:{staffId:entry.staffId,date}},
            update:{status:entry.status,note:entry.note||null,...(entry.checkIn?{checkIn:new Date(entry.checkIn)}:{}),...(entry.checkOut?{checkOut:new Date(entry.checkOut)}:{})},
            create:{staffId:entry.staffId,date,status:entry.status,note:entry.note||null,checkIn:entry.checkIn?new Date(entry.checkIn):null,checkOut:entry.checkOut?new Date(entry.checkOut):null},
          });
          if(changed && (entry.status==="ABSENT" || entry.status==="LATE")) {
            const name=person.user.firstName+" "+person.user.lastName;
            const label=entry.status==="ABSENT"?"absent":"late";
            const admins=await tx.user.findMany({where:{role:"ADMIN",isActive:true},select:{id:true}});
            for(const admin of admins) {
              await tx.notification.create({data:{userId:admin.id,type:"STAFF_ABSENCE_ALERT",title:"Staff "+label+": "+name,message:name+" was marked "+label+" on "+write.date+".",link:"/dashboard/attendance?tab=staff&date="+write.date}});
              pushAlerts.push({userId:admin.id,staffName:name,status:label});
            }
          }
        }
        await tx.auditLog.create({data:{actorId:userId,action:"VOICE_STAFF_ATTENDANCE_MARKED",entity:"StaffAttendance",entityId:write.date,meta:{count:write.entries.length,marker}}});
        return {kind:write.kind,count:write.entries.length,date:write.date,alerts:[],pushAlerts};
      }
      if(!["ADMIN","MANAGER","TEACHER"].includes(role)) throw new Error("Your role can no longer enter results.");
      const exam=await tx.exam.findUnique({where:{id:write.examId},select:{id:true,name:true,isPublished:true}});
      if(!exam||exam.isPublished) throw new Error("Exam is missing or published. No scores were changed.");
      const ids=[...new Set(write.entries.map(e=>e.studentId))];
      const students=await tx.student.findMany({where:{id:{in:ids},classId:write.classId,status:"ACTIVE"},select:{id:true}});
      if(students.length!==ids.length) throw new Error("Student/class membership changed. No scores were saved.");
      const classSubjects=await tx.classSubject.findMany({where:{classId:write.classId},select:{subjectId:true}});
      let allowed=classSubjects.map(x=>x.subjectId);
      if(!allowed.length && role!=="TEACHER") allowed=(await tx.subject.findMany({select:{id:true}})).map(x=>x.id);
      if(role==="TEACHER") {
        const assignments=await getTeacherAssignments(userId);
        if(!assignments.classIds.includes(write.classId)) throw new Error("Your class assignment has changed.");
        allowed=allowed.filter(id=>teacherHasSubjectAssignment(assignments,write.classId,id));
      }
      if(write.entries.some(e=>!allowed.includes(e.subjectId))) throw new Error("A subject is no longer assigned. No scores were saved.");
      for(const entry of write.entries) {
        await tx.examResult.upsert({where:{examId_studentId_subjectId:{examId:write.examId,studentId:entry.studentId,subjectId:entry.subjectId}},
          update:{score:new Decimal(entry.score),maxScore:new Decimal(100),grade:gradeFor(entry.score),remark:entry.remark||null,enteredById:userId,caScore:null,objectiveScore:null,theoryScore:null,objectiveMax:null,theoryMax:null},
          create:{examId:write.examId,studentId:entry.studentId,subjectId:entry.subjectId,score:new Decimal(entry.score),maxScore:new Decimal(100),grade:gradeFor(entry.score),remark:entry.remark||null,enteredById:userId}});
      }
      await tx.auditLog.create({data:{actorId:userId,action:"VOICE_EXAM_RESULTS_SAVED",entity:"ExamResult",entityId:write.examId,meta:{classId:write.classId,count:write.entries.length,marker}}});
      return {kind:write.kind,count:write.entries.length,exam:exam.name,alerts:[]};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(result.kind==="STUDENT_ATTENDANCE") {
      for(const alert of result.alerts) notifyAbsence(alert).catch(error=>console.error("[voice-attendance-notification] failed",error));
      for(const alert of result.pushAlerts) void sendPushToUser(alert.userId,{title:"Student "+alert.status+": "+alert.studentName,body:alert.studentName+", "+alert.className+", was marked "+alert.status+" on "+result.date+".",url:"/dashboard/attendance?date="+approval.write.date,tag:"voice-student-attendance-"+alert.studentName+"-"+approval.write.date}).catch(error=>console.error("[voice-attendance-push] failed",error));
    }
    if(result.kind==="STAFF_ATTENDANCE") {
      for(const alert of result.pushAlerts) void sendPushToUser(alert.userId,{title:"Staff "+alert.status+": "+alert.staffName,body:alert.staffName+" was marked "+alert.status+" on "+approval.write.date+".",url:"/dashboard/attendance?tab=staff&date="+approval.write.date,tag:"voice-staff-attendance-"+alert.staffName+"-"+approval.write.date}).catch(error=>console.error("[voice-staff-push] failed",error));
    }
    revalidatePath("/dashboard/attendance"); revalidatePath("/dashboard/exams"); revalidatePath("/dashboard/results"); revalidatePath("/dashboard/reports");
    return NextResponse.json({success:true,kind:result.kind,count:result.count,message:result.kind==="STUDENT_ATTENDANCE"?result.count+" student attendance records saved.":result.count+" examination scores saved for "+result.exam+"."});
  } catch(error) {
    console.error("[voice] approved write failed",error);
    return bad(error instanceof Error?error.message:"The approved action failed. Check School Hub before retrying.",409);
  }
}

export async function POST(req:Request) {
  const sessionToken=req.headers.get("x-voice-session")??"";
  const raw=await req.json().catch(()=>null);
  const commit=commitSchema.safeParse(raw);
  if(commit.success) {
    const gate=await authorizeVoiceRequest(req,["ADMIN","MANAGER","REGISTRAR","TEACHER"]);
    if("error" in gate) return gate.error;
    return commitWrite(gate.caller.userId,gate.caller.role,sessionToken,commit.data.approvalToken);
  }
  const attendance=attendanceSchema.safeParse(raw);
  if(attendance.success) {
    const gate=await authorizeVoiceRequest(req,["ADMIN","MANAGER","REGISTRAR","TEACHER"]);
    if("error" in gate) return gate.error;
    return prepareAttendance(gate.caller.userId,gate.caller.role,attendance.data,sessionToken);
  }
  const staffAttendance=staffAttendanceSchema.safeParse(raw);
  if(staffAttendance.success) {
    const gate=await authorizeVoiceRequest(req,["ADMIN","MANAGER"]);
    if("error" in gate) return gate.error;
    return prepareStaffAttendance(gate.caller.userId,gate.caller.role,staffAttendance.data,sessionToken);
  }
  const results=resultsSchema.safeParse(raw);
  if(results.success) {
    const gate=await authorizeVoiceRequest(req,["ADMIN","MANAGER","TEACHER"]);
    if("error" in gate) return gate.error;
    return prepareResults(gate.caller.userId,gate.caller.role,results.data,sessionToken);
  }
  return bad("Invalid voice write request. Nothing was changed.");
}

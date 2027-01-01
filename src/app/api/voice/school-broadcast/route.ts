import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest } from "@/lib/voice-agent";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
const roles = ["ADMIN","TEACHER","STAFF","STUDENT","PARENT","LIBRARIAN","ACCOUNTANT","MANAGER","REGISTRAR"] as const;
const prepare = z.object({
  action: z.literal("PREPARE"),
  category: z.enum(["ANNOUNCEMENTS","EMERGENCY"]),
  title: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(2000),
  recipientRoles: z.array(z.enum(roles)).min(1).max(9),
});
const commit = z.object({ action: z.literal("COMMIT"), approvalToken: z.string().min(30).max(12000) });
type RoleName = typeof roles[number];
type Payload = {
  uid:string; sessionHash:string; exp:number; nonce:string;
  category:"ANNOUNCEMENTS"|"EMERGENCY"; title:string; message:string;
  recipientRoles:RoleName[]; recipientCount:number; recipientsHash:string;
};
function key(){
  const secret=process.env.AUTH_SECRET;
  if(!secret) throw new Error("AUTH_SECRET is not configured");
  return crypto.createHmac("sha256",secret).update("glory-voice-broadcast-v1").digest();
}
function sign(s:string){ return crypto.createHmac("sha256",key()).update(s).digest("base64url"); }
function recipientsDigest(ids:string[]){ return crypto.createHash("sha256").update([...ids].sort().join("\n")).digest("base64url"); }
function makeToken(uid:string,sessionToken:string,data:Omit<Payload,"uid"|"sessionHash"|"exp"|"nonce">){
  const p:Payload={
    uid,sessionHash:crypto.createHash("sha256").update(sessionToken).digest("base64url"),
    exp:Math.floor(Date.now()/1000)+180,nonce:crypto.randomBytes(24).toString("base64url"),...data
  };
  const enc=Buffer.from(JSON.stringify(p)).toString("base64url");
  return enc+"."+sign(enc);
}
function verify(token:string,uid:string,sessionToken:string):Payload|null{
  try {
    const [enc,sig,extra]=token.split(".");
    if(!enc||!sig||extra)return null;
    const expected=Buffer.from(sign(enc)),actual=Buffer.from(sig);
    if(expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual))return null;
    const p=JSON.parse(Buffer.from(enc,"base64url").toString("utf8")) as Payload;
    const hash=crypto.createHash("sha256").update(sessionToken).digest("base64url");
    if(p.uid!==uid||p.sessionHash!==hash||p.exp*1000<Date.now()||!p.nonce||
      !["ANNOUNCEMENTS","EMERGENCY"].includes(p.category)||!Array.isArray(p.recipientRoles)||
      !p.title||!p.message||!Number.isInteger(p.recipientCount)||p.recipientCount<0||
      typeof p.recipientsHash!=="string") return null;
    return p;
  } catch{return null;}
}
export async function POST(req:Request){
  const gate=await authorizeVoiceRequest(req,["ADMIN","MANAGER"]);
  if("error" in gate)return gate.error;
  const sessionToken=req.headers.get("x-voice-session")||"";
  const raw=await req.json().catch(()=>null);
  const c=commit.safeParse(raw);
  if(c.success){
    const p=verify(c.data.approvalToken,gate.caller.userId,sessionToken);
    if(!p)return NextResponse.json({error:"This announcement approval is invalid, expired or belongs to another session."},{status:403});
    if(p.category==="EMERGENCY"&&gate.caller.role!=="ADMIN")return NextResponse.json({error:"Only the proprietor can send emergency alerts."},{status:403});
    const marker="[voice-broadcast:"+p.nonce+"]";
    try{
      const sent=await db.$transaction(async tx=>{
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${p.nonce}))`;
        const used=await tx.auditLog.findFirst({
          where:{action:"VOICE_BROADCAST_SENT",meta:{path:["marker"],equals:marker}},
          select:{id:true}
        });
        if(used)throw new Error("This approval has already been used.");
        const recipients=await tx.user.findMany({
          where:{isActive:true,role:{in:p.recipientRoles}},select:{id:true}
        });
        if(recipients.length!==p.recipientCount||recipientsDigest(recipients.map(u=>u.id))!==p.recipientsHash){
          throw new Error("The active recipient list changed after approval. Please prepare and read back the announcement again.");
        }
        if(!recipients.length)throw new Error("There are no active users in the selected groups.");
        await tx.notification.createMany({data:recipients.map(u=>({
          userId:u.id,type:"GENERAL",
          title:(p.category==="EMERGENCY"?"[EMERGENCY] ":"[ANNOUNCEMENT] ")+p.title,
          message:p.message,link:"/dashboard/notifications"
        }))});
        await tx.auditLog.create({data:{
          actorId:gate.caller.userId,action:"VOICE_BROADCAST_SENT",entity:"Notification",
          meta:{marker,category:p.category,title:p.title,recipientRoles:p.recipientRoles,recipientCount:recipients.length}
        }});
        return recipients.length;
      },{isolationLevel:"Serializable"});
      try{ revalidatePath("/dashboard/notifications"); revalidatePath("/dashboard"); }catch{/* DB commit already succeeded; do not misreport delivery. */}
      return NextResponse.json({success:true,message:(p.category==="EMERGENCY"?"Emergency alert":"Announcement")+" sent to "+sent+" active users.",sent});
    }catch(e){
      const message=e instanceof Error?e.message:"";
      const known=[
        "This approval has already been used.",
        "The active recipient list changed after approval. Please prepare and read back the announcement again.",
        "There are no active users in the selected groups."
      ];
      const conflict=known.includes(message);
      return NextResponse.json({error:conflict?message:"The announcement could not be sent. Check the Notifications page before retrying."},{status:conflict?409:500});
    }
  }
  const v=prepare.safeParse(raw);
  if(!v.success)return NextResponse.json({error:"Provide a title, message, category and at least one recipient group."},{status:400});
  if(v.data.category==="EMERGENCY"&&gate.caller.role!=="ADMIN")return NextResponse.json({error:"Only the proprietor can send emergency alerts."},{status:403});
  const recipients=await db.user.findMany({
    where:{isActive:true,role:{in:v.data.recipientRoles}},select:{id:true,role:true}
  });
  const counts=Object.fromEntries(v.data.recipientRoles.map(role=>[role,recipients.filter(u=>u.role===role).length]));
  const approvalToken=makeToken(gate.caller.userId,sessionToken,{
    ...v.data,recipientCount:recipients.length,recipientsHash:recipientsDigest(recipients.map(u=>u.id))
  });
  return NextResponse.json({
    prepared:true,approvalToken,expiresInSeconds:180,
    readback:{category:v.data.category,title:v.data.title,message:v.data.message,recipientRoles:v.data.recipientRoles,recipientCount:recipients.length,counts},
    confirmationInstruction:"Read the exact category, title, complete message, recipient groups and total active recipient count aloud. Wait for a separate clear spoken yes. Do not send before that yes."
  });
}

import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { getExamOverview, getExamPaymentActivity } from "@/server/actions/exam-payments";
import { ExamPaymentActivity } from "@/components/exam-payments/exam-payment-activity";
import { EXAM_GROUPS, type ExamGroup } from "@/lib/exam-payments";
import { formatCurrency } from "@/lib/utils";
import { ArrowUpRight, Wallet, Users, CircleCheck, Clock3, FileText } from "lucide-react";

const styles: Record<string,string> = {
 WAEC:"from-blue-600 to-indigo-700", NECO:"from-violet-600 to-purple-700",
 BECE:"from-emerald-600 to-teal-700", PRIMARY:"from-amber-500 to-orange-600", NAPPS:"from-rose-600 to-pink-700"
};
const icons: Record<string,string> = {WAEC:"🎓",NECO:"📘",BECE:"🧑‍🎓",PRIMARY:"🏅",NAPPS:"🏫"};
const paths: Record<string,ExamGroup>={WAEC:"ssce",NECO:"ssce",BECE:"bece",PRIMARY:"primary",NAPPS:"primary"};

export default async function ExamPaymentsHub() {
 const session=await auth(); if(!session?.user) redirect("/login");
 if(!["ADMIN","ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");
 const [overview, paymentActivity]=await Promise.all([getExamOverview(), getExamPaymentActivity()]); const year=String(new Date().getFullYear());
 const items=Object.values(EXAM_GROUPS).flatMap(g=>g.exams);
 const empty={candidates:0,due:0,paid:0,examFeeDue:0,examFeePaid:0,logisticsDue:0,logisticsPaid:0,fullyPaid:0,partPaid:0,unpaid:0};
 const current=items.map(e=>({ ...e, group:paths[e.key], data:overview[`${e.key}|${year}`]??empty }));
 const total=current.reduce((a,e)=>({
  c:a.c+e.data.candidates,
  d:a.d+e.data.due,
  p:a.p+e.data.paid,
  examFeeDue:a.examFeeDue+e.data.examFeeDue,
  examFeePaid:a.examFeePaid+e.data.examFeePaid,
  logisticsDue:a.logisticsDue+e.data.logisticsDue,
  logisticsPaid:a.logisticsPaid+e.data.logisticsPaid,
  fp:a.fp+e.data.fullyPaid,
  part:a.part+e.data.partPaid,
  un:a.un+e.data.unpaid
 }),{c:0,d:0,p:0,examFeeDue:0,examFeePaid:0,logisticsDue:0,logisticsPaid:0,fp:0,part:0,un:0});
 const waecNecoTotal=current.filter(e=>e.key==="WAEC" || e.key==="NECO").reduce((a,e)=>({
  examFeeDue:a.examFeeDue+e.data.examFeeDue,
  examFeePaid:a.examFeePaid+e.data.examFeePaid,
  logisticsDue:a.logisticsDue+e.data.logisticsDue,
  logisticsPaid:a.logisticsPaid+e.data.logisticsPaid
 }),{examFeeDue:0,examFeePaid:0,logisticsDue:0,logisticsPaid:0});
 const pct=waecNecoTotal.examFeeDue?Math.min(100,Math.round(waecNecoTotal.examFeePaid/waecNecoTotal.examFeeDue*100)):0;
 return <div className="space-y-6">
  <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-6 text-white md:p-8">
   <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-blue-400/10 blur-3xl"/>
   <div className="relative flex flex-wrap items-start justify-between gap-4">
    <div><div className="mb-2 text-xs font-semibold uppercase tracking-[.22em] text-amber-300">Glory Schools 360 · Finance</div>
     <h1 className="text-3xl font-bold tracking-tight md:text-4xl">External Exam Payments</h1>
     <p className="mt-2 max-w-xl text-sm text-blue-100/80">A clear picture of candidates, payments and outstanding balances for {year}.</p></div>
    <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur"><div className="text-xs text-blue-100/70">WAEC / NECO exam-fee collection</div><div className="mt-1 text-2xl font-bold">{pct}%</div><div className="mt-2 h-2 w-36 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-amber-300" style={{width:`${pct}%`}}/></div><div className="mt-1 text-[10px] text-blue-100/70">Logistics excluded</div></div>
   </div>
  </div>
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   {[{label:"Total registered",value:total.c,icon:Users,sub:"Candidates across exams"},{label:"Total collected",value:formatCurrency(total.p),icon:Wallet,sub:"All payments received"},{label:"Fully paid",value:total.fp,icon:CircleCheck,sub:"Candidates cleared"},{label:"Total outstanding",value:formatCurrency(Math.max(total.d-total.p,0)),icon:Clock3,sub:`${total.part} partial · ${total.un} unpaid`}].map((s)=><Card key={s.label} className="overflow-hidden"><CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">{s.label}</span><s.icon className="h-5 w-5 text-muted-foreground"/></div><div className="mt-2 text-2xl font-bold tracking-tight">{s.value}</div><div className="mt-1 text-xs text-muted-foreground">{s.sub}</div></CardContent></Card>)}
  </div>
  <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
   <div className="flex flex-wrap items-start justify-between gap-3">
    <div><h2 className="font-semibold text-blue-950">WAEC / NECO fee structure</h2><p className="mt-1 text-sm text-blue-900/80">₦60,000 school examination fee + ₦20,000 logistics = ₦80,000 per candidate.</p></div>
    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-blue-900">WAEC / NECO percentage base: ₦60,000 each</span>
   </div>
   <div className="mt-3 grid gap-3 sm:grid-cols-3">
    <div className="rounded-lg bg-white p-3"><p className="text-xs text-muted-foreground">School exam fee due</p><p className="mt-1 text-lg font-bold">{formatCurrency(waecNecoTotal.examFeeDue)}</p><p className="text-xs text-muted-foreground">Collected: {formatCurrency(waecNecoTotal.examFeePaid)}</p></div>
    <div className="rounded-lg bg-white p-3"><p className="text-xs text-muted-foreground">Logistics due</p><p className="mt-1 text-lg font-bold">{formatCurrency(waecNecoTotal.logisticsDue)}</p><p className="text-xs text-muted-foreground">Collected: {formatCurrency(waecNecoTotal.logisticsPaid)}</p></div>
    <div className="rounded-lg bg-white p-3"><p className="text-xs text-muted-foreground">WAEC / NECO exam-fee progress</p><p className="mt-1 text-lg font-bold">{pct}%</p><p className="text-xs text-muted-foreground">Calculated only against ₦60,000 per WAEC / NECO candidate</p></div>
   </div>
  </div>
  <ExamPaymentActivity rows={paymentActivity} />
  <div className="flex items-end justify-between gap-3"><div><h2 className="text-xl font-bold">Examination registers</h2><p className="text-sm text-muted-foreground">Select an examination to view the candidate-by-candidate payment ledger.</p></div><div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex"><FileText className="h-4 w-4"/>Payment records</div></div>
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
   {current.map(e=><Link key={e.key} href={`/dashboard/exam-payments/${e.group}?exam=${e.key}&year=${year}`} className="group block">
    <Card className="h-full overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-lg">
     <div className={`bg-gradient-to-br ${styles[e.key]} p-5 text-white`}><div className="flex items-start justify-between"><div className="text-3xl">{icons[e.key]}</div><ArrowUpRight className="h-5 w-5 opacity-80 transition group-hover:translate-x-1 group-hover:-translate-y-1"/></div><h3 className="mt-4 text-xl font-bold">{e.label}</h3><div className="text-sm text-white/75">{year} register</div></div>
     <CardContent className="space-y-3 p-4">
      <div className="flex justify-between text-sm"><span className="text-muted-foreground">Candidates</span><strong>{e.data.candidates}</strong></div>
      <div className="flex justify-between text-sm"><span className="text-muted-foreground">Collected (all components)</span><strong className="text-emerald-700">{formatCurrency(e.data.paid)}</strong></div>
      <div className="flex justify-between text-sm"><span className="text-muted-foreground">Total expected</span><strong>{formatCurrency(e.data.due)}</strong></div>
      {(e.key==="WAEC" || e.key==="NECO") && <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs"><div className="flex justify-between"><span className="text-muted-foreground">Exam fee due</span><strong>{formatCurrency(e.data.examFeeDue)}</strong></div><div className="flex justify-between"><span className="text-muted-foreground">Exam fee collected</span><strong className="text-emerald-700">{formatCurrency(e.data.examFeePaid)}</strong></div><div className="flex justify-between"><span className="text-muted-foreground">Logistics due</span><strong>{formatCurrency(e.data.logisticsDue)}</strong></div><div className="flex justify-between"><span className="text-muted-foreground">Logistics collected</span><strong>{formatCurrency(e.data.logisticsPaid)}</strong></div></div>}
      <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{width:e.data.examFeeDue?`${Math.min(100,e.data.examFeePaid/e.data.examFeeDue*100)}%`:"0%"}}/></div>
      <div className="text-[11px] text-muted-foreground">Collection progress: {e.data.examFeeDue?Math.min(100,e.data.examFeePaid/e.data.examFeeDue*100).toFixed(1):"0.0"}% of exam fee{(e.key==="WAEC" || e.key==="NECO") ? " · logistics excluded" : ""}</div>
      <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-700">{e.data.fullyPaid} fully paid</span><span className="rounded-full bg-amber-50 px-2 py-1 text-amber-700">{e.data.partPaid} partial</span><span className="rounded-full bg-rose-50 px-2 py-1 text-rose-700">{e.data.unpaid} owing</span></div>
      <div className="pt-1 text-sm font-medium text-primary">Open payment list →</div>
     </CardContent>
    </Card></Link>)}
  </div>
  <div className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">For WAEC and NECO, each candidate&apos;s ₦80,000 standard is reported as ₦60,000 examination fee and ₦20,000 logistics. Historical instalments are allocated to the examination fee first, then logistics; total balances and fully-paid status still use the full amount due.</div>
 </div>;
}

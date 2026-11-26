import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { getExamOverview } from "@/server/actions/exam-payments";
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
 const overview=await getExamOverview(); const year=String(new Date().getFullYear());
 const items=Object.values(EXAM_GROUPS).flatMap(g=>g.exams);
 const current=items.map(e=>({ ...e, group:paths[e.key], data:overview[`${e.key}|${year}`]??{candidates:0,due:0,paid:0,fullyPaid:0,partPaid:0,unpaid:0}}));
 const total=current.reduce((a,e)=>({c:a.c+e.data.candidates,d:a.d+e.data.due,p:a.p+e.data.paid,fp:a.fp+e.data.fullyPaid,part:a.part+e.data.partPaid,un:a.un+e.data.unpaid}),{c:0,d:0,p:0,fp:0,part:0,un:0});
 const pct=total.d?Math.min(100,Math.round(total.p/total.d*100)):0;
 return <div className="space-y-6">
  <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-6 text-white md:p-8">
   <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-blue-400/10 blur-3xl"/>
   <div className="relative flex flex-wrap items-start justify-between gap-4">
    <div><div className="mb-2 text-xs font-semibold uppercase tracking-[.22em] text-amber-300">Glory Schools 360 · Finance</div>
     <h1 className="text-3xl font-bold tracking-tight md:text-4xl">External Exam Payments</h1>
     <p className="mt-2 max-w-xl text-sm text-blue-100/80">A clear picture of candidates, payments and outstanding balances for {year}.</p></div>
    <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur"><div className="text-xs text-blue-100/70">Collection progress</div><div className="mt-1 text-2xl font-bold">{pct}%</div><div className="mt-2 h-2 w-36 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-amber-300" style={{width:`${pct}%`}}/></div></div>
   </div>
  </div>
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   {[{label:"Total registered",value:total.c,icon:Users,sub:"Candidates across exams"},{label:"Collected",value:formatCurrency(total.p),icon:Wallet,sub:"Payments received"},{label:"Fully paid",value:total.fp,icon:CircleCheck,sub:"Candidates cleared"},{label:"Outstanding",value:formatCurrency(Math.max(total.d-total.p,0)),icon:Clock3,sub:`${total.part} partial · ${total.un} unpaid`}].map((s,i)=><Card key={s.label} className="overflow-hidden"><CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">{s.label}</span><s.icon className="h-5 w-5 text-muted-foreground"/></div><div className="mt-2 text-2xl font-bold tracking-tight">{s.value}</div><div className="mt-1 text-xs text-muted-foreground">{s.sub}</div></CardContent></Card>)}
  </div>
  <div className="flex items-end justify-between gap-3"><div><h2 className="text-xl font-bold">Examination registers</h2><p className="text-sm text-muted-foreground">Select an examination to view the candidate-by-candidate payment ledger.</p></div><div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex"><FileText className="h-4 w-4"/>Payment records</div></div>
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
   {current.map(e=><Link key={e.key} href={`/dashboard/exam-payments/${e.group}?exam=${e.key}&year=${year}`} className="group block">
    <Card className="h-full overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-lg">
     <div className={`bg-gradient-to-br ${styles[e.key]} p-5 text-white`}><div className="flex items-start justify-between"><div className="text-3xl">{icons[e.key]}</div><ArrowUpRight className="h-5 w-5 opacity-80 transition group-hover:translate-x-1 group-hover:-translate-y-1"/></div><h3 className="mt-4 text-xl font-bold">{e.label}</h3><div className="text-sm text-white/75">{year} register</div></div>
     <CardContent className="space-y-3 p-4"><div className="flex justify-between text-sm"><span className="text-muted-foreground">Candidates</span><strong>{e.data.candidates}</strong></div><div className="flex justify-between text-sm"><span className="text-muted-foreground">Collected</span><strong className="text-emerald-700">{formatCurrency(e.data.paid)}</strong></div><div className="flex justify-between text-sm"><span className="text-muted-foreground">Expected</span><strong>{formatCurrency(e.data.due)}</strong></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{width:e.data.due?`${Math.min(100,e.data.paid/e.data.due*100)}%`:"0%"}}/></div><div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-700">{e.data.fullyPaid} fully paid</span><span className="rounded-full bg-amber-50 px-2 py-1 text-amber-700">{e.data.partPaid} partial</span><span className="rounded-full bg-rose-50 px-2 py-1 text-rose-700">{e.data.unpaid} owing</span></div><div className="pt-1 text-sm font-medium text-primary">Open payment list →</div></CardContent>
    </Card></Link>)}
  </div>
  <div className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">Payments are tracked per candidate, with installment amounts and balances. Open any register to print its list or manage candidate entries.</div>
 </div>;
}
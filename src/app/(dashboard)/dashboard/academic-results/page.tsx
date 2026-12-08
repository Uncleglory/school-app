import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { ArrowUpRight, BarChart3, FileText, GraduationCap, ShieldCheck, Table2 } from "lucide-react";

const workspaces = [
  {
    title: "Comprehensive Broadsheet",
    description: "View every class, every offered subject, individual scores, subject positions, overall rankings and class analysis in one school-wide register.",
    href: "/dashboard/academic-results/broadsheet",
    eyebrow: "WHOLE-SCHOOL RESULTS OVERVIEW",
    icon: Table2,
    tone: "from-[#172b52] to-[#315b91]",
    roles: ["ADMIN", "MANAGER"],
    features: ["Senior, Junior, Primary and Early Years sections", "Subject scores and positions side by side", "Live averages, rankings, analysis and CSV export"],
  },
  {
    title: "Class Results",
    description: "Enter and update students' scores, review class performance and print class result sheets.",
    href: "/dashboard/results",
    eyebrow: "SCORE ENTRY & CLASS PERFORMANCE",
    icon: GraduationCap,
    tone: "from-blue-600 to-indigo-700",
    roles: ["ADMIN", "MANAGER", "TEACHER"],
    features: ["Select examination and class", "Enter and save student scores", "Print class result sheets"],
  },
  {
    title: "Report Cards",
    description: "Prepare termly report cards, review learner performance and manage report-card publication.",
    href: "/dashboard/report-cards",
    eyebrow: "STUDENT ACHIEVEMENT",
    icon: FileText,
    tone: "from-emerald-600 to-teal-700",
    roles: ["ADMIN", "MANAGER"],
    features: ["Review student performance", "Prepare and print report cards", "Manage parent-facing publication"],
  },
  {
    title: "Reports & Analytics",
    description: "Review examination activity and school reporting summaries with existing financial-data restrictions.",
    href: "/dashboard/reports",
    eyebrow: "SCHOOL INTELLIGENCE",
    icon: BarChart3,
    tone: "from-amber-500 to-orange-600",
    roles: ["ADMIN", "MANAGER"],
    features: ["Examination and result summaries", "School reporting overview", "Financial figures remain administrator-only"],
  },
];

export default async function AcademicResultsWorkspacePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const role = session.user.role;
  const available = workspaces.filter((item) => item.roles.includes(role));
  if (!available.length) redirect("/dashboard");

  return (
    <div className="space-y-7">
      <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 px-5 py-7 text-white shadow-xl sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-blue-400/15 blur-3xl" />
        <div className="relative max-w-3xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
            ROLE-BASED ACADEMIC WORKSPACE
          </div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-amber-300">Glory Schools · Academics</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Academic Results</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-blue-100 sm:text-base">
            Access the school-wide broadsheet, class score entry, student report cards and school performance reports from one organised workspace.
          </p>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {available.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-blue-200 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <div className={`bg-gradient-to-br ${item.tone} p-5 text-white sm:p-6`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/15">
                    <Icon className="h-6 w-6" />
                  </div>
                  <ArrowUpRight className="h-5 w-5 opacity-80 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </div>
                <p className="mt-6 text-[11px] font-bold tracking-[0.16em] text-white/75">{item.eyebrow}</p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight">{item.title}</h2>
              </div>
              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <p className="text-sm leading-6 text-slate-600">{item.description}</p>
                <ul className="mt-5 space-y-2.5">
                  {item.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm text-slate-700">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <div className="mt-6 border-t border-slate-100 pt-4 text-sm font-semibold text-blue-700">
                  Open {item.title} <span aria-hidden="true">→</span>
                </div>
              </div>
            </Link>
          );
        })}
      </section>
      <p className="text-xs leading-5 text-muted-foreground">
        The school-wide broadsheet is read-only. Existing result-entry, report-card, report and financial workflows remain unchanged.
      </p>
    </div>
  );
}

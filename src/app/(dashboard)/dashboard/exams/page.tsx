import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  ClipboardList,
  Printer,
  Upload,
  ArrowUpRight,
  GraduationCap,
  ShieldCheck,
  ListChecks,
} from "lucide-react";

export default async function ExamsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)) redirect("/dashboard");

  const isAdmin = session.user.role === "ADMIN";
  const sections = [
    {
      href: "/dashboard/exams/questions",
      title: "Exam Management",
      eyebrow: "PLAN · CREATE · ORGANISE",
      description: "Create examination sessions, manage question papers and keep class-by-class subject coverage organised.",
      action: "Open exam management",
      icon: ClipboardList,
      theme: "from-[#14264a] to-[#263f70]",
      iconTone: "bg-white/15 text-white",
      accent: "text-[#f2d98c]",
    },
    ...(isAdmin
      ? [{
          href: "/dashboard/exams/bulk-import",
          title: "Bulk Import",
          eyebrow: "BATCH QUESTION UPLOAD",
          description: "Upload papers for multiple classes and subjects in one structured package, with validation before saving.",
          action: "Open bulk import",
          icon: Upload,
          theme: "from-[#6941a5] to-[#925ac2]",
          iconTone: "bg-white/15 text-white",
          accent: "text-[#f0ddff]",
        }]
      : []),
    ...(isAdmin
      ? [{
          href: "/dashboard/exams/print",
          title: "Print Exam",
          eyebrow: "PAPER PREPARATION",
          description: "Choose the examination, class and subject, preview the paper and print clean, classroom-ready copies.",
          action: "Open print centre",
          icon: Printer,
          theme: "from-[#087e83] to-[#0e9e91]",
          iconTone: "bg-white/15 text-white",
          accent: "text-[#c8fff1]",
        }]
      : []),
    {
      href: "/dashboard/exams/manual-marking",
      title: "Manual Script Marking",
      eyebrow: "PHYSICAL PAPER · ENTER MARKS",
      description: "Enter scores after marking printed scripts. Choose direct final marks or separate objective and theory marks with automatic totals.",
      action: "Open manual marking",
      icon: ClipboardList,
      theme: "from-[#155e75] to-[#0e7490]",
      iconTone: "bg-white/15 text-white",
      accent: "text-[#d5f5ff]",
    },
    {
      href: "/dashboard/quick-mark",
      title: "Quick Mark",
      eyebrow: "FAST · ACCURATE · CONTROLLED",
      description: "Mark objective answers from pupils’ answer sheets, add theory scores and send totals into the results workflow.",
      action: "Open quick mark",
      icon: ListChecks,
      theme: "from-[#b45309] to-[#e28a24]",
      iconTone: "bg-white/15 text-white",
      accent: "text-[#fff0c9]",
    },
  ];

  return (
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-br from-[#101d3b] via-[#172b52] to-[#263b65] px-5 py-7 text-white shadow-lg sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border-[28px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-28 right-1/4 h-64 w-64 rounded-full bg-gold/10 blur-3xl" />
        <div className="relative max-w-3xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-white/5 px-3 py-1 text-xs font-bold uppercase tracking-[0.18em] text-gold">
            <GraduationCap className="h-3.5 w-3.5" /> Glory Schools · Academic centre
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Exams</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/75 sm:text-base">
            Five connected examination tools in one organised workspace. Manage papers, enter marks from physical scripts, use optional objective auto-marking and keep results organised.
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white/85">
            <ShieldCheck className="h-4 w-4 text-emerald-300" /> Existing examination records, marking workflows and role permissions are preserved
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sections.map(({ href, title, eyebrow, description, action, icon: Icon, theme, iconTone, accent }) => (
          <Link
            key={href}
            href={href}
            className="group relative flex min-h-[270px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          >
            <div className={`relative overflow-hidden bg-gradient-to-br ${theme} px-5 py-5 text-white sm:px-6`}>
              <div className="pointer-events-none absolute -right-7 -top-10 h-36 w-36 rounded-full border-[18px] border-white/10" />
              <div className="relative flex items-start justify-between gap-3">
                <span className="text-[10px] font-extrabold tracking-[0.16em] text-white/75">{eyebrow}</span>
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl shadow-sm ${iconTone}`}>
                  <Icon className="h-6 w-6" />
                </span>
              </div>
              <h2 className={`relative mt-5 font-display text-2xl font-bold sm:text-[1.7rem] ${accent}`}>{title}</h2>
            </div>
            <div className="flex flex-1 flex-col px-5 py-5 sm:px-6">
              <p className="text-sm leading-6 text-slate-600">{description}</p>
              <span className="mt-auto flex items-center justify-between gap-2 pt-5 text-sm font-bold text-[#172b52]">
                {action}
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 transition group-hover:bg-gold group-hover:text-[#172b52]">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
              </span>
            </div>
          </Link>
        ))}
      </section>
      <p className="text-center text-xs text-slate-500">Choose a colour-coded card to open its workspace. Access follows your existing school role.</p>
    </div>
  );
}

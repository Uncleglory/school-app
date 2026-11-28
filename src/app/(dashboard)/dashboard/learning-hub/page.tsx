import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Book, BookOpen, Library, ArrowUpRight, GraduationCap } from "lucide-react";

const workspaces = [
  { title: "Library Management", description: "Manage the school book collection, issue books and record returns.", href: "/dashboard/library", roles: ["ADMIN", "MANAGER", "LIBRARIAN", "TEACHER"], icon: Book, tone: "from-blue-600 to-indigo-700", tag: "Book circulation" },
  { title: "Digital Learning Library", description: "Browse class-based videos, e-books, textbooks, worksheets and learning resources.", href: "/dashboard/learning-library", roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "REGISTRAR"], icon: Library, tone: "from-violet-600 to-purple-700", tag: "Online resources" },
  { title: "Teaching Materials", description: "Access lesson notes, assignments, slides, past papers and shared school files.", href: "/dashboard/materials", roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "PARENT"], icon: BookOpen, tone: "from-emerald-600 to-teal-700", tag: "Classroom resources" },
];

export default async function LearningHubPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const role = session.user.role;
  const available = workspaces.filter((item) => item.roles.includes(role));

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[20px] border-white/5" />
        <div className="relative flex items-center gap-4">
          <div className="rounded-2xl border border-amber-300/30 bg-white/10 p-3 text-amber-300"><GraduationCap className="h-7 w-7" /></div>
          <div><p className="text-xs font-semibold tracking-widest text-amber-200">GLORY SCHOOLS</p><h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Learning Hub</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100/80">One place for the school library, digital learning resources and classroom materials.</p></div>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {available.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className="group flex min-h-56 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <div className={"bg-gradient-to-r " + item.tone + " p-5 text-white"}>
                <div className="flex items-start justify-between gap-3"><span className="rounded-xl bg-white/15 p-3"><Icon className="h-6 w-6" /></span><ArrowUpRight className="h-5 w-5 opacity-80 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></div>
                <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-white/75">{item.tag}</p>
                <h2 className="mt-1 text-xl font-bold">{item.title}</h2>
              </div>
              <div className="flex flex-1 items-end p-5"><p className="text-sm leading-6 text-muted-foreground">{item.description}</p></div>
            </Link>
          );
        })}
      </section>
      {available.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No learning workspaces are assigned to this account.</p>}
    </div>
  );
}

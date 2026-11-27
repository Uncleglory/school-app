import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getAutoSmsSettings, getMessagingOverview } from "@/server/actions/messaging";
import { MessagesClient } from "@/components/messages/messages-client";
import { AbsenteesPanel } from "@/components/messages/absentees-panel";
import { AutoSmsPanel } from "@/components/messages/auto-sms-panel";
import { FeeRemindersPanel } from "@/components/messages/fee-reminders-panel";

export const maxDuration = 60; // sending to hundreds of parents takes a little while

export default async function MessagesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");

  const classes = await getMessagingOverview();
  const auto = await getAutoSmsSettings();
  const smsReady = !!(process.env.AT_API_KEY && process.env.AT_USERNAME);
  const totalStudents = classes.reduce((sum, item) => sum + item.total, 0);
  const reachableStudents = classes.reduce((sum, item) => sum + item.withPhone, 0);
  const coverage = totalStudents ? Math.round((reachableStudents / totalStudents) * 100) : 0;

  return (
    <div className="space-y-7">
      <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 px-5 py-7 text-white shadow-xl sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-blue-400/15 blur-3xl" />
        <div className="relative">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100">
            <span className={`h-2 w-2 rounded-full ${smsReady ? "bg-emerald-400" : "bg-amber-400"}`} />
            {smsReady ? "SMS GATEWAY CONNECTED" : "SMS SETUP REQUIRED"}
          </div>
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-amber-300">Glory Schools · Communication Centre</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Parent Communication</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">
              Reach families with timely school updates, attendance alerts and fee reminders — all from one organised workspace.
            </p>
          </div>
          <div className="mt-7 grid grid-cols-2 gap-3 sm:max-w-2xl sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.08] p-3 backdrop-blur-sm">
              <p className="text-2xl font-bold tabular-nums">{classes.length}</p>
              <p className="mt-1 text-xs text-blue-100">Classes</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.08] p-3 backdrop-blur-sm">
              <p className="text-2xl font-bold tabular-nums">{totalStudents.toLocaleString()}</p>
              <p className="mt-1 text-xs text-blue-100">Students</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.08] p-3 backdrop-blur-sm">
              <p className="text-2xl font-bold tabular-nums">{reachableStudents.toLocaleString()}</p>
              <p className="mt-1 text-xs text-blue-100">With parent number</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.08] p-3 backdrop-blur-sm">
              <p className="text-2xl font-bold tabular-nums">{coverage}%</p>
              <p className="mt-1 text-xs text-blue-100">Contact coverage</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-blue-100">
            <span className="rounded-full bg-white/10 px-3 py-1.5">Payment SMS {auto.smsOnPayment ? "enabled" : "disabled"}</span>
            <span className="rounded-full bg-white/10 px-3 py-1.5">Duplicate parent numbers are grouped</span>
            <span className="rounded-full bg-white/10 px-3 py-1.5">Review before sending</span>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-lg text-blue-800">⚙</div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">Automatic communication</h2>
            <p className="text-sm text-muted-foreground">Manage messages triggered by payment and report-card activities.</p>
          </div>
        </div>
        <AutoSmsPanel initialOn={auto.smsOnPayment} isAdmin={session.user.role === "ADMIN"} smsReady={smsReady} />
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-lg text-rose-700">⌁</div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">Attendance follow-up</h2>
            <p className="text-sm text-muted-foreground">Contact parents of students recorded absent on a selected school day.</p>
          </div>
        </div>
        <AbsenteesPanel smsReady={smsReady} />
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-lg text-amber-800">₦</div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">Fee collection follow-up</h2>
            <p className="text-sm text-muted-foreground">Send personalised outstanding-balance reminders to selected families.</p>
          </div>
        </div>
        <FeeRemindersPanel smsReady={smsReady} />
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-lg text-indigo-800">✉</div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">Compose a school announcement</h2>
            <p className="text-sm text-muted-foreground">Choose classes, preview recipients, test the wording and approve before sending.</p>
          </div>
        </div>
        <MessagesClient classes={classes} smsReady={smsReady} />
      </section>
    </div>
  );
}

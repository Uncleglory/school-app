import Link from "next/link";
import { auth } from "@/auth";
import { getSmsBudgetSnapshot } from "@/lib/sms-budget";
import { redirect } from "next/navigation";

const naira = (kobo: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(kobo / 100);

export default async function SmsBudgetPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const budget = await getSmsBudgetSnapshot();
  const usedPercent = Math.min(100, Math.round((budget.reservedKobo / budget.budgetKobo) * 100));

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-blue-700">Glory Schools · Notifications</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Monthly SMS Budget</h1>
          <p className="mt-1 text-sm text-slate-600">Nigeria local month: {budget.month}. The cap applies to individual and bulk SMS before a provider request is made.</p>
        </div>
        <Link href="/dashboard/notifications" className="text-sm font-medium text-primary underline underline-offset-4">
          Back to notifications
        </Link>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Monthly limit</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{naira(budget.budgetKobo)}</p>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Reserved this month</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{naira(budget.reservedKobo)}</p>
        </div>
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Remaining allowance</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{naira(budget.remainingKobo)}</p>
        </div>
      </section>

      <section className="rounded-xl border bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Monthly allowance used</h2>
          <span className="text-sm font-semibold text-slate-700">{usedPercent}%</span>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-blue-600" style={{ width: `${usedPercent}%` }} />
        </div>
        <p className="mt-3 text-sm text-slate-600">Planning rate: {naira(budget.costPerSegmentKobo)} per SMS segment. Messages longer than one segment consume proportionally more allowance.</p>
        <p className="mt-2 text-xs text-slate-500">Reservations are held before sending. They are not automatically refunded after a provider attempt, including ambiguous timeouts, to prevent duplicate sends from exceeding the cap. Provider-reported accepted delivery may therefore be lower than the reserved amount.</p>
        {budget.exhausted ? (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-800">Monthly SMS allowance reached. New SMS requests are blocked until the next Nigeria-local month or an administrator changes the configured budget.</p>
        ) : null}
      </section>
    </div>
  );
}

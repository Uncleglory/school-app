import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getReceipts, getClassesForFees } from "@/server/actions/receipts";
import { MAX_RECEIPTS } from "@/lib/receipt-limits";
import { getSchoolSettings } from "@/server/actions/settings";
import { ReceiptsClient } from "@/components/fees/receipts-client";

export const dynamic = "force-dynamic";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function lagosToday() {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(
    new Date()
  );
}

function daysBefore(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; classId?: string; q?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    redirect("/dashboard");
  }

  const sp = await searchParams;
  const from = sp.from && DATE_PATTERN.test(sp.from) ? sp.from : "";
  const to = sp.to && DATE_PATTERN.test(sp.to) ? sp.to : "";
  const classId = sp.classId ?? "";
  const q = (sp.q ?? "").slice(0, 80);

  const [{ receipts, truncated }, classes, school] = await Promise.all([
    getReceipts({ from, to, classId, q }),
    getClassesForFees(),
    getSchoolSettings(),
  ]);

  const today = lagosToday();

  return (
    <div className="space-y-6">
      <div className="receipts-page-header flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Receipts</h1>
          <p className="text-muted-foreground">
            Every payment receipt in one place. Print them eight to a page on A4
            landscape.
          </p>
        </div>
        <Link
          href="/dashboard/fees"
          className="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium"
        >
          Back to fees
        </Link>
      </div>

      <ReceiptsClient
        receipts={receipts}
        truncated={truncated}
        maxReceipts={MAX_RECEIPTS}
        classes={classes}
        today={today}
        weekStart={daysBefore(today, 6)}
        monthStart={`${today.slice(0, 8)}01`}
        filters={{ from, to, classId, q }}
        school={{
          name: school.name,
          address: school.address ?? "",
          phone: school.phone ?? "",
        }}
      />
    </div>
  );
}

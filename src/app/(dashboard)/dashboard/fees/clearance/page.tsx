import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getClearances, getClearanceClasses } from "@/server/actions/clearance";
import { getSchoolSettings } from "@/server/actions/settings";
import { ClearanceClient } from "@/components/fees/clearance-client";

export const dynamic = "force-dynamic";

export default async function ClearancePage({
  searchParams,
}: {
  searchParams: Promise<{ termId?: string; classId?: string; q?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) redirect("/dashboard");

  const sp = await searchParams;
  const classId = sp.classId ?? "";
  const q = (sp.q ?? "").slice(0, 80);

  const [data, classes, school] = await Promise.all([
    getClearances({ termId: sp.termId, classId, q }),
    getClearanceClasses(),
    getSchoolSettings(),
  ]);

  return (
    <div className="space-y-6">
      <div className="clearance-page-header flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Fee clearance</h1>
          <p className="text-muted-foreground">
            Students who have paid their school fees in full. Print a clearance pass for each
            one to hand over at the gate or classroom door.
          </p>
        </div>
        <Link
          href="/dashboard/fees"
          className="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium"
        >
          Back to fees
        </Link>
      </div>

      <ClearanceClient
        rows={data.rows}
        terms={data.terms}
        term={data.term}
        totalStudents={data.totalStudents}
        classes={classes}
        filters={{ classId, q }}
        school={{
          name: school.name,
          address: school.address ?? "",
          phone: school.phone ?? "",
          motto: school.motto ?? "",
        }}
      />
    </div>
  );
}

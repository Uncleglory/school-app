import { auth } from "@/auth";
import { redirect } from "next/navigation";
import {
  getFeeStructures,
  getInvoices,
  getFeeStats,
  getAcademicYears,
  getTerms,
} from "@/server/actions/fees";
import { getClassesForFees } from "@/server/actions/receipts";
import { getCollectionSummary } from "@/server/actions/fee-collections";
import Link from "next/link";
import { FeesClient } from "@/components/fees/fees-client";

export default async function ManageFeesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // Parents see their children's fees on My Children; the school-wide fee actions reject them
  if (session.user.role === "PARENT") redirect("/dashboard/my-children");
  if (!["ADMIN", "ACCOUNTANT"].includes(session.user.role)) {
    redirect("/dashboard");
  }

  const canSeeCollections = ["ADMIN", "ACCOUNTANT"].includes(session.user.role);

  const [structures, invoices, stats, years, terms, classes, collections] = await Promise.all([
    getFeeStructures(),
    getInvoices(),
    getFeeStats(),
    getAcademicYears(),
    getTerms(),
    getClassesForFees(),
    canSeeCollections ? getCollectionSummary() : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Fees</h1>
          <p className="text-muted-foreground">
            Manage school fees, review the fee summary and issue student clearance.
          </p>
        </div>
        {["ADMIN", "ACCOUNTANT"].includes(session.user.role) && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/dashboard/fees"
              className="inline-flex h-10 items-center rounded-md border border-primary px-4 text-sm font-medium"
            >
              Back to fee register
            </Link>
            <Link
              href="/dashboard/fees/receipts"
              className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              All receipts &amp; printing
            </Link>
          </div>
        )}
      </div>

      <FeesClient
        structures={JSON.parse(JSON.stringify(structures))}
        invoices={JSON.parse(JSON.stringify(invoices))}
        stats={stats}
        years={JSON.parse(JSON.stringify(years))}
        terms={JSON.parse(JSON.stringify(terms))}
        classes={classes}
        collections={collections}
        userRole={session.user.role}
      />
    </div>
  );
}

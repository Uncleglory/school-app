import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { StorageClient } from "@/components/storage/storage-client";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function StoragePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">File Storage</h1>
        <p className="text-muted-foreground">
          See what is filling your file storage (photos, library uploads, teaching materials) and clear out files that
          nothing uses any more.
        </p>
      </div>
      <StorageClient />
    </div>
  );
}

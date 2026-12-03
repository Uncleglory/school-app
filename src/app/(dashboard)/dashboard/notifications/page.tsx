import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getMyNotifications, getSchoolBroadcastHistory } from "@/server/actions/notifications";
import { NotificationsClient } from "@/components/attendance/notifications-client";
import { BroadcastComposer } from "@/components/attendance/broadcast-composer";
import Link from "next/link";

export default async function NotificationsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const notifications = await getMyNotifications();
  const canManageBroadcasts = ["ADMIN", "MANAGER"].includes(session.user.role);
  const broadcastHistory = canManageBroadcasts ? await getSchoolBroadcastHistory() : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
        <p className="text-muted-foreground">
          Student attendance, teachers&apos; attendance, payments, examinations, admissions and school alerts.
        </p>
      </div>

      {canManageBroadcasts && (
        <>
          <BroadcastComposer canSendEmergency={session.user.role === "ADMIN"} />
          <section className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="mb-4">
              <h2 className="text-lg font-semibold">Broadcast delivery history</h2>
              <p className="text-sm text-muted-foreground">Recent in-app broadcasts recorded by the school system.</p>
            </div>
            {broadcastHistory.length === 0 ? (
              <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
                No broadcasts have been sent yet.
              </p>
            ) : (
              <div className="divide-y">
                {broadcastHistory.map((entry) => {
                  const details = (entry.meta && typeof entry.meta === "object" && !Array.isArray(entry.meta))
                    ? entry.meta as { category?: string; title?: string; recipientCount?: number; recipientRoles?: string[] }
                    : {};
                  return (
                    <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-medium">{details.title || "School broadcast"}</p>
                        <p className="text-xs text-muted-foreground">
                          {details.category === "EMERGENCY" ? "Emergency alert" : "General announcement"}
                          {" · "}{details.recipientCount ?? 0} recipients
                          {" · "}Sender ID: {entry.actorId || "Unknown"}
                        </p>
                      </div>
                      <time className="text-xs text-muted-foreground">
                        {new Date(entry.createdAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                      </time>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <div className="flex justify-end">
        <Link href="/dashboard/notifications/preferences" className="text-sm font-medium text-primary underline underline-offset-4">
          Notification preferences
        </Link>
      </div>

      <NotificationsClient
        notifications={notifications}
        showPayments={["ADMIN", "ACCOUNTANT", "PARENT"].includes(session.user.role)}
      />
    </div>
  );
}

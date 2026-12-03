import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getMyNotifications, getSchoolBroadcastHistory, getNotificationDeliveryHistory } from "@/server/actions/notifications";
import { NotificationsClient } from "@/components/attendance/notifications-client";
import { BroadcastComposer } from "@/components/attendance/broadcast-composer";
import Link from "next/link";

export default async function NotificationsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const notifications = await getMyNotifications();
  const canManageBroadcasts = ["ADMIN", "MANAGER"].includes(session.user.role);
  const broadcastHistory = canManageBroadcasts ? await getSchoolBroadcastHistory() : [];
  const deliveryHistory = session.user.role === "ADMIN" ? await getNotificationDeliveryHistory() : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-muted-foreground">
            Student attendance, teachers&apos; attendance, payments, examinations, admissions and school alerts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {session.user.role === "ADMIN" && (
            <Link href="/dashboard/notifications/budget" className="text-sm font-medium text-primary underline underline-offset-4">
              SMS budget
            </Link>
          )}
          <Link href="/dashboard/notifications/preferences" className="text-sm font-medium text-primary underline underline-offset-4">
            Notification preferences
          </Link>
        </div>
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

      {deliveryHistory && (
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Email and SMS delivery log</h2>
            <p className="text-sm text-muted-foreground">
              Provider responses for recent external notifications. ACCEPTED means the provider accepted the request, not confirmed delivery to the recipient.
            </p>
          </div>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Accepted SMS this month</p>
              <p className="text-xl font-semibold tabular-nums">{deliveryHistory.monthToDate.acceptedSmsMessages}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">SMS segments this month</p>
              <p className="text-xl font-semibold tabular-nums">{deliveryHistory.monthToDate.smsSegments}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Estimated SMS cost</p>
              <p className="text-xl font-semibold tabular-nums">
                {deliveryHistory.monthToDate.costConfigured
                  ? `₦${(deliveryHistory.monthToDate.estimatedCostKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`
                  : "Not configured"}
              </p>
            </div>
          </div>
          {!deliveryHistory.monthToDate.costConfigured && (
            <p className="mb-3 text-xs text-muted-foreground">
              Cost estimation is not active until the verified provider price per SMS segment is configured. No guessed tariff is used.
            </p>
          )}
          {deliveryHistory.items.length === 0 ? (
            <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
              No external notification attempts have been logged yet.
            </p>
          ) : (
            <div className="divide-y">
              {deliveryHistory.items.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {item.channel} · {item.category.replaceAll("_", " ")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.recipientMasked || "Recipient masked"} · {item.provider} · {item.status}
                      {item.channel === "SMS" ? ` · ${item.segments} segment(s)` : ""}
                    </p>
                    {item.error && <p className="mt-1 text-xs text-destructive">{item.error}</p>}
                  </div>
                  <time className="text-xs text-muted-foreground">
                    {new Date(item.createdAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <NotificationsClient
        notifications={notifications}
        showPayments={["ADMIN", "ACCOUNTANT", "PARENT"].includes(session.user.role)}
        canPlayVoice={session.user.role === "ADMIN"}
      />
    </div>
  );
}

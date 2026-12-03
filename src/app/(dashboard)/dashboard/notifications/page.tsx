import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getMyNotifications } from "@/server/actions/notifications";
import { NotificationsClient } from "@/components/attendance/notifications-client";
import { BroadcastComposer } from "@/components/attendance/broadcast-composer";

export default async function NotificationsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const notifications = await getMyNotifications();
  const canManageBroadcasts = ["ADMIN", "MANAGER"].includes(session.user.role);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
        <p className="text-muted-foreground">
          Student attendance, teachers&apos; attendance, payments, examinations, admissions and school alerts.
        </p>
      </div>

      {canManageBroadcasts && (
        <BroadcastComposer canSendEmergency={session.user.role === "ADMIN"} />
      )}

      <NotificationsClient
        notifications={notifications}
        showPayments={["ADMIN", "ACCOUNTANT", "PARENT"].includes(session.user.role)}
      />
    </div>
  );
}

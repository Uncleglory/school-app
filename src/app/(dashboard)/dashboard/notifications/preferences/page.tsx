import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getMyNotificationPreferences } from "@/server/actions/notifications";
import { NotificationPreferencesClient } from "@/components/attendance/notification-preferences-client";

export default async function NotificationPreferencesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const preferences = await getMyNotificationPreferences();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Notification preferences</h1>
        <p className="text-muted-foreground">Manage the school updates shown in your account.</p>
      </div>
      <NotificationPreferencesClient initial={preferences} />
      <p className="text-xs text-muted-foreground">
        Email and SMS delivery preferences will be added when those delivery channels are connected to each notification event. This page currently controls in-app notifications only.
      </p>
    </div>
  );
}

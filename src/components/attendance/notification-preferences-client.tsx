"use client";

import { useState, useTransition } from "react";
import { saveMyNotificationPreferences } from "@/server/actions/notifications";
import type { NotificationChannelPreferences } from "@/server/actions/notifications";
import type { NotificationCategory } from "@/lib/notification-categories";

const CATEGORIES: Array<{ id: NotificationCategory; label: string; detail: string }> = [
  { id: "STUDENT_ATTENDANCE", label: "Student attendance", detail: "Absence and lateness updates" },
  { id: "TEACHER_ATTENDANCE", label: "Teachers' attendance", detail: "Staff sign-in and attendance updates" },
  { id: "SCHOOL_FEES", label: "School fees", detail: "Tuition, levies and fee payments" },
  { id: "EXAM_PAYMENTS", label: "Examination payments", detail: "WAEC, NECO, BECE and related payments" },
  { id: "EXAM_RESULTS", label: "Examinations and results", detail: "Exam notices and published results" },
  { id: "ADMISSIONS", label: "Admissions", detail: "New student admission updates" },
  { id: "STAFF", label: "Staff notifications", detail: "Administrative staff updates" },
  { id: "ANNOUNCEMENTS", label: "General announcements", detail: "Routine school-wide information" },
  { id: "EMERGENCY", label: "Emergency alerts", detail: "Urgent safety and operational alerts" },
  { id: "OTHER", label: "Other notifications", detail: "Library reminders and other system messages" },
];

type ChannelKey = "inAppEnabled" | "emailEnabled" | "smsEnabled";

export function NotificationPreferencesClient({
  initial,
}: {
  initial: NotificationChannelPreferences[];
}) {
  const [values, setValues] = useState<Record<string, Pick<NotificationChannelPreferences, ChannelKey>>>(
    Object.fromEntries(initial.map((item) => [item.category, {
      inAppEnabled: item.inAppEnabled,
      emailEnabled: item.emailEnabled,
      smsEnabled: item.smsEnabled,
    }]))
  );
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();

  function save() {
    setStatus("");
    startTransition(async () => {
      try {
        await saveMyNotificationPreferences(
          CATEGORIES.map((item) => ({
            category: item.id,
            inAppEnabled: item.id === "EMERGENCY" ? true : values[item.id]?.inAppEnabled !== false,
            emailEnabled: item.id === "EMERGENCY" ? true : values[item.id]?.emailEnabled !== false,
            smsEnabled: item.id === "EMERGENCY" ? true : values[item.id]?.smsEnabled !== false,
          }))
        );
        setStatus("Your notification preferences have been saved.");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Could not save preferences.");
      }
    });
  }

  function toggle(category: NotificationCategory, key: ChannelKey, enabled: boolean) {
    setValues((current) => ({
      ...current,
      [category]: {
        inAppEnabled: current[category]?.inAppEnabled ?? true,
        emailEnabled: current[category]?.emailEnabled ?? true,
        smsEnabled: current[category]?.smsEnabled ?? true,
        [key]: enabled,
      },
    }));
  }

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold">Notification channel preferences</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose how you receive each type of school update. Existing delivery behaviour stays enabled by default.
        </p>
      </div>
      <div className="divide-y rounded-xl border">
        <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,4.5rem)] gap-2 bg-muted/40 p-3 text-center text-xs font-semibold sm:grid-cols-[minmax(0,1fr)_repeat(3,5.5rem)]">
          <span className="text-left">Notification</span>
          <span>In-app</span>
          <span>Email</span>
          <span>SMS</span>
        </div>
        {CATEGORIES.map((item) => {
          const current = values[item.id] || { inAppEnabled: true, emailEnabled: true, smsEnabled: true };
          return (
            <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_repeat(3,4.5rem)] items-center gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_repeat(3,5.5rem)]">
              <span className="min-w-0">
                <span className="block text-sm font-medium">{item.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{item.detail}</span>
              </span>
              {(["inAppEnabled", "emailEnabled", "smsEnabled"] as ChannelKey[]).map((key) => (
                <span key={key} className="flex justify-center">
                  <input
                    type="checkbox"
                    checked={item.id === "EMERGENCY" ? true : current[key]}
                    disabled={item.id === "EMERGENCY"}
                    onChange={(event) => toggle(item.id, key, event.target.checked)}
                    className="h-5 w-5 rounded border"
                    aria-label={`${item.label} ${key.replace("Enabled", "")}`}
                  />
                </span>
              ))}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Emergency alerts are always enabled. Email/SMS preferences apply to messages sent to your linked account. Only notification types already connected to an email/SMS sender use these switches; other categories remain in-app until their external channels are added. Parent contact details without a login continue to follow the school&apos;s existing notification rules. Your administrator-only absence voice alert is unchanged; parents do not receive voice alerts.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={pending} className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {pending ? "Saving…" : "Save preferences"}
        </button>
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      </div>
    </section>
  );
}

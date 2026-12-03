"use client";

import { useState, useTransition } from "react";
import { saveMyNotificationPreferences } from "@/server/actions/notifications";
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

export function NotificationPreferencesClient({
  initial,
}: {
  initial: Array<{ category: NotificationCategory; enabled: boolean }>;
}) {
  const [values, setValues] = useState<Record<string, boolean>>(
    Object.fromEntries(initial.map((item) => [item.category, item.enabled]))
  );
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();

  function save() {
    setStatus("");
    startTransition(async () => {
      try {
        await saveMyNotificationPreferences(
          CATEGORIES.map((item) => ({ category: item.id, enabled: item.id === "EMERGENCY" ? true : values[item.id] !== false }))
        );
        setStatus("Your notification preferences have been saved.");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Could not save preferences.");
      }
    });
  }

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold">In-app notification preferences</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose the school updates you want to see in your notification centre. New accounts receive all categories by default.
        </p>
      </div>
      <div className="divide-y rounded-xl border">
        {CATEGORIES.map((item) => (
          <label key={item.id} className="flex items-center justify-between gap-4 p-4">
            <span className="min-w-0">
              <span className="block text-sm font-medium">{item.label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{item.detail}</span>
            </span>
            <input
              type="checkbox"
              checked={item.id === "EMERGENCY" ? true : values[item.id] !== false}
              disabled={item.id === "EMERGENCY"}
              onChange={(event) => setValues((current) => ({ ...current, [item.id]: event.target.checked }))}
              className="h-5 w-5 shrink-0 rounded border"
              aria-label={item.label}
            />
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Emergency alerts are always enabled. Your existing administrator-only absence voice alert is not affected. Parents do not receive voice alerts.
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

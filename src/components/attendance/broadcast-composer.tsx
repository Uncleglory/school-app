"use client";

import { useState, useTransition } from "react";
import { sendSchoolBroadcast } from "@/server/actions/notifications";

const AUDIENCES = [
  { value: "ADMIN", label: "Administrators" },
  { value: "MANAGER", label: "School managers" },
  { value: "TEACHER", label: "Teachers" },
  { value: "STAFF", label: "Non-teaching staff" },
  { value: "STUDENT", label: "Students" },
  { value: "PARENT", label: "Parents" },
  { value: "LIBRARIAN", label: "Librarians" },
  { value: "ACCOUNTANT", label: "Accountants" },
  { value: "REGISTRAR", label: "Registrars" },
] as const;

type BroadcastCategory = "ANNOUNCEMENTS" | "EMERGENCY";

export function BroadcastComposer({ canSendEmergency }: { canSendEmergency: boolean }) {
  const [category, setCategory] = useState<BroadcastCategory>("ANNOUNCEMENTS");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [roles, setRoles] = useState<string[]>(AUDIENCES.map((item) => item.value));
  const [status, setStatus] = useState("");
  const [isPending, startTransition] = useTransition();

  function toggleRole(role: string) {
    setRoles((current) =>
      current.includes(role) ? current.filter((item) => item !== role) : [...current, role]
    );
  }

  function submit() {
    setStatus("");
    if (!title.trim() || !message.trim() || roles.length === 0) {
      setStatus("Enter a title and message, and select at least one recipient group.");
      return;
    }
    const confirmed = window.confirm(
      category === "EMERGENCY"
        ? "Send this EMERGENCY ALERT to the selected active users now?"
        : "Send this announcement to the selected active users now?"
    );
    if (!confirmed) return;

    startTransition(async () => {
      try {
        const result = await sendSchoolBroadcast({
          category,
          title,
          message,
          recipientRoles: roles as Array<(typeof AUDIENCES)[number]["value"]>,
        });
        setStatus(`Successfully sent to ${result.sent} active user(s).`);
        setTitle("");
        setMessage("");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "The message could not be sent.");
      }
    });
  }

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-5">
        <h2 className="text-lg font-semibold">Compose a school message</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Send an in-app notification to selected active user groups. This does not send SMS, email or parent voice calls.
        </p>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setCategory("ANNOUNCEMENTS")}
          className={`rounded-xl border p-4 text-left transition ${category === "ANNOUNCEMENTS" ? "border-blue-600 bg-blue-50 ring-2 ring-blue-200 dark:bg-blue-950/30" : "hover:bg-muted"}`}
        >
          <span className="block font-semibold">General announcement</span>
          <span className="mt-1 block text-xs text-muted-foreground">Routine school information and updates</span>
        </button>
        {canSendEmergency && (
          <button
            type="button"
            onClick={() => setCategory("EMERGENCY")}
            className={`rounded-xl border p-4 text-left transition ${category === "EMERGENCY" ? "border-red-600 bg-red-50 ring-2 ring-red-200 dark:bg-red-950/30" : "hover:bg-muted"}`}
          >
            <span className="block font-semibold text-red-700 dark:text-red-300">Emergency alert</span>
            <span className="mt-1 block text-xs text-muted-foreground">Urgent safety or operational information</span>
          </button>
        )}
      </div>

      <div className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Message title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            placeholder="e.g. School closes early today"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <span className="block text-right text-xs text-muted-foreground">{title.length}/120</span>
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Message</span>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={2000}
            rows={5}
            placeholder="Write the information recipients need to know..."
            className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <span className="block text-right text-xs text-muted-foreground">{message.length}/2,000</span>
        </label>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Recipient groups</span>
            <div className="flex gap-3 text-xs">
              <button type="button" className="text-primary underline" onClick={() => setRoles(AUDIENCES.map((item) => item.value))}>Select all</button>
              <button type="button" className="text-muted-foreground underline" onClick={() => setRoles([])}>Clear</button>
            </div>
          </div>
          <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
            {AUDIENCES.map((audience) => (
              <label key={audience.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={roles.includes(audience.value)}
                  onChange={() => toggleRole(audience.value)}
                  className="h-4 w-4 rounded border"
                />
                {audience.label}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{roles.length} recipient group(s) selected. Only active accounts in those groups receive the message.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <button
            type="button"
            onClick={submit}
            disabled={isPending}
            className={`rounded-md px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 ${category === "EMERGENCY" ? "bg-red-700 hover:bg-red-800" : "bg-blue-700 hover:bg-blue-800"}`}
          >
            {isPending ? "Sending..." : category === "EMERGENCY" ? "Send emergency alert" : "Send announcement"}
          </button>
          <span aria-live="polite" className="text-sm text-muted-foreground">{status}</span>
        </div>
      </div>
    </section>
  );
}

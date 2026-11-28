"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  ArrowUpRight,
  Bell,
  BellRing,
  BookOpen,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  CircleDot,
  ClipboardCheck,
  Clock3,
  Inbox,
  Search,
  Users,
  Wallet,
} from "lucide-react";
import {
  markNotificationRead,
  markAllNotificationsRead,
} from "@/server/actions/notifications";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn, formatDate } from "@/lib/utils";

type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: Date;
};

function notificationIcon(type: string) {
  const value = type.toLowerCase();
  if (value.includes("fee") || value.includes("payment")) return Wallet;
  if (value.includes("library") || value.includes("material")) return BookOpen;
  if (value.includes("attendance") || value.includes("absent") || value.includes("late")) return CalendarDays;
  if (value.includes("exam") || value.includes("result")) return ClipboardCheck;
  if (value.includes("staff") || value.includes("parent") || value.includes("student")) return Users;
  return Bell;
}

function typeLabel(type: string) {
  return type.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function NotificationsClient({ notifications }: { notifications: Notification[] }) {
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const unread = notifications.filter((item) => !item.isRead);
  const read = notifications.filter((item) => item.isRead);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return notifications.filter((item) => {
      if (filter === "unread" && item.isRead) return false;
      if (filter === "read" && !item.isRead) return false;
      return !term || [item.title, item.message, item.type].some((value) => value.toLowerCase().includes(term));
    });
  }, [notifications, query, filter]);
  const visibleUnread = filtered.filter((item) => !item.isRead);
  const visibleRead = filtered.filter((item) => item.isRead);

  function handleMarkRead(id: string) {
    startTransition(async () => {
      await markNotificationRead(id);
    });
  }

  function handleMarkAll() {
    startTransition(async () => {
      await markAllNotificationsRead();
    });
  }

  function renderNotification(item: Notification) {
    const Icon = notificationIcon(item.type);
    return (
      <Card
        key={item.id}
        className={cn(
          "overflow-hidden border-border/70 shadow-sm transition-all hover:shadow-md",
          !item.isRead && "border-l-4 border-l-blue-600 bg-blue-50/40 dark:bg-blue-950/15"
        )}
      >
        <CardContent className="flex items-start gap-3 p-4 sm:gap-4 sm:p-5">
          <div
            className={cn(
              "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
              item.isRead
                ? "bg-muted text-muted-foreground"
                : "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold leading-snug">{item.title}</p>
              {!item.isRead && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                  <CircleDot className="h-2.5 w-2.5" /> New
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{item.message}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5" /> {formatDate(item.createdAt)}
              </span>
              <span className="rounded-full bg-muted px-2 py-0.5">{typeLabel(item.type)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {item.link && (
                <Button asChild size="sm" variant="outline" className="h-8">
                  <Link href={item.link}>
                    View details <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              )}
              {!item.isRead && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-muted-foreground"
                  onClick={() => handleMarkRead(item.id)}
                  disabled={isPending}
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark as read
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full border-[28px] border-white/5" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              <BellRing className="h-3.5 w-3.5" /> School updates
            </div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Notifications centre</h2>
            <p className="text-sm leading-relaxed text-blue-100/85">
              Important alerts and updates from across your school, gathered in one place.
            </p>
          </div>
          {unread.length > 0 && (
            <Button
              onClick={handleMarkAll}
              disabled={isPending}
              className="shrink-0 bg-white text-blue-950 hover:bg-blue-50"
            >
              <CheckCheck className="mr-2 h-4 w-4" /> Mark all as read
            </Button>
          )}
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="border-border/70 shadow-sm">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              <Inbox className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{notifications.length}</p>
              <p className="text-xs text-muted-foreground">Total notifications</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70 shadow-sm">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{unread.length}</p>
              <p className="text-xs text-muted-foreground">Unread alerts</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70 shadow-sm">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{read.length}</p>
              <p className="text-xs text-muted-foreground">Already read</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {notifications.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notifications..." aria-label="Search notifications" className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
          </label>
          <select value={filter} onChange={(e) => setFilter(e.target.value as "all" | "unread" | "read")} aria-label="Filter notifications" className="h-10 rounded-lg border bg-background px-3 text-sm sm:w-40">
            <option value="all">All notifications</option>
            <option value="unread">Unread only</option>
            <option value="read">Read only</option>
          </select>
          <p className="text-xs text-muted-foreground sm:whitespace-nowrap">Showing {filtered.length} of {notifications.length}</p>
        </div>
      )}

      {notifications.length === 0 ? (
        <Card className="border-dashed shadow-sm">
          <CardContent className="flex flex-col items-center px-5 py-14 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
              <Bell className="h-7 w-7 text-muted-foreground" />
            </div>
            <h3 className="font-semibold">You&apos;re all caught up</h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              New school alerts about attendance, fees, learning resources and other activities will appear here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {unread.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold">New and unread</h3>
                  <p className="text-xs text-muted-foreground">Alerts that still need your attention</p>
                </div>
                <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                  {unread.length}
                </span>
              </div>
              <div className="space-y-3">{visibleUnread.map(renderNotification)}</div>
            </section>
          )}
          {read.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">Earlier notifications</h3>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {read.length}
                </span>
              </div>
              <div className="space-y-3">{visibleRead.map(renderNotification)}</div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

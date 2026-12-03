"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  ArrowUpRight,
  Bell,
  BellRing,
  BookOpen,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  ClipboardCheck,
  Clock3,
  Inbox,
  UserCheck,
  Users,
  Wallet,
  Volume2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  markNotificationRead,
  markAllNotificationsRead,
  markCategoryNotificationsRead,
} from "@/server/actions/notifications";
import {
  CATEGORY_ORDER,
  categoryOf,
  displayNotificationTitle,
  type NotificationCategory,
} from "@/lib/notification-categories";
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

const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; description: string; icon: LucideIcon; tint: string; ring: string }
> = {
  STUDENT_ATTENDANCE: {
    label: "Student attendance",
    description: "Absence and lateness alerts for students",
    icon: Users,
    tint: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
    ring: "ring-2 ring-rose-400",
  },
  TEACHER_ATTENDANCE: {
    label: "Teachers' attendance",
    description: "Teacher attendance and punctuality alerts",
    icon: UserCheck,
    tint: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    ring: "ring-2 ring-violet-400",
  },
  SCHOOL_FEES: {
    label: "School fees payment",
    description: "Tuition, levies and other school fees",
    icon: Wallet,
    tint: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    ring: "ring-2 ring-emerald-400",
  },
  EXAM_PAYMENTS: {
    label: "Examination payments",
    description: "WAEC, NECO, BECE and other examination fees",
    icon: Wallet,
    tint: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
    ring: "ring-2 ring-amber-400",
  },
  EXAM_RESULTS: {
    label: "Examinations and results",
    description: "Exam schedules and published results",
    icon: ClipboardCheck,
    tint: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300",
    ring: "ring-2 ring-indigo-400",
  },
  ADMISSIONS: {
    label: "Admissions",
    description: "New student admission activity",
    icon: UserCheck,
    tint: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300",
    ring: "ring-2 ring-cyan-400",
  },
  STAFF: {
    label: "Staff notifications",
    description: "Staff updates and administrative notices",
    icon: Users,
    tint: "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/40 dark:text-fuchsia-300",
    ring: "ring-2 ring-fuchsia-400",
  },
  ANNOUNCEMENTS: {
    label: "General announcements",
    description: "School-wide and targeted announcements",
    icon: BellRing,
    tint: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
    ring: "ring-2 ring-sky-400",
  },
  EMERGENCY: {
    label: "Emergency alerts",
    description: "Urgent safety and operational alerts",
    icon: BellRing,
    tint: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
    ring: "ring-2 ring-red-400",
  },
  OTHER: {
    label: "Other notifications",
    description: "Library reminders and other system messages",
    icon: Bell,
    tint: "bg-slate-100 text-slate-700 dark:bg-slate-900/40 dark:text-slate-300",
    ring: "ring-2 ring-slate-400",
  },
};

const EARLIER_PREVIEW = 3;

function notificationIcon(type: string) {
  const value = type.toLowerCase();
  if (value.includes("fee") || value.includes("payment")) return Wallet;
  if (value.includes("library") || value.includes("material")) return BookOpen;
  if (value.includes("attendance") || value.includes("absent") || value.includes("late")) return CalendarDays;
  if (value.includes("exam") || value.includes("result")) return ClipboardCheck;
  if (value.includes("staff") || value.includes("parent") || value.includes("student")) return Users;
  return Bell;
}

function typeLabel(type: string, title: string) {
  return CATEGORY_META[categoryOf(type, title)].label;
}

export function NotificationsClient({
  notifications,
  showPayments = true,
  canPlayVoice = false,
}: {
  notifications: Notification[];
  showPayments?: boolean;
  canPlayVoice?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [active, setActive] = useState<NotificationCategory | "ALL">("ALL");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const unread = notifications.filter((item) => !item.isRead);

  const categories = CATEGORY_ORDER.filter((c) => showPayments || (c !== "SCHOOL_FEES" && c !== "EXAM_PAYMENTS"));
  const groups = categories.map((category) => {
    const items = notifications.filter((item) => categoryOf(item.type, item.title) === category);
    return {
      category,
      items,
      unread: items.filter((item) => !item.isRead),
      read: items.filter((item) => item.isRead),
      latest: items[0] ?? null,
    };
  });

  const visibleGroups =
    active === "ALL"
      ? groups.filter((g) => g.items.length > 0)
      : groups.filter((g) => g.category === active);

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

  function handleMarkCategory(category: NotificationCategory) {
    startTransition(async () => {
      await markCategoryNotificationsRead(category);
    });
  }

  function playNotificationVoice(item: Notification) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(`${item.title}. ${item.message}`);
    utterance.lang = "en-NG";
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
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
              <p className="font-semibold leading-snug">{displayNotificationTitle(item.title)}</p>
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
              <span className="rounded-full bg-muted px-2 py-0.5">{typeLabel(item.type, item.title)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {item.link && (
                <Button asChild size="sm" variant="outline" className="h-8">
                  <Link href={item.link}>
                    View details <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              )}
              {item.type === "ABSENCE_ALERT" && canPlayVoice && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={() => playNotificationVoice(item)}
                >
                  <Volume2 className="mr-1.5 h-4 w-4" /> Play voice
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
              {notifications.length === 0
                ? "Important alerts and updates from across your school."
                : `You have ${unread.length} unread out of ${notifications.length}, sorted by category below.`}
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

      {notifications.length === 0 ? (
        <Card className="border-dashed shadow-sm">
          <CardContent className="flex flex-col items-center px-5 py-14 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
              <Bell className="h-7 w-7 text-muted-foreground" />
            </div>
            <h3 className="font-semibold">You&apos;re all caught up</h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              New school alerts about attendance, payments and other activities will appear here, sorted by category.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Category summary: tap a card to open only that category */}
          <div
            className={cn(
              "grid grid-cols-2 gap-3",
              categories.length <= 4 ? "lg:grid-cols-4" : "lg:grid-cols-5"
            )}
          >
            {groups.map((group) => {
              const meta = CATEGORY_META[group.category];
              const Icon = meta.icon;
              const isActive = active === group.category;
              return (
                <button
                  key={group.category}
                  type="button"
                  onClick={() => setActive(isActive ? "ALL" : group.category)}
                  aria-pressed={isActive}
                  className="text-left"
                >
                  <Card
                    className={cn(
                      "h-full border-border/70 shadow-sm transition-all hover:shadow-md",
                      isActive && meta.ring
                    )}
                  >
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-center justify-between">
                        <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", meta.tint)}>
                          <Icon className="h-5 w-5" />
                        </div>
                        {group.unread.length > 0 && (
                          <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                            {group.unread.length} new
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold leading-tight">{meta.label}</p>
                        <p className="mt-0.5 text-2xl font-bold tabular-nums">{group.items.length}</p>
                        <p className="text-xs text-muted-foreground">
                          {group.items.length === 0
                            ? "Nothing yet"
                            : group.unread.length === 0
                              ? "All read"
                              : `${group.unread.length} unread`}
                        </p>
                      </div>
                      {group.latest && (
                        <p className="line-clamp-2 border-t pt-2 text-xs text-muted-foreground">
                          Latest: {group.latest.title}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={active === "ALL" ? "default" : "outline"}
              className="h-8"
              onClick={() => setActive("ALL")}
            >
              <Inbox className="mr-1.5 h-4 w-4" /> All categories ({notifications.length})
            </Button>
            {active !== "ALL" && (
              <span className="text-xs text-muted-foreground">
                Showing {CATEGORY_META[active].label}. Tap the card again to go back.
              </span>
            )}
          </div>

          <div className="space-y-8">
            {visibleGroups.map((group) => {
              const meta = CATEGORY_META[group.category];
              const Icon = meta.icon;
              const showAllEarlier = !!expanded[group.category];
              const earlier = showAllEarlier ? group.read : group.read.slice(0, EARLIER_PREVIEW);
              return (
                <section key={group.category} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className={cn("flex h-9 w-9 items-center justify-center rounded-xl", meta.tint)}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold leading-tight">{meta.label}</h3>
                        <p className="text-xs text-muted-foreground">
                          {meta.description} · {group.items.length} total, {group.unread.length} unread
                        </p>
                      </div>
                    </div>
                    {group.unread.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() => handleMarkCategory(group.category)}
                        disabled={isPending}
                      >
                        <CheckCheck className="mr-1.5 h-4 w-4" /> Mark these as read
                      </Button>
                    )}
                  </div>

                  {group.items.length === 0 ? (
                    <Card className="border-dashed shadow-sm">
                      <CardContent className="px-5 py-8 text-center text-sm text-muted-foreground">
                        No {meta.label.toLowerCase()} yet.
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {group.unread.map(renderNotification)}
                      {earlier.map(renderNotification)}
                      {group.read.length > EARLIER_PREVIEW && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-full text-muted-foreground"
                          onClick={() =>
                            setExpanded((prev) => ({ ...prev, [group.category]: !showAllEarlier }))
                          }
                        >
                          <ChevronDown
                            className={cn("mr-1.5 h-4 w-4 transition-transform", showAllEarlier && "rotate-180")}
                          />
                          {showAllEarlier
                            ? "Show fewer earlier notifications"
                            : `Show ${group.read.length - EARLIER_PREVIEW} more earlier notifications`}
                        </Button>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

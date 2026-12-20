"use client";

import { Button } from "@/components/ui/button";
import { BookOpen, X } from "lucide-react";

export function InlineNoteReader({
  title,
  content,
  onClose,
}: {
  title: string;
  content: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b bg-slate-50 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <BookOpen className="h-5 w-5 shrink-0 text-emerald-700" />
            <h2 className="truncate text-base font-bold text-slate-900 sm:text-lg">{title}</h2>
          </div>
          <Button type="button" size="icon" variant="ghost" aria-label="Close e-note" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </header>
        <article className="min-h-0 flex-1 overflow-y-auto px-4 py-5 text-sm leading-7 text-slate-800 sm:px-8 sm:py-7 sm:text-[15px]">
          <div className="whitespace-pre-wrap">{content}</div>
        </article>
      </section>
    </div>
  );
}

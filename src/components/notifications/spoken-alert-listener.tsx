"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";

type SpokenNotification = {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
};

const ENABLED_KEY = "glory-spoken-alerts-enabled-v1";
const POLL_INTERVAL_MS = 15000;

function cleanTitle(title: string) {
  return title.replace(/^\[(?:ANNOUNCEMENT|EMERGENCY)\]\s*/i, "");
}

function fallbackSpeak(text: string): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
  return new Promise((resolve) => {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-NG";
    utterance.rate = 0.92;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

export function SpokenAlertListener() {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const cursor = useRef("");
  const spokenIds = useRef<Set<string>>(new Set());
  const queue = useRef<SpokenNotification[]>([]);
  const speaking = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ENABLED_KEY) === "true";
      setEnabled(saved);
    } catch {
      setEnabled(false);
    }
    cursor.current = new Date().toISOString();
    setReady(true);
  }, []);

  const speakNext = useCallback(async () => {
    if (speaking.current || !enabled || queue.current.length === 0) return;
    const item = queue.current.shift();
    if (!item) return;
    speaking.current = true;
    const category = item.type === "ABSENCE_ALERT"
      ? "Student attendance alert"
      : item.type === "STAFF_ABSENCE_ALERT"
        ? "Staff attendance alert"
        : item.title.startsWith("[EMERGENCY]")
          ? "Emergency school alert"
          : "Mandatory school announcement";
    const text = `${category}. ${cleanTitle(item.title)}. ${item.message}`;

    try {
      const response = await fetch("/api/notifications/spoken-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error("Voice service unavailable");
      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);
      audio.onended = () => {
        URL.revokeObjectURL(audioUrl);
        speaking.current = false;
        void speakNext();
      };
      audio.onerror = () => {
        URL.revokeObjectURL(audioUrl);
        speaking.current = false;
        void fallbackSpeak(text).finally(() => {
          speaking.current = false;
          void speakNext();
        });
      };
      await audio.play();
    } catch {
      void fallbackSpeak(text).finally(() => {
        speaking.current = false;
        void speakNext();
      });
    }
  }, [enabled]);

  useEffect(() => {
    if (!ready || !enabled) return;
    let stopped = false;

    const poll = async () => {
      if (stopped) return;
      try {
        const response = await fetch(
          `/api/notifications/spoken-alerts?since=${encodeURIComponent(cursor.current)}`,
          { cache: "no-store" },
        );
        if (!response.ok) return;
        const data = await response.json() as { notifications?: SpokenNotification[] };
        const items = Array.isArray(data.notifications) ? data.notifications : [];
        for (const item of items) {
          if (spokenIds.current.has(item.id)) continue;
          spokenIds.current.add(item.id);
          queue.current.push(item);
        }
        if (items.length) {
          const latest = items.reduce((value, item) => item.createdAt > value ? item.createdAt : value, cursor.current);
          cursor.current = latest;
          if (spokenIds.current.size > 300) spokenIds.current = new Set(Array.from(spokenIds.current).slice(-150));
          void speakNext();
        } else {
          // Advance the cursor to avoid retrieving the same timestamp window repeatedly.
          cursor.current = new Date().toISOString();
        }
      } catch {
        // A temporary network failure is silent; the next poll retries.
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, POLL_INTERVAL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [enabled, ready, speakNext]);

  function toggle() {
    const next = !enabled;
    setEnabled(next);
    try {
      window.localStorage.setItem(ENABLED_KEY, String(next));
    } catch {
      // Session-only toggle remains available if storage is restricted.
    }
    if (next) {
      // This user gesture unlocks browser audio playback on Chrome and installed PWAs.
      void fallbackSpeak("Glory Schools spoken alerts are now enabled.");
    } else {
      queue.current = [];
      window.speechSynthesis?.cancel();
    }
  }

  if (!ready) return null;

  return (
    <div className="fixed bottom-24 right-4 z-40 sm:bottom-6 sm:right-6">
      <Button
        type="button"
        size="sm"
        variant={enabled ? "default" : "outline"}
        className="rounded-full shadow-lg"
        onClick={toggle}
        aria-pressed={enabled}
        title={enabled ? "Turn spoken school alerts off" : "Enable spoken school alerts"}
      >
        {enabled ? <Volume2 className="mr-2 h-4 w-4" /> : <VolumeX className="mr-2 h-4 w-4" />}
        {enabled ? "Spoken alerts on" : "Enable spoken alerts"}
      </Button>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { Loader2, Mic, MicOff, PhoneOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resolveVoicePage } from "@/lib/voice-pages";
import { cn } from "@/lib/utils";

// The microphone button for the Glory Schools voice assistant.
//
// Tapping it:
//  1. asks the browser for the microphone,
//  2. asks /api/voice/session for a pass + signed link (this checks the login),
//  3. starts the conversation, handing the pass to the agent as the
//     `session_token` variable. The agent's tools send it back on every call.
//
// The widget lives in the dashboard layout, so a conversation keeps going when
// the agent opens another page for the person.

type Line = { id: number; from: "user" | "agent"; text: string };

// End a little before the pass expires so the person is told, not cut off by an
// error in the middle of recording a payment.
const END_EARLY_SECONDS = 120;
const MAX_LINES = 20;

function VoiceAssistantInner({ role }: { role: string }) {
  const router = useRouter();
  const [panelOpen, setPanelOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const lineId = useRef(0);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const clearEndTimer = useCallback(() => {
    if (endTimer.current) {
      clearTimeout(endTimer.current);
      endTimer.current = null;
    }
  }, []);

  const conversation = useConversation({
    onMessage: ({ message, role: from }) => {
      if (!message) return;
      setLines((prev) =>
        [...prev, { id: ++lineId.current, from, text: message }].slice(-MAX_LINES)
      );
    },
    onError: () => {
      setNotice("The connection had a problem. Tap the microphone to try again.");
    },
    onDisconnect: () => {
      clearEndTimer();
    },
    clientTools: {
      open_page: ({ page }: { page?: unknown }) => {
        const result = resolveVoicePage(page, role);
        if (!result.ok) return result.message;
        router.push(result.href);
        return `Opened ${result.label}.`;
      },
    },
  });

  const { status, isSpeaking, isMuted, setMuted, startSession, endSession } =
    conversation;
  const connected = status === "connected";
  const busy = starting || status === "connecting";

  // Keep the newest line in view.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lines]);

  // Hang up and stop the timer if the widget goes away.
  const endRef = useRef(endSession);
  endRef.current = endSession;
  useEffect(() => {
    return () => {
      if (endTimer.current) clearTimeout(endTimer.current);
      try {
        endRef.current();
      } catch {
        // nothing to end
      }
    };
  }, []);

  async function start() {
    setNotice(null);
    setLines([]);
    setPanelOpen(true);
    setStarting(true);

    try {
      // Ask for the microphone first, from the tap, so the browser prompt
      // shows. The stream is released straight away; the SDK opens its own.
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        setNotice(
          "The microphone is blocked. Allow it for this site in your browser settings, then tap the microphone again."
        );
        return;
      }

      const res = await fetch("/api/voice/session", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        signedUrl?: string;
        sessionToken?: string;
        expiresInSeconds?: number;
      } | null;

      if (!res.ok || !data?.signedUrl || !data.sessionToken) {
        setNotice(data?.error ?? "Could not start the voice assistant. Try again.");
        return;
      }

      startSession({
        signedUrl: data.signedUrl,
        connectionType: "websocket",
        dynamicVariables: { session_token: data.sessionToken },
      });

      clearEndTimer();
      const seconds = Math.max((data.expiresInSeconds ?? 1800) - END_EARLY_SECONDS, 30);
      endTimer.current = setTimeout(() => {
        endRef.current();
        setNotice("This conversation ended to keep your account safe. Tap the microphone to start a new one.");
      }, seconds * 1000);
    } catch {
      setNotice("Could not reach the school app. Check your internet and try again.");
    } finally {
      setStarting(false);
    }
  }

  function hangUp() {
    clearEndTimer();
    endSession();
    setPanelOpen(false);
  }

  function onMainButton() {
    if (connected || busy) {
      setPanelOpen((open) => !open);
    } else {
      void start();
    }
  }

  const statusText = busy
    ? "Connecting..."
    : connected
      ? isSpeaking
        ? "Speaking..."
        : isMuted
          ? "Microphone is muted"
          : "Listening..."
      : "Not connected";

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 print:hidden">
      {panelOpen && (
        <div
          role="dialog"
          aria-label="Glory Schools voice assistant"
          className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-border bg-background shadow-xl"
        >
          <div className="flex items-center justify-between bg-navy px-4 py-3 text-ivory">
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold">School assistant</p>
              <p className="text-xs text-gold-soft" aria-live="polite">
                {statusText}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              aria-label="Minimise"
              className="rounded p-1 text-ivory/80 hover:bg-white/10 hover:text-ivory"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div ref={listRef} className="max-h-56 space-y-2 overflow-y-auto px-4 py-3 text-sm">
            {lines.length === 0 && !notice && (
              <p className="text-muted-foreground">
                {connected
                  ? "Go ahead and speak. For example: “What does Ada Okafor in JSS 2 owe?” or “Who is absent today?”"
                  : "Starting..."}
              </p>
            )}
            {lines.map((line) => (
              <p
                key={line.id}
                className={cn(
                  "rounded-md px-3 py-2",
                  line.from === "user"
                    ? "ml-6 bg-gold/20 text-navy"
                    : "mr-6 bg-muted text-foreground"
                )}
              >
                {line.text}
              </p>
            ))}
            {notice && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive" role="alert">
                {notice}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-border px-4 py-3">
            {connected ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMuted(!isMuted)}
                >
                  {isMuted ? <MicOff /> : <Mic />}
                  {isMuted ? "Unmute" : "Mute"}
                </Button>
                <Button type="button" variant="destructive" size="sm" onClick={hangUp}>
                  <PhoneOff />
                  End
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void start()}
              >
                {busy ? <Loader2 className="animate-spin" /> : <Mic />}
                {busy ? "Connecting..." : "Start again"}
              </Button>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onMainButton}
        aria-label={connected ? "Open the school assistant" : "Talk to the school assistant"}
        className={cn(
          "flex h-14 w-14 items-center justify-center rounded-full bg-gold text-navy shadow-lg transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          connected && "ring-4 ring-gold/40",
          connected && isSpeaking && "animate-pulse"
        )}
      >
        {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <Mic className="h-6 w-6" />}
      </button>
    </div>
  );
}

export function VoiceAssistant({ role }: { role: string }) {
  return (
    <ConversationProvider>
      <VoiceAssistantInner role={role} />
    </ConversationProvider>
  );
}

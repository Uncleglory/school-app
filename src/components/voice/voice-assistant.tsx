"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, X } from "lucide-react";
import { Conversation } from "@elevenlabs/client";
import { navItems } from "@/config/navigation";
import { resolveVoicePage } from "@/lib/voice-pages";

// The voice assistant is our own panel (not ElevenLabs' floating bubble), so
// the person always sees what is happening: asking for the microphone,
// connecting, listening, speaking, or a plain-words error.

type Phase = "idle" | "starting" | "listening" | "speaking" | "error";
type Line = { who: "you" | "assistant"; text: string };

type Session = Awaited<ReturnType<typeof Conversation.startSession>>;

const PHASE_TEXT: Record<Phase, string> = {
  idle: "",
  starting: "Connecting... allow the microphone if your phone asks.",
  listening: "Listening... speak now.",
  speaking: "Assistant is speaking...",
  error: "",
};

export function VoiceAssistant({ role }: { role: string }) {
  const router = useRouter();
  const routerRef = useRef(router);
  const session = useRef<Session | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [lines, setLines] = useState<Line[]>([]);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const stop = useCallback(async () => {
    const current = session.current;
    session.current = null;
    setPhase("idle");
    if (current) {
      try {
        await current.endSession();
      } catch {
        // already closed
      }
    }
  }, []);

  // Hang up if the person leaves the page.
  useEffect(() => {
    return () => {
      const current = session.current;
      session.current = null;
      if (current) void current.endSession().catch(() => {});
    };
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    setError("");
    setLines([]);
    setPhase("starting");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "This browser cannot use the microphone here. Open the app in Chrome or Safari over https."
        );
      }

      // Ask for the microphone first so a refusal gives a clear message.
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach((track) => track.stop());
      } catch {
        throw new Error(
          "The microphone is blocked. Tap the lock icon next to the web address, allow Microphone, then try again."
        );
      }

      const response = await fetch("/api/voice/session", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      const diagnosticId = typeof data.requestId === "string" ? data.requestId : "unavailable";
      if (!response.ok || !data.signedUrl || !data.sessionToken) {
        console.error("[voice-diagnostic]", { stage: "session_api_rejected", diagnosticId, httpStatus: response.status });
        throw new Error(data.error || "Could not start the voice assistant.");
      }

      console.info("[voice-diagnostic]", { stage: "sdk_start_requested", diagnosticId });
      const conversation = await Conversation.startSession({
        signedUrl: data.signedUrl,
        connectionType: "websocket",
        dynamicVariables: { session_token: data.sessionToken },
        clientTools: {
          open_school_page: ({ page }: { page?: unknown }) => {
            const href = resolveVoicePage(page, role, navItems);
            if (!href) return "That page is not available for this account. Your role may not have access.";
            routerRef.current.push(href);
            return "Navigation completed.";
          },
        },
        onModeChange: ({ mode }) => {
          setPhase(mode === "speaking" ? "speaking" : "listening");
        },
        onMessage: (message) => {
          const who = message.role === "user" ? "you" : "assistant";
          setLines((previous) =>
            [...previous, { who, text: message.message } as Line].slice(-6)
          );
        },
        onError: (message) => {
          console.error("[voice-diagnostic]", { stage: "sdk_on_error", diagnosticId, message: String(message || "unknown").slice(0, 180) });
          setError(message || "The voice connection had a problem.");
          setPhase("error");
        },
        onDisconnect: (details) => {
          console.info("[voice-diagnostic]", { stage: "sdk_disconnected", diagnosticId, reason: details.reason });
          session.current = null;
          if (details.reason === "error") {
            setError(
              details.message || "The voice connection was lost. Please try again."
            );
            setPhase("error");
          } else {
            setPhase("idle");
          }
        },
      });

      session.current = conversation;
      setPhase("listening");
    } catch (caught) {
      console.error("[voice-diagnostic]", { stage: "client_start_failed", errorName: caught instanceof Error ? caught.name : "unknown", errorMessage: caught instanceof Error ? caught.message.slice(0, 180) : "unknown" });
      session.current = null;
      setError(
        caught instanceof Error ? caught.message : "Could not start the voice assistant."
      );
      setPhase("error");
    }
  }, [role]);

  const active = phase === "starting" || phase === "listening" || phase === "speaking";

  return (
    <div className="fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2 print:hidden">
      {(active || phase === "error") && (
        <div className="w-72 max-w-full rounded-lg border border-border bg-card p-3 text-xs text-navy shadow-lg">
          {phase === "error" ? (
            <p className="font-medium text-red-700">{error}</p>
          ) : (
            <p className="font-medium">{PHASE_TEXT[phase]}</p>
          )}
          {lines.length > 0 && (
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {lines.map((line, index) => (
                <li key={index}>
                  <span className="font-semibold">
                    {line.who === "you" ? "You: " : "Assistant: "}
                  </span>
                  {line.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {active ? (
        <button
          type="button"
          onClick={stop}
          className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-navy shadow-lg"
        >
          {phase === "starting" ? <MicOff className="h-4 w-4" /> : <X className="h-4 w-4" />}
          Stop voice assistant
        </button>
      ) : (
        <button
          type="button"
          onClick={start}
          className="flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-medium text-ivory shadow-lg"
        >
          <Mic className="h-4 w-4" />
          {phase === "error" ? "Try again" : "Voice assistant"}
        </button>
      )}
    </div>
  );
}

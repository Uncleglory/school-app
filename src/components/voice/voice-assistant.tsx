"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, X } from "lucide-react";
import { Conversation } from "@elevenlabs/client";
import { navItems } from "@/config/navigation";
import { resolveVoicePage } from "@/lib/voice-pages";

type Phase = "idle" | "starting" | "listening" | "speaking" | "error";
type Line = { who: "you" | "assistant"; text: string };
type PaymentMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "MOBILE_MONEY" | "CHEQUE";
type PendingPayment = { invoiceId: string; amount: number; method: PaymentMethod; reference?: string };
type Session = Awaited<ReturnType<typeof Conversation.startSession>>;

function describeConnectionError(value: unknown): string {
  if (!(value instanceof Error)) return String(value).slice(0, 240);
  const error = value as Error & {
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
    reason?: unknown;
    cause?: unknown;
  };
  const scalar = (item: unknown) =>
    typeof item === "string" || typeof item === "number" || typeof item === "boolean"
      ? String(item).slice(0, 100)
      : undefined;
  const cause = error.cause;
  const causeInfo =
    cause instanceof Error
      ? { name: cause.name, message: cause.message.slice(0, 120) }
      : cause && typeof cause === "object"
        ? Object.fromEntries(
            ["name", "message", "code", "status", "statusCode", "reason"].flatMap((key) => {
              const item = (cause as Record<string, unknown>)[key];
              const value = scalar(item);
              return value === undefined ? [] : [[key, value]];
            })
          )
        : scalar(cause);
  return JSON.stringify({
    name: error.name,
    message: error.message.slice(0, 120),
    code: scalar(error.code),
    status: scalar(error.status),
    statusCode: scalar(error.statusCode),
    reason: scalar(error.reason),
    cause: causeInfo,
    propertyNames: Object.keys(error).slice(0, 12),
  }).slice(0, 240);
}

const PHASE_TEXT: Record<Phase, string> = {
  idle: "",
  starting: "Connecting... allow the microphone if your phone asks.",
  listening: "Listening... speak now.",
  speaking: "Glory AI is speaking...",
  error: "",
};

export function VoiceAssistant({ role }: { role: string }) {
  const router = useRouter();
  const routerRef = useRef(router);
  const session = useRef<Session | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [pendingPayment, setPendingPayment] = useState<PendingPayment | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const sessionToken = useRef("");
  const pendingPaymentResolver = useRef<((result: string) => void) | null>(null);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const report = useCallback((requestId: string, stage: string, detail?: unknown) => {
    const message = typeof detail === "string" ? detail : detail instanceof Error ? detail.message : "";
    void fetch("/api/voice/diagnostic", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId,
        stage,
        detail: message.slice(0, 240),
      }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const stop = useCallback(async () => {
    const current = session.current;
    session.current = null;
    setPhase("idle");
    pendingPaymentResolver.current?.("Payment approval cancelled because the voice session was stopped. No payment was recorded.");
    pendingPaymentResolver.current = null;
    setPendingPayment(null);
    sessionToken.current = "";
    if (current) {
      try {
        await current.endSession();
      } catch {
        // already closed
      }
    }
  }, []);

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
    let diagnosticId = "not-created";

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser cannot use the microphone here. Open the app in Chrome or Safari over https.");
      }

      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach((track) => track.stop());
      } catch {
        throw new Error("The microphone is blocked. Tap the lock icon next to the web address, allow Microphone, then try again.");
      }

      const response = await fetch("/api/voice/session", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      sessionToken.current = typeof data.sessionToken === "string" ? data.sessionToken : "";
      diagnosticId = typeof data.requestId === "string" ? data.requestId : "unavailable";
      if (!response.ok || !data.signedUrl || !data.sessionToken) {
        report(diagnosticId, "session_api_rejected", `HTTP ${response.status}: ${data.error || "missing session fields"}`);
        throw new Error(data.error || "Could not start the voice assistant.");
      }

      report(diagnosticId, "browser_sdk_start_requested", "Signed URL received; starting ElevenLabs WebSocket session.");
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
          record_payment: (args: {
            invoiceId: string;
            amount: number;
            method: PaymentMethod;
            reference?: string;
          }) => {
            if (!args.invoiceId || !Number.isFinite(args.amount) || args.amount <= 0) {
              return Promise.resolve("Payment details are incomplete. No payment was recorded.");
            }
            if (pendingPaymentResolver.current) {
              return Promise.resolve("Another payment is already awaiting approval. Complete or cancel that approval first.");
            }
            return new Promise<string>((resolve) => {
              pendingPaymentResolver.current = resolve;
              setPendingPayment({
                invoiceId: args.invoiceId,
                amount: args.amount,
                method: args.method,
                reference: args.reference,
              });
            });
          },
        },
        onModeChange: ({ mode }) => {
          report(diagnosticId, "browser_mode_changed", mode);
          setPhase(mode === "speaking" ? "speaking" : "listening");
        },
        onMessage: (message) => {
          const who = message.role === "user" ? "you" : "assistant";
          setLines((previous) => [...previous, { who, text: message.message } as Line].slice(-6));
        },
        onError: (message) => {
          report(diagnosticId, "browser_sdk_error", message || "unknown SDK error");
          setError(message || "The voice connection had a problem.");
          setPhase("error");
        },
        onDisconnect: (details) => {
          const disconnectDetail = `disconnect reason: ${details.reason}`;
          report(diagnosticId, "browser_sdk_disconnected", disconnectDetail);
          session.current = null;
          pendingPaymentResolver.current?.("The voice session ended before approval. No payment was recorded.");
          pendingPaymentResolver.current = null;
          setPendingPayment(null);
          sessionToken.current = "";
          if (details.reason === "error") {
            setError("The voice connection was lost. Please try again.");
            setPhase("error");
          } else {
            setPhase("idle");
          }
        },
      });

      session.current = conversation;
      report(diagnosticId, "browser_sdk_session_started", "ElevenLabs SDK startSession resolved.");
      setPhase("listening");
    } catch (caught) {
      const message = describeConnectionError(caught);
      report(diagnosticId, "browser_sdk_start_failed", message);
      session.current = null;
      setError(caught instanceof Error ? caught.message : "Could not start the voice assistant.");
      setPhase("error");
    }
  }, [role, report]);

  const active = phase === "starting" || phase === "listening" || phase === "speaking";

  const finishPaymentApproval = async (approved: boolean) => {
    const resolve = pendingPaymentResolver.current;
    const pending = pendingPayment;
    if (!resolve || !pending || paymentBusy) return;
    if (!approved) {
      pendingPaymentResolver.current = null;
      setPendingPayment(null);
      resolve("The user cancelled the payment. No payment was recorded.");
      return;
    }
    if (!sessionToken.current) {
      pendingPaymentResolver.current = null;
      setPendingPayment(null);
      resolve("The secure voice session has expired. No payment was recorded.");
      return;
    }
    setPaymentBusy(true);
    try {
      const response = await fetch("/api/voice/record-payment", {
        method: "POST",
        headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
        body: JSON.stringify({ ...pending, confirmed: true }),
      });
      const result = await response.json().catch(() => ({}));
      const message = response.ok ? JSON.stringify(result) : "Payment was not recorded: " + (result.error || "The server rejected the request.");
      pendingPaymentResolver.current = null;
      setPendingPayment(null);
      resolve(message);
    } catch {
      pendingPaymentResolver.current = null;
      setPendingPayment(null);
      resolve("The payment request could not be completed. Check the Fees page before trying again.");
    } finally {
      setPaymentBusy(false);
    }
  };

  return (
    <div className="fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2 print:hidden">
      {pendingPayment && (
        <div className="w-80 max-w-full rounded-xl border-2 border-amber-500 bg-card p-4 text-sm text-navy shadow-xl">
          <p className="font-semibold">Payment approval required</p>
          <p className="mt-2">Invoice: {pendingPayment.invoiceId}</p>
          <p>Amount: ₦{Math.round(pendingPayment.amount).toLocaleString("en-NG")}</p>
          <p>Method: {pendingPayment.method.replaceAll("_", " ").toLowerCase()}</p>
          {pendingPayment.reference && <p>Reference: {pendingPayment.reference}</p>}
          <p className="mt-2 text-xs text-muted-foreground">Glory AI cannot record this payment until you approve it here. Check that the details match what you heard.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={paymentBusy} onClick={() => void finishPaymentApproval(true)} className="rounded-md bg-navy px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
              {paymentBusy ? "Recording..." : "Approve payment"}
            </button>
            <button type="button" disabled={paymentBusy} onClick={() => void finishPaymentApproval(false)} className="rounded-md border border-border px-3 py-2 text-xs font-semibold disabled:opacity-50">
              Cancel
            </button>
          </div>
        </div>
      )}
      {(active || phase === "error") && (
        <div className="w-72 max-w-full rounded-lg border border-border bg-card p-3 text-xs text-navy shadow-lg">
          {phase === "error" ? <p className="font-medium text-red-700">{error}</p> : <p className="font-medium">{PHASE_TEXT[phase]}</p>}
          {lines.length > 0 && (
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {lines.map((line, index) => (
                <li key={index}>
                  <span className="font-semibold">{line.who === "you" ? "You: " : "Glory AI: "}</span>
                  {line.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {active ? (
        <button type="button" onClick={stop} className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-navy shadow-lg">
          {phase === "starting" ? <MicOff className="h-4 w-4" /> : <X className="h-4 w-4" />}
          Stop Glory AI
        </button>
      ) : (
        <button type="button" onClick={start} className="flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-medium text-ivory shadow-lg">
          <Mic className="h-4 w-4" />
          {phase === "error" ? "Try Glory AI again" : "Glory AI"}
        </button>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, X } from "lucide-react";
import { navItems } from "@/config/navigation";
import { resolveVoicePage } from "@/lib/voice-pages";

const TAG = "elevenlabs-convai";
const WIDGET_SRC = "https://elevenlabs.io/convai-widget/index.js";

async function loadWidgetScript() {
  if (customElements.get(TAG)) return;
  if (!document.querySelector(`script[src="${WIDGET_SRC}"]`)) {
    const script = document.createElement("script");
    script.src = WIDGET_SRC;
    script.async = true;
    document.body.appendChild(script);
  }
  await Promise.race([
    customElements.whenDefined(TAG),
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error("The voice widget took too long to load.")),
        10000
      )
    ),
  ]);
}

type CallEvent = CustomEvent<{
  config: { clientTools?: Record<string, (params: { page?: unknown }) => string> };
}>;

export function VoiceAssistant({ role }: { role: string }) {
  const router = useRouter();
  const routerRef = useRef(router);
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "open">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const close = useCallback(() => {
    holder.current?.replaceChildren();
    setState("idle");
  }, []);

  const open = useCallback(async () => {
    setState("loading");
    setMessage("");
    try {
      const response = await fetch("/api/voice/session", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.signedUrl || !data.sessionToken) {
        throw new Error(data.error || "Could not start the voice assistant.");
      }

      await loadWidgetScript();

      const widget = document.createElement(TAG);
      widget.setAttribute("signed-url", data.signedUrl);
      widget.setAttribute(
        "dynamic-variables",
        JSON.stringify({ session_token: data.sessionToken })
      );
      widget.addEventListener(`${TAG}:call`, (event) => {
        (event as CallEvent).detail.config.clientTools = {
          open_page: ({ page }) => {
            const href = resolveVoicePage(page, role, navItems);
            if (!href) return "That page is not available for this account.";
            routerRef.current.push(href);
            return "Opened.";
          },
        };
      });

      holder.current?.replaceChildren(widget);
      setState("open");
    } catch (error) {
      setState("idle");
      setMessage(
        error instanceof Error ? error.message : "Could not start the voice assistant."
      );
    }
  }, [role]);

  return (
    <>
      <div ref={holder} />
      <div className="fixed bottom-4 left-4 z-50 flex flex-col items-start gap-2 print:hidden">
        {message && (
          <p className="max-w-64 rounded-md border border-border bg-card px-3 py-2 text-xs text-navy shadow">
            {message}
          </p>
        )}
        {state === "open" ? (
          <button
            type="button"
            onClick={close}
            className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-xs font-medium text-navy shadow"
          >
            <X className="h-4 w-4" />
            Close voice assistant
          </button>
        ) : (
          <button
            type="button"
            onClick={open}
            disabled={state === "loading"}
            className="flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-medium text-ivory shadow-lg disabled:opacity-60"
          >
            <Mic className="h-4 w-4" />
            {state === "loading" ? "Starting..." : "Voice assistant"}
          </button>
        )}
      </div>
    </>
  );
}

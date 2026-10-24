"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = "install-prompt-hidden-until";

function hiddenNow() {
  try {
    const until = Number(localStorage.getItem(KEY) || 0);
    return until > Date.now();
  } catch {
    return false;
  }
}
function hideFor(days: number) {
  try {
    localStorage.setItem(KEY, String(Date.now() + days * 24 * 3600 * 1000));
  } catch {
    /* storage may be unavailable; the banner just shows again next time */
  }
}

/** A small banner that offers to put the school app on the phone's home screen. */
export function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
    if (standalone || hiddenNow()) return;

    const ua = navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (isIos && isSafari) {
      setIos(true);
      setShow(true);
    }

    function onPrompt(e: Event) {
      e.preventDefault();
      setEvent(e as InstallEvent);
      setShow(true);
    }
    function onInstalled() {
      setShow(false);
      hideFor(365);
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!show) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-gold/60 bg-gold/10 px-4 py-3 text-sm print:hidden">
      <span className="flex-1">
        {ios
          ? "Put Glory Schools on your phone: tap the Share button in Safari, then choose Add to Home Screen."
          : "Install the Glory Schools app on this phone so it opens like a normal app."}
      </span>
      {event && (
        <Button
          type="button"
          size="sm"
          onClick={async () => {
            try {
              await event.prompt();
              await event.userChoice;
            } catch {
              /* the person closed the prompt */
            }
            setEvent(null);
            setShow(false);
          }}
        >
          Install
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          hideFor(14);
          setShow(false);
        }}
      >
        {ios ? "Got it" : "Not now"}
      </Button>
    </div>
  );
}

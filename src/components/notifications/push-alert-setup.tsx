"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PushAlertSetup() {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const available = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(available);
    if (!available) return;
    navigator.serviceWorker.getRegistration("/").then(async (registration) => {
      if (!registration) return;
      const subscription = await registration.pushManager.getSubscription();
      setEnabled(Boolean(subscription));
    }).catch(() => {});
  }, []);

  async function enable() {
    setBusy(true);
    setMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("This browser does not support background notifications.");
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Please allow notifications for Glory Schools in your browser settings.");
      const config = await fetch("/api/push/subscriptions", { cache: "no-store" });
      const configData = await config.json();
      if (!config.ok || !configData.publicKey) throw new Error(configData.error || "Push setup is unavailable.");
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: Uint8Array.from(atob(configData.publicKey.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - configData.publicKey.length % 4) % 4)), (c) => c.charCodeAt(0)),
        });
      }
      const saved = await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      const result = await saved.json();
      if (!saved.ok) throw new Error(result.error || "Could not save this device.");
      setEnabled(true);
      setMessage("Background school alerts are enabled on this device.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not enable background alerts.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscriptions", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setEnabled(false);
      setMessage("Background alerts are disabled on this device.");
    } catch {
      setMessage("Could not disable background alerts. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;
  return (
    <div className="fixed bottom-36 right-4 z-40 flex max-w-[min(92vw,360px)] flex-col items-end gap-2 sm:bottom-20 sm:right-6">
      <Button type="button" size="sm" variant={enabled ? "secondary" : "default"} className="rounded-full shadow-lg" disabled={busy} onClick={enabled ? disable : enable}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : enabled ? <BellOff className="mr-2 h-4 w-4" /> : <Bell className="mr-2 h-4 w-4" />}
        {enabled ? "Background alerts on" : "Enable background alerts"}
      </Button>
      {message && <p role="status" className="rounded-lg bg-background/95 px-3 py-2 text-xs shadow">{message}</p>}
    </div>
  );
}

"use client";

import { useState } from "react";
import { setSmsOnPayment } from "@/server/actions/messaging";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export function AutoSmsPanel({ initialOn, isAdmin, smsReady }: { initialOn: boolean; isAdmin: boolean; smsReady: boolean }) {
  const [on, setOn] = useState(initialOn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    const next = !on;
    if (next && !confirm("Turn on automatic texts? From now on, every payment you record will text that child's parent (one SMS each, which costs a little credit).")) return;
    setBusy(true);
    setError("");
    try {
      await setSmsOnPayment(next);
      setOn(next);
    } catch (e: any) {
      setError(e?.message || "Could not change this.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Automatic texts to parents</CardTitle>
        <CardDescription>
          Payment received: when ON, recording a payment texts the parent number saved on the child (amount, receipt number, balance).
          Report cards: after you publish a class on the Report Cards page, a button lets you text those parents (you see the count and the message first).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Payment texts are <b className={on ? "text-emerald-700" : "text-amber-700"}>{on ? "ON" : "OFF"}</b></span>
          {isAdmin ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={toggle}>{on ? "Turn off" : "Turn on"}</Button>
          ) : (
            <span className="text-muted-foreground">(only the proprietor can change this)</span>
          )}
        </div>
        {!smsReady && <p className="text-sm text-amber-700">SMS is not set up yet, so nothing can be sent.</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

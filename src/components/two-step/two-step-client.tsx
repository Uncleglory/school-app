"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { beginTwoStepSetup, confirmTwoStepSetup, disableTwoStep } from "@/server/actions/two-step";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export function TwoStepClient({ email, enabled, recoveryLeft, channels }: { email: string; enabled: boolean; recoveryLeft: number; channels?: { sms?: string; email?: string } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [password, setPassword] = useState("");
  const [offCode, setOffCode] = useState("");
  const [copied, setCopied] = useState("");

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    } catch {
      setCopied("");
    }
  }

  // Right after switching on: the recovery codes are shown once and must be saved.
  if (recovery) {
    return (
      <Card className="border-amber-300">
        <CardHeader>
          <CardTitle className="text-base">Two-step login is ON. Save your recovery codes now.</CardTitle>
          <CardDescription>
            If you lose your phone, each of these codes lets you sign in once. They are shown only this one time, so save
            them somewhere safe that is not this phone alone (for example, a private note in your Google account).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 rounded-md bg-muted p-3 font-mono text-sm">
            {recovery.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => copy(recovery.join("\n"), "codes")}>
              {copied === "codes" ? "Copied" : "Copy the codes"}
            </Button>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I have saved these recovery codes.
          </label>
          <Button
            type="button"
            disabled={!saved}
            onClick={() => {
              setRecovery(null);
              router.refresh();
            }}
          >
            Done
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</div>}

      {!enabled && !setup && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Status: OFF</CardTitle>
            <CardDescription>
              You will need an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or
              Authy. Your phone&apos;s date and time must be set to automatic.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setSetup(await beginTwoStepSetup());
                })
              }
            >
              Turn on two-step login
            </Button>
          </CardContent>
        </Card>
      )}

      {!enabled && setup && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add this account to your authenticator app</CardTitle>
            <CardDescription>It is not switched on until you type a code from the app below.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ol className="list-decimal space-y-3 pl-5 text-sm">
              <li>
                Open your authenticator app and choose <b>Add account</b> / <b>Enter a setup key</b>. Use the account name{" "}
                <b>{email}</b> and this key:
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="rounded bg-muted px-2 py-1 font-mono text-sm tracking-wider break-all">{setup.secret}</code>
                  <Button type="button" size="sm" variant="outline" onClick={() => copy(setup.secret, "key")}>
                    {copied === "key" ? "Copied" : "Copy key"}
                  </Button>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Type of key: time-based. On a phone you can also try{" "}
                  <a href={setup.uri} className="underline">tapping here to open your authenticator app</a>.
                </p>
              </li>
              <li>
                The app now shows a 6-digit code that changes every 30 seconds. Type the current code here:
                <div className="mt-2 flex flex-wrap gap-2">
                  <Input
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    className="w-40 tracking-widest"
                  />
                  <Button
                    type="button"
                    disabled={busy || code.replace(/\s/g, "").length !== 6}
                    onClick={() =>
                      run(async () => {
                        const r = await confirmTwoStepSetup(code);
                        setRecovery(r.recoveryCodes);
                        setSetup(null);
                        setCode("");
                      })
                    }
                  >
                    Confirm and switch on
                  </Button>
                </div>
              </li>
            </ol>
          </CardContent>
        </Card>
      )}

      {enabled && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base text-emerald-700">Status: ON</CardTitle>
            <CardDescription>
              Signing in now needs your password and a code from your authenticator app (or one sent by text or email). You have {recoveryLeft} recovery
              code{recoveryLeft === 1 ? "" : "s"} left.
              {recoveryLeft <= 2 ? " Consider turning it off and on again to get a fresh set." : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">Back-up ways to get in</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                <li>Authenticator app (main way)</li>
                <li>{channels?.sms ? `Code by text message to ${channels.sms}` : "Text message: no valid phone number saved on your account"}</li>
                <li>{channels?.email ? `Code by email to ${channels.email}` : "Email: no email saved"}</li>
                <li>{recoveryLeft} recovery code{recoveryLeft === 1 ? "" : "s"}</li>
              </ul>
              <p className="mt-1 text-xs text-muted-foreground">
                On the sign-in screen, after your password, tap &quot;Text me a code&quot; or &quot;Email me a code&quot;. Each code works once and lasts 10 minutes. Emails may only reach the school&apos;s main address until the email domain is verified.
              </p>
            </div>
            <p className="text-sm font-medium">Turn it off</p>
            <div className="flex flex-wrap gap-2">
              <Input type="password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-56" autoComplete="current-password" />
              <Input placeholder="Current code or recovery code" value={offCode} onChange={(e) => setOffCode(e.target.value)} className="w-64" autoComplete="one-time-code" />
              <Button
                type="button"
                variant="outline"
                disabled={busy || !password || !offCode}
                onClick={() =>
                  run(async () => {
                    await disableTwoStep({ password, code: offCode });
                    setPassword("");
                    setOffCode("");
                    router.refresh();
                  })
                }
              >
                Turn off
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

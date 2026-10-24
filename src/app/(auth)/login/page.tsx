"use client";

import { useActionState, useState } from "react";
import { loginAction, requestLoginOtp, type LoginState } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff } from "lucide-react";

const initialState: LoginState = {};

export default function LoginPage() {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const [showPassword, setShowPassword] = useState(false);
  // Kept in state so they are not wiped when the page asks for the two-step code
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otpMsg, setOtpMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  async function sendCode(channel: "sms" | "email") {
    setOtpBusy(true);
    setOtpMsg(null);
    const r = await requestLoginOtp(identifier, password, channel);
    setOtpMsg({ ok: r.ok, text: r.message });
    setOtpBusy(false);
  }

  return (
    <div className="min-h-screen grid md:grid-cols-2">
      <div className="hidden md:flex flex-col justify-between bg-navy text-ivory p-10">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-md bg-gold font-display text-xl font-bold text-navy">
            GS
          </div>
          <div>
            <p className="font-display text-2xl font-semibold leading-none">Glory Schools</p>
            <p className="text-[11px] tracking-[0.22em] uppercase text-gold-soft mt-1">360</p>
          </div>
        </div>
        <div>
          <h1 className="font-display text-5xl leading-tight">A richer way to run the school.</h1>
          <p className="mt-4 max-w-sm text-ivory/70">
            Students, staff, fees, attendance and results — in one calm, gold-and-navy workspace.
          </p>
        </div>
        <p className="text-xs text-ivory/40">Excellence in education</p>
      </div>

      <div className="flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm">
          <div className="md:hidden mb-8 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-gold font-display text-lg font-bold text-navy">
              GS
            </div>
            <p className="font-display text-xl font-semibold">Glory Schools 360</p>
          </div>
          <h2 className="font-display text-3xl text-navy">Sign in</h2>
          <p className="text-sm text-muted-foreground mt-1 mb-6">
            Staff: use your email. Parents: use your phone number. Students: use your admission number.
          </p>

          <form action={formAction} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email, Phone or Admission Number</Label>
              <Input
                id="email"
                name="email"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="email, phone number or admission number"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={isPending}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  disabled={isPending}
                  className="h-11 pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  tabIndex={0}
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" aria-hidden />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden />
                  )}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Tap the eye to show or hide your password so you can check for mistakes.
              </p>
            </div>

            {state?.needCode && (
              <div className="space-y-2 rounded-md border border-gold/60 bg-gold/10 p-3">
                <Label htmlFor="code">Two-step code</Label>
                <Input
                  id="code"
                  name="code"
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  placeholder="6-digit code or recovery code"
                  disabled={isPending}
                  className="h-11 tracking-widest"
                />
                <p className="text-xs text-muted-foreground">
                  Open your authenticator app and type the 6-digit code for Glory Schools. Lost your phone? Type one of
                  your recovery codes instead.
                </p>
                {(state.channels?.sms || state.channels?.email) && (
                  <div className="space-y-2 border-t pt-2">
                    <p className="text-xs font-medium">Cannot use the app? Get a code another way:</p>
                    <div className="flex flex-wrap gap-2">
                      {state.channels?.sms && (
                        <Button type="button" variant="outline" size="sm" disabled={otpBusy || isPending} onClick={() => sendCode("sms")}>
                          Text me a code ({state.channels.sms})
                        </Button>
                      )}
                      {state.channels?.email && (
                        <Button type="button" variant="outline" size="sm" disabled={otpBusy || isPending} onClick={() => sendCode("email")}>
                          Email me a code ({state.channels.email})
                        </Button>
                      )}
                    </div>
                    {otpMsg && (
                      <p className={`text-xs ${otpMsg.ok ? "text-emerald-700" : "text-destructive"}`}>{otpMsg.text}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {state?.error && (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {state.error}
              </div>
            )}

            <Button type="submit" className="w-full h-11 font-semibold" disabled={isPending}>
              {isPending ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { changePasswordAction, logoutAfterPasswordChange } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff } from "lucide-react";

function PasswordField({
  id,
  name,
  label,
  autoComplete,
  minLength,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          className="pr-11"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? (
            <EyeOff className="h-5 w-5" aria-hidden />
          ) : (
            <Eye className="h-5 w-5" aria-hidden />
          )}
        </button>
      </div>
    </div>
  );
}

export function ChangePasswordForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);

    let saved = false;
    try {
      const formData = new FormData(e.currentTarget);
      const result = await changePasswordAction(formData);

      if (!result?.success) {
        setError(
          result?.error ||
            "Could not change the password. Please try again.",
        );
        setBusy(false);
        return;
      }
      saved = true;
    } catch {
      setError("Could not change the password. Please try again.");
      setBusy(false);
      return;
    }

    // The new password is saved. Now sign out so the person logs in with it.
    // If signing out fails for any reason, the password is still changed,
    // so never show a "could not change" error from here on.
    if (saved) {
      setDone(true);
      try {
        await logoutAfterPasswordChange();
      } catch {
        // ignore: the redirect below still takes them to the login page
      }
      window.location.assign("/login?passwordChanged=1");
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border p-5">
      <PasswordField
        id="currentPassword"
        name="currentPassword"
        label="Current password"
        autoComplete="current-password"
      />
      <PasswordField
        id="newPassword"
        name="newPassword"
        label="New private password"
        autoComplete="new-password"
        minLength={8}
      />
      <PasswordField
        id="confirmPassword"
        name="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        minLength={8}
      />
      {done && (
        <p role="status" className="text-sm text-green-700">
          Password changed. Taking you to the login page — sign in with your new password.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {done ? "Password changed" : busy ? "Updating password…" : "Change password"}
      </Button>
    </form>
  );
}

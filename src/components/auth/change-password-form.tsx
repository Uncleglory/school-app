"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { changePasswordAction } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ChangePasswordForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(formData: FormData) {
    setError("");
    setBusy(true);
    try {
      await changePasswordAction(formData);
      await signOut({ redirectTo: "/login?passwordChanged=1" });
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      setError(message || "Could not change the password. Please try again.");
      setBusy(false);
    }
  }
  return (
    <form action={submit} className="space-y-4 rounded-xl border p-5">
      <div className="space-y-2">
        <Label htmlFor="currentPassword">Temporary/current password</Label>
        <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="newPassword">New private password</Label>
        <Input id="newPassword" name="newPassword" type="password" minLength={8} autoComplete="new-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirm new password</Label>
        <Input id="confirmPassword" name="confirmPassword" type="password" minLength={8} autoComplete="new-password" required />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Updating password…" : "Change password"}</Button>
    </form>
  );
}

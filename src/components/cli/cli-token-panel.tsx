"use client";

import { useState } from "react";

type TokenResponse = {
  token?: string;
  expiresInSeconds?: number;
  error?: { message?: string };
};

export default function CliTokenPanel() {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function generateToken() {
    setBusy(true);
    setMessage("");
    setToken("");
    try {
      const response = await fetch("/api/cli/v1/token", {
        method: "POST",
        cache: "no-store",
      });
      const result = (await response.json()) as TokenResponse;
      if (!response.ok || !result.token) {
        setMessage(result.error?.message ?? "Unable to generate a CLI token.");
        return;
      }
      setToken(result.token);
      setMessage(`Token generated. It expires in ${Math.floor((result.expiresInSeconds ?? 600) / 60)} minutes.`);
    } catch {
      setMessage("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token);
      setMessage("Token copied. Paste it into the Glory Schools CLI when prompted.");
    } catch {
      setMessage("Copy was blocked by this browser. Select and copy the token manually.");
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-800">Glory Schools</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">CLI access</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Generate a short-lived token for the standalone school command-line tool. The token grants read-only access and expires automatically after 10 minutes.
        </p>
        <div className="mt-6 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">
          Keep this token private. Anyone holding it can read school information permitted by your staff role until it expires. Do not send it in a message or screenshot.
        </div>
        <button
          type="button"
          onClick={generateToken}
          disabled={busy}
          className="mt-6 rounded-lg bg-blue-900 px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "Generating..." : "Generate 10-minute token"}
        </button>
        {message ? <p className="mt-4 text-sm text-slate-700" role="status">{message}</p> : null}
        {token ? (
          <div className="mt-4">
            <label htmlFor="cli-token" className="mb-2 block text-sm font-semibold text-slate-800">Your temporary token</label>
            <textarea
              id="cli-token"
              readOnly
              value={token}
              rows={4}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800"
            />
            <button
              type="button"
              onClick={copyToken}
              className="mt-3 rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-900"
            >
              Copy token
            </button>
          </div>
        ) : null}
        <p className="mt-6 text-xs leading-5 text-slate-500">
          Access is checked against your current staff account on every request. Deactivated accounts and changed permissions lose access immediately. The CLI cannot record payments or modify student records.
        </p>
      </div>
    </main>
  );
}

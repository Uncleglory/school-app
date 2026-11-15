"use client";

import { useState } from "react";

type TokenResponse = {
  token?: string;
  expiresInSeconds?: number;
  error?: { message?: string };
};

type Props = { role: string };

const COMMANDS = [
  { label: "Examination sessions", path: "/api/cli/v1/exams", roles: ["ADMIN", "MANAGER"] },
  { label: "Student directory", path: "/api/cli/v1/students", roles: ["ADMIN", "MANAGER", "REGISTRAR"] },
  { label: "Classes", path: "/api/cli/v1/classes", roles: ["ADMIN", "MANAGER", "REGISTRAR"] },
  { label: "Attendance records", path: "/api/cli/v1/attendance", roles: ["ADMIN", "MANAGER", "REGISTRAR"] },
  { label: "Fee invoices and receipts", path: "/api/cli/v1/fees/invoices", roles: ["ADMIN", "ACCOUNTANT"] },
] as const;

export default function CliTokenPanel({ role }: Props) {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeCommand, setActiveCommand] = useState("");
  const [result, setResult] = useState("");
  const [resultLabel, setResultLabel] = useState("");

  async function generateToken() {
    setBusy(true);
    setMessage("");
    setToken("");
    try {
      const response = await fetch("/api/cli/v1/token", {
        method: "POST",
        cache: "no-store",
      });
      const data = (await response.json()) as TokenResponse;
      if (!response.ok || !data.token) {
        setMessage(data.error?.message ?? "Unable to generate a CLI token.");
        return;
      }
      setToken(data.token);
      setMessage(`Token generated. It expires in ${Math.floor((data.expiresInSeconds ?? 600) / 60)} minutes.`);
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

  async function runCommand(label: string, path: string) {
    setActiveCommand(label);
    setResultLabel(label);
    setResult("");
    try {
      const response = await fetch(path, { method: "GET", cache: "no-store" });
      const data = await response.json();
      setResult(JSON.stringify(data, null, 2));
      if (!response.ok) setMessage(data?.error?.message ?? "The read request was not successful.");
      else setMessage(`${label}: read completed successfully. No records were changed.`);
    } catch {
      setMessage("Network error. The read request could not be completed.");
    } finally {
      setActiveCommand("");
    }
  }

  const availableCommands = COMMANDS.filter((command) => (command.roles as readonly string[]).includes(role));

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-800">Glory Schools</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Read-only command centre</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Run approved enquiries across examinations, students, classes, attendance and fees. Access is limited by your current staff role. These commands only read information.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {availableCommands.map((command) => (
            <button
              key={command.path}
              type="button"
              onClick={() => runCommand(command.label, command.path)}
              disabled={Boolean(activeCommand)}
              className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-4 text-left text-sm font-semibold text-blue-950 hover:bg-blue-100 disabled:opacity-60"
            >
              {activeCommand === command.label ? "Loading..." : command.label}
              <span className="mt-1 block text-xs font-normal text-blue-800">Read data · No changes</span>
            </button>
          ))}
        </div>
        {message ? <p className="mt-4 text-sm text-slate-700" role="status">{message}</p> : null}
        {result ? (
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Result: {resultLabel}</h2>
              <button type="button" onClick={() => { void navigator.clipboard.writeText(result); }} className="text-sm font-semibold text-blue-800">Copy JSON</button>
            </div>
            <pre className="max-h-[28rem] overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-5 text-slate-100">{result}</pre>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-950">Standalone CLI access</h2>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Generate a short-lived token for the separate Glory Schools command-line tool. It expires automatically after 10 minutes.
        </p>
        <div className="mt-5 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">
          Keep this token private. Anyone holding it can read school information permitted by your staff role until it expires. Do not send it in a message or screenshot.
        </div>
        <button type="button" onClick={generateToken} disabled={busy} className="mt-5 rounded-lg bg-blue-900 px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? "Generating..." : "Generate 10-minute token"}
        </button>
        {message ? <p className="mt-4 text-sm text-slate-700" role="status">{message}</p> : null}
        {token ? (
          <div className="mt-4">
            <label htmlFor="cli-token" className="mb-2 block text-sm font-semibold text-slate-800">Your temporary token</label>
            <textarea id="cli-token" readOnly value={token} rows={4} className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800" />
            <button type="button" onClick={copyToken} className="mt-3 rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-900">Copy token</button>
          </div>
        ) : null}
        <p className="mt-6 text-xs leading-5 text-slate-500">
          Access is checked against your current staff account on every request. Deactivated accounts and changed permissions lose access immediately. The CLI cannot record payments or modify student records.
        </p>
      </section>
    </main>
  );
}

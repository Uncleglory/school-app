"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createParentLogins, type CreatedParent } from "@/server/actions/parent-logins";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

const PRINT_CSS = `
@media screen { .pl-print-root { display: none !important; } }
@media print {
  @page { size: A4 portrait; margin: 8mm; }
  html, body { background: #fff !important; height: auto !important; }
  aside, header { display: none !important; }
  [data-dashboard-shell], [data-dashboard-shell] > div { display: block !important; min-height: 0 !important; }
  [data-dashboard-shell] main { overflow: visible !important; padding: 0 !important; }
  .rc-screen-only { display: none !important; }
  .pl-print-root { display: grid !important; grid-template-columns: 1fr 1fr; gap: 4mm; }
  .pl-slip { border: 1.5px dashed #555; padding: 4mm; font-size: 11px; line-height: 1.4; break-inside: avoid; }
  .pl-slip h4 { margin: 0 0 2mm; font-size: 13px; }
  .pl-slip .pw { font-family: monospace; font-size: 15px; font-weight: bold; }
}`;

export function ParentLoginsClient({ overview }: { overview: { families: number; withLogin: number; noValidPhone: number } }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [created, setCreated] = useState<CreatedParent[]>([]);
  const [failed, setFailed] = useState(0);
  const [message, setMessage] = useState("");

  const pending = overview.families - overview.withLogin;

  async function run() {
    setRunning(true);
    setMessage("");
    setCreated([]);
    setFailed(0);
    let all: CreatedParent[] = [];
    let fails = 0;
    try {
      for (let round = 0; round < 40; round++) {
        const res = await createParentLogins();
        all = [...all, ...res.created];
        fails += res.failed.length;
        setCreated(all);
        setFailed(fails);
        if (res.remaining === 0 || res.created.length === 0) break;
      }
      setMessage(
        all.length === 0
          ? "Every parent number already has a login. Any new children were linked to their parent's login."
          : `Done. ${all.length} parent logins created. Print the slips now: the passwords cannot be shown again.`,
      );
      router.refresh();
    } catch (e: any) {
      setMessage(e?.message || "Something went wrong. Try again.");
    } finally {
      setRunning(false);
    }
  }

  const sorted = [...created].sort((a, b) => a.children[0].localeCompare(b.children[0]));

  function downloadCsv() {
    const lines = [
      "Parent,Phone (login ID),Children,Password",
      ...sorted.map((r) => [r.parentName, r.phone, r.children.join("; "), r.password].map((v) => `"${v.replace(/"/g, '""')}"`).join(",")),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "parent-logins.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <style>{PRINT_CSS}</style>

      {message && (
        <div className="rc-screen-only rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {message}
          <button className="ml-3 underline" onClick={() => setMessage("")}>dismiss</button>
        </div>
      )}

      <Card className="rc-screen-only">
        <CardHeader>
          <CardTitle className="text-base">Create parent logins</CardTitle>
          <CardDescription>
            One login per parent phone number. Brothers and sisters with the same number share one login and the parent
            sees all of them. Each parent must change the password when they first sign in.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">
            <strong>{overview.families}</strong> parent numbers · <strong>{overview.withLogin}</strong> already have a login ·{" "}
            <strong>{pending}</strong> still need one
            {overview.noValidPhone > 0 && (
              <span className="text-muted-foreground"> · {overview.noValidPhone} students have no valid parent number yet</span>
            )}
          </p>
          <Button type="button" onClick={run} disabled={running}>
            {running ? "Creating logins..." : pending > 0 ? `Create ${pending} parent login${pending === 1 ? "" : "s"}` : "Link new children"}
          </Button>
          {running && <p className="text-xs text-muted-foreground">{created.length} created so far. Keep this page open.</p>}
          <p className="text-xs text-muted-foreground">
            Hand each slip only to the right parent: the password on it is what keeps the child&apos;s fee details private.
            If a number on a child&apos;s record is wrong, correct it on the Students page before giving out the slip.
          </p>
        </CardContent>
      </Card>

      {created.length > 0 && (
        <Card className="rc-screen-only">
          <CardHeader>
            <CardTitle className="text-base">New logins ({created.length})</CardTitle>
            <CardDescription>
              Print the slips or save the list now. Passwords cannot be shown again.
              {failed > 0 && ` ${failed} could not be created; run it again to retry.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Button type="button" onClick={() => window.print()}>Print slips (one per parent)</Button>
              <Button type="button" variant="outline" onClick={downloadCsv}>Download for Excel</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 font-medium">Children</th>
                    <th className="pb-2 font-medium">Parent</th>
                    <th className="pb-2 font-medium">Login (phone)</th>
                    <th className="pb-2 font-medium">Password</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.phone} className="border-b last:border-0">
                      <td className="py-2">{r.children.join(", ")}</td>
                      <td className="py-2">{r.parentName}</td>
                      <td className="py-2 font-mono text-xs">{r.phone}</td>
                      <td className="py-2 font-mono">{r.password}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="pl-print-root">
        {sorted.map((r) => (
          <div key={r.phone} className="pl-slip">
            <h4>Glory Schools - Parent Login</h4>
            <div>{r.parentName}</div>
            <div>Children: {r.children.join(", ")}</div>
            <div>Login ID: <strong>{r.phone}</strong> (your phone number)</div>
            <div>Password: <span className="pw">{r.password}</span></div>
            <div style={{ marginTop: "2mm" }}>Sign in on the school app. You will be asked to choose your own password.</div>
          </div>
        ))}
      </div>
    </div>
  );
}

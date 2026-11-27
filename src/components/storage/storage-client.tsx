"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteUnusedFiles, getStorageReport } from "@/server/actions/storage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Report = Awaited<ReturnType<typeof getStorageReport>>;

const LIMIT = 1024 ** 3;
const mb = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(1)} MB`);

export function StorageClient() {
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setReport(await getStorageReport());
    } catch (e: any) {
      setError(e?.message || "Could not read storage. If the free limit was reached, it works again once Vercel lifts the pause.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function clean() {
    if (!report) return;
    if (!confirm(`Delete ${report.unusedCount} unused files (${mb(report.unusedSize)})? This cannot be undone.`)) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      const r = await deleteUnusedFiles();
      setNote(`Deleted ${r.deleted} files and freed ${mb(r.freed)}.`);
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not delete. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const pct = report ? Math.min(100, Math.round((report.total / LIMIT) * 100)) : 0;
  const usageTone = pct > 85 ? "bg-rose-500" : pct > 60 ? "bg-amber-500" : "bg-emerald-500";

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-sky-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-200">Glory Schools · Administration</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Storage overview</h2>
            <p className="mt-2 text-sm leading-6 text-blue-100/85">
              Monitor uploaded school files, understand what uses the space, and review files that are no longer linked to school records.
            </p>
          </div>
          <Button type="button" variant="secondary" onClick={load} disabled={loading || busy} className="shrink-0">
            {loading ? "Refreshing…" : "Refresh storage"}
          </Button>
        </div>
        <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur">
            <p className="text-xs text-blue-100">Storage used</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{report ? mb(report.total) : "—"}</p>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur">
            <p className="text-xs text-blue-100">Files stored</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{report ? report.count.toLocaleString() : "—"}</p>
          </div>
          <div className="col-span-2 rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur sm:col-span-1">
            <p className="text-xs text-blue-100">Unused files to review</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{report ? report.unusedCount.toLocaleString() : "—"}</p>
          </div>
        </div>
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {note && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{note}</div>}
      {loading && !report && <div className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">Reading your school storage…</div>}

      {report && (
        <>
          <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
            <Card className="rounded-2xl">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Storage capacity</CardTitle>
                <CardDescription>Current usage against the 1 GB free-plan allowance.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-3xl font-bold tracking-tight tabular-nums">{mb(report.total)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">of 1 GB available</p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">{pct}% used</p>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full transition-all ${usageTone}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                  <span>0 MB</span><span>{mb(Math.max(0, LIMIT - report.total))} remaining</span><span>1 GB</span>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Storage by category</CardTitle>
                <CardDescription>Which parts of the school platform use the most space.</CardDescription>
              </CardHeader>
              <CardContent>
                {report.byKind.length ? (
                  <div className="space-y-3">
                    {report.byKind.map((k) => (
                      <div key={k.kind} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate font-medium">{k.kind}</span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">{mb(k.size)} · {k.count} files</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-blue-600" style={{ width: `${report.total ? Math.max(1, (k.size / report.total) * 100) : 0}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-sm text-muted-foreground">No uploaded files were found.</p>}
              </CardContent>
            </Card>
          </div>

          {report.unusedCount > 0 && (
            <Card className="overflow-hidden rounded-2xl border-amber-300">
              <div className="h-1 bg-amber-400" />
              <CardHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle className="text-base">Unused files review</CardTitle>
                    <CardDescription className="mt-1 max-w-2xl">
                      These files are not currently referenced by the records checked by the app. Newly uploaded files from the last 24 hours are protected.
                    </CardDescription>
                  </div>
                  <div className="rounded-xl bg-amber-50 px-4 py-2 text-amber-950">
                    <p className="text-xs">Potential space recovery</p>
                    <p className="text-xl font-bold tabular-nums">{mb(report.unusedSize)}</p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 border-t bg-amber-50/40 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">{report.unusedCount.toLocaleString()} files identified as unused. Deletion is permanent; review the list below before proceeding.</p>
                <Button type="button" variant="destructive" onClick={clean} disabled={busy} className="shrink-0">
                  {busy ? "Deleting…" : `Delete ${report.unusedCount} unused files`}
                </Button>
              </CardContent>
            </Card>
          )}

          <Card className="overflow-hidden rounded-2xl">
            <CardHeader>
              <CardTitle className="text-base">Largest uploaded files</CardTitle>
              <CardDescription>The 40 largest files currently in storage. Select a filename to open it.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-5 py-3 font-semibold">File</th>
                      <th className="px-5 py-3 font-semibold">Linked record</th>
                      <th className="px-5 py-3 text-right font-semibold">Size</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.biggest.map((f) => (
                      <tr key={f.url} className="border-t transition-colors hover:bg-muted/30">
                        <td className="max-w-sm px-5 py-3">
                          <a href={f.url} target="_blank" rel="noreferrer" className="break-all font-medium text-blue-700 underline-offset-4 hover:underline">{f.pathname}</a>
                          <p className="mt-1 text-xs text-muted-foreground">{new Date(f.uploadedAt).toLocaleDateString()}</p>
                        </td>
                        <td className="px-5 py-3">
                          {f.usedBy ? <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">{f.usedBy}</span> : <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">Not linked</span>}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold tabular-nums">{mb(f.size)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.biggest.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted-foreground">No files to display yet.</p>}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

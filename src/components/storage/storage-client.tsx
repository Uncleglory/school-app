"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteUnusedFiles, getStorageReport } from "@/server/actions/storage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

type Report = Awaited<ReturnType<typeof getStorageReport>>;

const LIMIT = 1024 ** 3; // free plan: 1 GB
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
      setError(e?.message || "Could not read the storage. If the free limit was reached, it works again once Vercel lifts the pause.");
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

  return (
    <div className="space-y-4">
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</div>}
      {note && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{note}</div>}
      {loading && <p className="text-sm text-muted-foreground">Reading your storage...</p>}

      {report && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {mb(report.total)} used in {report.count} files
              </CardTitle>
              <CardDescription>The free plan allows 1 GB in all.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="h-3 w-full rounded bg-muted">
                <div className={`h-3 rounded ${pct > 85 ? "bg-red-600" : pct > 60 ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">{pct}% of the free 1 GB</p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-1 font-medium">What it is</th>
                    <th className="pb-1 text-right font-medium">Files</th>
                    <th className="pb-1 text-right font-medium">Space</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byKind.map((k) => (
                    <tr key={k.kind} className="border-b last:border-0">
                      <td className="py-1.5">{k.kind}</td>
                      <td className="py-1.5 text-right">{k.count}</td>
                      <td className="py-1.5 text-right">{mb(k.size)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {report.unusedCount > 0 && (
            <Card className="border-amber-300">
              <CardHeader>
                <CardTitle className="text-base">
                  {report.unusedCount} unused files ({mb(report.unusedSize)})
                </CardTitle>
                <CardDescription>
                  These are files the app no longer points to, such as old photos that were replaced. Deleting them frees
                  space and cannot hurt anything that is in use: the app checks again before deleting each one.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button type="button" onClick={clean} disabled={busy}>
                  {busy ? "Deleting..." : `Delete ${report.unusedCount} unused files`}
                </Button>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">The 40 biggest files</CardTitle>
              <CardDescription>
                Large videos are the usual cause. A video can be linked from YouTube instead of uploaded.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-1 font-medium">File</th>
                    <th className="pb-1 font-medium">Used by</th>
                    <th className="pb-1 text-right font-medium">Size</th>
                  </tr>
                </thead>
                <tbody>
                  {report.biggest.map((f) => (
                    <tr key={f.url} className="border-b last:border-0">
                      <td className="max-w-xs break-all py-1.5">
                        <a href={f.url} target="_blank" rel="noreferrer" className="underline">{f.pathname}</a>
                      </td>
                      <td className="py-1.5">{f.usedBy ?? <span className="text-amber-700">Not used</span>}</td>
                      <td className="py-1.5 text-right">{mb(f.size)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

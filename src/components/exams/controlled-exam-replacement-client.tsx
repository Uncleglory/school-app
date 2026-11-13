"use client";

import { useEffect, useState, useTransition } from "react";
import {
  applyControlledExamReplacement,
  getControlledReplacementHistory,
  previewControlledExamReplacement,
  rollbackControlledExamReplacement,
} from "@/server/actions/controlled-exam-replacement";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

const EXAM_ID = "cmusf9ssn0001jr04z8kug8v4";
type Preview = {
  previewToken: string; examName: string; academicYear: string;
  papersToReplace: number; questionsToReplace: number; ss2Papers: number; ss3Papers: number;
  backupQuestions: number; protectedIrsQuestions: number; protectedIrsUnchanged: boolean;
  warnings: string[];
  papers: { className: string; subjectName: string; objectiveCount: number; theoryCount: number }[];
};
type HistoryItem = {
  id: string; status: string; totalPapers: number; totalQuestions: number;
  createdAt: string; rolledBackAt: string | null;
};

export function ControlledExamReplacementClient() {
  const [ss2Raw, setSs2Raw] = useState<unknown>(null);
  const [ss3Raw, setSs3Raw] = useState<unknown>(null);
  const [ss2Name, setSs2Name] = useState("");
  const [ss3Name, setSs3Name] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  async function refreshHistory() {
    try { setHistory(await getControlledReplacementHistory()); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not load replacement history."); }
  }
  useEffect(() => { void refreshHistory(); }, []);

  async function loadFile(file: File | undefined, target: "ss2" | "ss3") {
    setPreview(null);
    setMessage("");
    if (!file) return;
    // Clear the previous selection first so a failed replacement cannot leave stale data active.
    if (target === "ss2") { setSs2Raw(null); setSs2Name(""); }
    else { setSs3Raw(null); setSs3Name(""); }
    if (!file.name.toLowerCase().endsWith(".json") || file.size > 5 * 1024 * 1024) {
      setMessage("Choose a JSON file no larger than 5 MB.");
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { papers?: unknown }).papers)) {
        throw new Error("The JSON must contain a top-level papers array.");
      }
      if (target === "ss2") { setSs2Raw(parsed); setSs2Name(file.name); }
      else { setSs3Raw(parsed); setSs3Name(file.name); }
      setMessage(target === "ss2" ? "SS2 package loaded successfully." : "SS3 package loaded successfully.");
    } catch (error) {
      setMessage(error instanceof Error && error.message !== "Unexpected end of JSON input"
        ? `${target.toUpperCase()} file could not be read: ${error.message}`
        : `${target.toUpperCase()} file is not valid JSON.`);
    }
  }

  function runPreview() {
    if (!ss2Raw || !ss3Raw) { setMessage("Select both corrected SS2 and SS3 JSON packages first."); return; }
    setMessage("");
    startTransition(async () => {
      try {
        const result = await previewControlledExamReplacement(EXAM_ID, ss2Raw, ss3Raw);
        setPreview(result);
        setConfirmation("");
        setMessage("Validation passed. No examination records have been changed.");
      } catch (error) {
        setPreview(null);
        setMessage(error instanceof Error ? error.message : "Preview validation failed.");
      }
    });
  }

  function apply() {
    if (!preview || !ss2Raw || !ss3Raw) return;
    if (confirmation !== "REPLACE SS2 AND SS3 QUESTIONS") {
      setMessage("Enter the exact confirmation phrase shown below.");
      return;
    }
    if (!window.confirm("This will replace 1,225 published SS2/SS3 non-IRS questions. A full backup will be saved. SS1, SS3 IRS, results and student records are excluded. Continue?")) return;
    setMessage("");
    startTransition(async () => {
      try {
        const result = await applyControlledExamReplacement(EXAM_ID, ss2Raw, ss3Raw, preview.previewToken, confirmation);
        setMessage(`Replacement completed. Batch ${result.batchId}. ${result.questionsReplaced} questions replaced and backed up.`);
        setPreview(null); setConfirmation("");
        await refreshHistory();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Replacement failed. The database transaction was rolled back.");
      }
    });
  }

  function rollback(batchId: string) {
    const phrase = window.prompt('To restore the original questions, type exactly: ROLL BACK THIS REPLACEMENT');
    if (phrase !== "ROLL BACK THIS REPLACEMENT") return;
    if (!window.confirm("Rollback will remove only the questions inserted by this batch and restore its exact 1,225 backed-up questions. Continue?")) return;
    setMessage("");
    startTransition(async () => {
      try {
        const result = await rollbackControlledExamReplacement(batchId, phrase);
        setMessage(`Rollback complete. ${result.restoredQuestions} original questions restored.`);
        await refreshHistory();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Rollback was refused or failed.");
      }
    });
  }

  return <div className="space-y-5">
    <Card><CardContent className="space-y-4 pt-6">
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        <p className="font-semibold">Restricted administrator operation — published examination</p>
        <p className="mt-1">This tool is separate from the ordinary importer. It is designed to replace SS2 and SS3 non-IRS papers only, with a complete rollback ledger.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="ss2-json-package">Corrected SS2 package (.json)</Label>
          <input
            id="ss2-json-package"
            name="ss2-json-package"
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void loadFile(file, "ss2");
            }}
            aria-describedby="ss2-json-status"
            className="block min-h-12 w-full cursor-pointer rounded-md border p-3 text-base"
          />
          <p id="ss2-json-status" className="text-xs text-muted-foreground" aria-live="polite">
            {ss2Name ? `Loaded: ${ss2Name}` : "Tap Choose File and select the corrected SS2 JSON from Downloads."}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ss3-json-package">Corrected SS3 package (.json)</Label>
          <input
            id="ss3-json-package"
            name="ss3-json-package"
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void loadFile(file, "ss3");
            }}
            aria-describedby="ss3-json-status"
            className="block min-h-12 w-full cursor-pointer rounded-md border p-3 text-base"
          />
          <p id="ss3-json-status" className="text-xs text-muted-foreground" aria-live="polite">
            {ss3Name ? `Loaded: ${ss3Name}` : "Tap Choose File and select the corrected SS3 JSON from Downloads."}
          </p>
        </div>
      </div>
      <div className="rounded-md border bg-muted/30 p-3 text-sm">
        <p className="font-semibold">Fixed safeguards</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Only the published First Term 2026/2027 exam is eligible.</li>
          <li>SS2: 18 papers; SS3: 17 papers replaced.</li>
          <li>SS3 IRS: its 35 live questions are protected, excluded from the upload, and checked before and after replacement.</li>
          <li>SS1, all results, students and publication status are excluded.</li>
          <li>Upload exactly 18 SS2 papers and 17 SS3 papers. Do not upload IRS or Horticulture.</li>
          <li>Each paper must have exactly 30 objective and 5 theory questions, with answer keys and theory marking guides.</li>
          <li>Preview expires after 15 minutes and is invalidated by changed source or live data.</li>
        </ul>
      </div>
      <Button onClick={runPreview} disabled={isPending || !ss2Raw || !ss3Raw}>{isPending ? "Validating…" : "Preview both packages"}</Button>
    </CardContent></Card>

    {preview && <Card><CardContent className="space-y-4 pt-6">
      <div><h2 className="text-lg font-semibold">Validated replacement preview</h2><p className="text-sm text-muted-foreground">{preview.examName} · {preview.academicYear}</p></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Papers</p><p className="text-2xl font-semibold">{preview.papersToReplace}</p></div>
        <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Questions</p><p className="text-2xl font-semibold">{preview.questionsToReplace.toLocaleString()}</p></div>
        <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Backup rows</p><p className="text-2xl font-semibold">{preview.backupQuestions.toLocaleString()}</p></div>
        <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">IRS protected</p><p className="text-2xl font-semibold">{preview.protectedIrsQuestions}</p></div>
      </div>
      <p className="text-sm">SS2: {preview.ss2Papers} papers · SS3: {preview.ss3Papers} papers · IRS reference matches live: {preview.protectedIrsUnchanged ? "Yes" : "No"}</p>
      <div className="max-h-80 overflow-auto rounded-md border"><table className="w-full text-sm"><thead className="sticky top-0 bg-muted"><tr className="text-left"><th className="p-2">Class</th><th className="p-2">Subject</th><th className="p-2">Objectives</th><th className="p-2">Theory</th></tr></thead><tbody>{preview.papers.map((p) => <tr key={p.className + p.subjectName} className="border-t"><td className="p-2">{p.className}</td><td className="p-2">{p.subjectName}</td><td className="p-2">{p.objectiveCount}</td><td className="p-2">{p.theoryCount}</td></tr>)}</tbody></table></div>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      <div className="space-y-2 rounded-lg border border-red-300 p-3">
        <p className="font-semibold text-red-800">Final confirmation — this changes published examination questions</p>
        <Label htmlFor="replacement-confirmation">Type: REPLACE SS2 AND SS3 QUESTIONS</Label>
        <input id="replacement-confirmation" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm" />
        <Button variant="destructive" onClick={apply} disabled={isPending || confirmation !== "REPLACE SS2 AND SS3 QUESTIONS"}>{isPending ? "Applying…" : "Apply controlled replacement"}</Button>
      </div>
    </CardContent></Card>}

    <Card><CardContent className="space-y-3 pt-6">
      <div><h2 className="text-lg font-semibold">Replacement and rollback history</h2><p className="text-xs text-muted-foreground">Only administrator-visible batches are listed. A batch can be rolled back once, subject to integrity checks.</p></div>
      {history.length === 0 ? <p className="text-sm text-muted-foreground">No controlled replacement batches recorded.</p> : history.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
        <div className="min-w-0"><p className="break-all text-sm font-medium">{item.id}</p><p className="text-xs text-muted-foreground">{item.totalPapers} papers · {item.totalQuestions} questions · {item.status} · {new Date(item.createdAt).toLocaleString()}</p></div>
        {item.status === "APPLIED" && <Button size="sm" variant="destructive" disabled={isPending} onClick={() => rollback(item.id)}>Rollback batch</Button>}
      </div>)}
    </CardContent></Card>
    {message && <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm whitespace-pre-wrap">{message}</p>}
  </div>;
}

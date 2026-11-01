"use client";

import { useEffect, useState, useTransition } from "react";
import { getBulkExamImportHistory, previewBulkExamImport, replaceBulkExamImport, saveBulkExamImport } from "@/server/actions/exam-bulk-import";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

type Preview = {
  examName: string; mode?: "append" | "replace"; paperCount: number; questionCount: number; importablePapers: number; skippedPapers: number;
  errors: string[]; warnings: string[];
  papers: { className: string; subjectName: string; objectiveCount: number; theoryCount: number; existingCount: number }[];
};
type HistoryItem = { id: string; fileName: string; totalPapers: number; totalQuestions: number; createdAt: string; createdBy: string };

export function BulkExamImportClient({ exams }: { exams: { id: string; name: string; term: string | null; year: string | null; isPublished: boolean }[] }) {
  const [examId, setExamId] = useState("");
  const [fileName, setFileName] = useState("");
  const [importMode, setImportMode] = useState<"append" | "replace">("append");
  const [payload, setPayload] = useState<unknown>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!examId) { setHistory([]); return; }
    getBulkExamImportHistory(examId).then(setHistory).catch(() => setHistory([]));
  }, [examId]);

  async function chooseFile(file?: File) {
    setPreview(null); setPayload(null); setMessage("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) { setMessage("Please choose a .json examination package."); return; }
    if (file.size > 5 * 1024 * 1024) { setMessage("The file is larger than 5 MB. Split it into smaller packages."); return; }
    try {
      const parsed = JSON.parse(await file.text());
      setPayload(parsed); setFileName(file.name); setMessage("Package loaded. Select Preview and validate before saving.");
    } catch { setMessage("The selected file is not valid JSON. Download the template and follow its structure."); }
  }

  function runPreview() {
    if (!examId || !payload) { setMessage("Choose an unpublished examination and upload a JSON package first."); return; }
    setMessage("");
    startTransition(async () => {
      try { setPreview(await previewBulkExamImport(examId, fileName, payload, importMode)); }
      catch (error) { setMessage(error instanceof Error ? error.message : "Could not validate this package."); }
    });
  }

  function save() {
    if (!examId || !payload || !preview || preview.errors.length) return;
    const existingPapers = preview.papers.filter((paper) => paper.existingCount > 0).length;
    const confirmation = importMode === "replace"
      ? `REPLACE MODE: This will replace the question rows for ${existingPapers} existing class/subject papers in this package and create any listed papers that do not yet exist. Only this unpublished examination and the listed class/subject pairs are affected. Results, students, fees and all other records remain untouched. Continue?`
      : `Import ${preview.importablePapers} new papers (${preview.questionCount} questions total)? Existing papers will be skipped and never replaced.`;
    if (!window.confirm(confirmation)) return;
    setMessage("");
    startTransition(async () => {
      try {
        if (importMode === "replace") {
          const result = await replaceBulkExamImport(examId, fileName, payload);
          setMessage(`Replacement batch complete: ${result.papersReplaced} papers processed and ${result.questionsImported} questions saved.`);
        } else {
          const result = await saveBulkExamImport(examId, fileName, payload);
          setMessage(`Import complete: ${result.papersImported} papers and ${result.questionsImported} questions saved. ${result.papersSkipped} existing papers skipped.`);
        }
        setPreview(null); setPayload(null); setFileName("");
        setHistory(await getBulkExamImportHistory(examId));
      } catch (error) { setMessage(error instanceof Error ? error.message : "Import failed. No changes were saved."); }
    });
  }

  return <div className="space-y-4">
    <Card><CardContent className="space-y-4 pt-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5"><Label>Examination</Label>
          <select value={examId} onChange={(e) => { setExamId(e.target.value); setPreview(null); setMessage(""); }} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
            <option value="">Choose an examination</option>
            {exams.map((exam) => <option key={exam.id} value={exam.id} disabled={exam.isPublished}>{exam.name}{exam.term ? ` · ${exam.term}` : ""}{exam.year ? ` · ${exam.year}` : ""}{exam.isPublished ? " · Published" : ""}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label>Import mode</Label>
          <select value={importMode} onChange={(e) => { setImportMode(e.target.value as "append" | "replace"); setPreview(null); setMessage(""); }} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
            <option value="append">Append only — keep existing papers</option>
            <option value="replace">Replace listed papers — admin action</option>
          </select>
          <p className="text-xs text-muted-foreground">Replacement affects only the selected exam and class/subject papers in this package.</p>
        </div>
        <div className="space-y-1.5"><Label>Examination package (.json)</Label>
          <input type="file" accept=".json,application/json" onChange={(e) => chooseFile(e.target.files?.[0])} className="block h-10 w-full rounded-md border px-2 py-1.5 text-sm" />
          {fileName && <p className="text-xs text-muted-foreground">Selected: {fileName}</p>}
        </div>
      </div>
      <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
        <p className="font-medium">How the importer protects your records</p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>It imports multiple classes and subjects from one package.</li>
          <li>It validates class names, subject names, A–D options and objective answers.</li>
          <li>Append mode skips existing papers. Replacement mode is a separate admin-only action that targets only the listed exam/class/subject papers.</li>
          <li>It keeps theory marking guides separate from student-facing question text.</li>
          <li>It saves all new papers in one database transaction and records an import history.</li>
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={runPreview} disabled={isPending || !examId || !payload}>{isPending ? "Checking…" : "Preview and validate"}</Button>
        <a className="text-sm underline" href="/templates/bulk-exam-import-template.json" download>Download JSON template</a>
      </div>
      {message && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm" role="status">{message}</p>}
    </CardContent></Card>

    {preview && <Card><CardContent className="space-y-4 pt-6">
      <div><h2 className="text-lg font-semibold">Import preview: {preview.examName}</h2><p className="text-sm text-muted-foreground">{preview.paperCount} papers · {preview.questionCount} questions · {importMode === "replace" ? `${preview.papers.filter((p) => p.existingCount > 0).length} existing papers targeted for replacement` : `${preview.importablePapers} new papers · ${preview.skippedPapers} existing papers to skip`}</p>{importMode === "replace" && <p className="mt-1 text-sm font-medium text-amber-800">Replacement mode: only question rows for the listed class/subject pairs will be replaced in one transaction.</p>}</div>
      {preview.errors.length > 0 && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900"><p className="font-semibold">Fix these errors before saving</p><ul className="list-disc pl-5">{preview.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
      {(importMode === "replace" ? preview.warnings.filter((w) => !w.includes("left untouched") && !w.includes("will be skipped")) : preview.warnings).length > 0 && <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">Warnings</p><ul className="list-disc pl-5">{(importMode === "replace" ? preview.warnings.filter((w) => !w.includes("left untouched") && !w.includes("will be skipped")) : preview.warnings).map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="py-2 pr-3">Class</th><th className="py-2 pr-3">Subject</th><th className="py-2 pr-3">Objective</th><th className="py-2 pr-3">Theory</th><th className="py-2">Action</th></tr></thead><tbody>{preview.papers.map((p, i) => <tr key={`${p.className}-${p.subjectName}-${i}`} className="border-b"><td className="py-2 pr-3">{p.className}</td><td className="py-2 pr-3">{p.subjectName}</td><td className="py-2 pr-3">{p.objectiveCount}</td><td className="py-2 pr-3">{p.theoryCount}</td><td className="py-2">{p.existingCount ? (importMode === "replace" ? `Replace ${p.existingCount} existing` : "Skip — already exists") : (importMode === "replace" ? "Create new paper" : "Ready")}</td></tr>)}</tbody></table></div>
      <Button onClick={save} disabled={isPending || preview.errors.length > 0 || (importMode === "append" ? preview.importablePapers === 0 : preview.paperCount === 0)}>{isPending ? "Saving…" : importMode === "replace" ? "Confirm and replace listed papers" : "Confirm and import new papers"}</Button>
    </CardContent></Card>}

    <Card><CardContent className="space-y-3 pt-6"><div><h2 className="text-lg font-semibold">Import history</h2><p className="text-xs text-muted-foreground">The latest 20 successful bulk imports for the selected examination.</p></div>
      {!examId ? <p className="text-sm text-muted-foreground">Choose an examination to view its import history.</p> : history.length === 0 ? <p className="text-sm text-muted-foreground">No bulk imports recorded for this examination yet.</p> : <div className="space-y-2">{history.map((h) => <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"><div><p className="font-medium">{h.fileName}</p><p className="text-xs text-muted-foreground">{h.totalPapers} papers · {h.totalQuestions} questions · {h.createdBy}</p></div><time className="text-xs text-muted-foreground">{new Date(h.createdAt).toLocaleString()}</time></div>)}</div>}
    </CardContent></Card>
  </div>;
}

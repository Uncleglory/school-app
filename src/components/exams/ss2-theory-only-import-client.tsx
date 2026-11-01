"use client";

import { useState, useTransition } from "react";
import { importSS2TheoryOnly } from "@/server/actions/exam-theory-import";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

type ExamOption = { id: string; name: string; term: string | null; year: string | null; isPublished: boolean };

export function SS2TheoryOnlyImportClient({ exams }: { exams: ExamOption[] }) {
  const [examId, setExamId] = useState("");
  const [fileName, setFileName] = useState("");
  const [payload, setPayload] = useState<unknown>(null);
  const [summary, setSummary] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  async function chooseFile(file?: File) {
    setPayload(null); setFileName(""); setSummary(""); setMessage("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json") || file.size > 5 * 1024 * 1024) {
      setMessage("Choose a JSON file no larger than 5 MB."); return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const data = parsed as { version?: number; papers?: { class?: string; subject?: string; objective?: unknown[]; theory?: unknown[] }[] };
      const papers = data.papers ?? [];
      const totalTheory = papers.reduce((sum, paper) => sum + (paper.theory?.length ?? 0), 0);
      const hasObjectives = papers.some((paper) => (paper.objective?.length ?? 0) > 0);
      if (data.version !== 1 || papers.length !== 18 || totalTheory !== 90 || hasObjectives ||
          papers.some((paper) => paper.class?.replace(/[^a-z0-9]/gi, "").toLowerCase() !== "sss2" || paper.theory?.length !== 5)) {
        setMessage("Package check failed. Expected 18 SSS 2 papers, 90 theory questions, five per subject, and zero objective questions."); return;
      }
      setPayload(parsed); setFileName(file.name);
      setSummary("Validated locally: 18 subjects · 90 theory questions · 0 objective questions.");
    } catch {
      setMessage("The selected file is not valid JSON.");
    }
  }

  function save() {
    if (!examId || !payload) return;
    const confirmation = "Import 90 THEORY questions for SSS 2 only? The importer will add theory rows only. It will not update or delete any existing objective questions. It will stop if any selected subject does not have exactly 30 objective questions or already has theory questions. Continue?";
    if (!window.confirm(confirmation)) return;
    setMessage("");
    startTransition(async () => {
      try {
        const result = await importSS2TheoryOnly(examId, fileName, payload);
        setMessage(`Success: ${result.questionsImported} theory questions added across ${result.papersImported} subjects. Existing objective questions were not modified.`);
        setPayload(null); setFileName(""); setSummary("");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Import failed. No changes were saved.");
      }
    });
  }

  return <div className="space-y-4">
    <Card><CardContent className="space-y-4 pt-6">
      <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        <p className="font-semibold">Theory-only safety mode</p>
        <p>This page adds THEORY rows only. It never deletes or replaces existing objective questions. Every selected SSS 2 subject must already have exactly 30 objective questions and zero theory questions.</p>
      </div>
      <div className="space-y-1.5">
        <Label>Unpublished examination</Label>
        <select value={examId} onChange={(event) => setExamId(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
          <option value="">Choose an examination</option>
          {exams.map((exam) => <option key={exam.id} value={exam.id} disabled={exam.isPublished}>{exam.name}{exam.term ? ` · ${exam.term}` : ""}{exam.year ? ` · ${exam.year}` : ""}{exam.isPublished ? " · Published" : ""}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label>SSS 2 theory-only JSON package</Label>
        <input type="file" accept=".json,application/json" onChange={(event) => chooseFile(event.target.files?.[0])} className="block h-10 w-full rounded-md border px-2 py-1.5 text-sm" />
        {fileName && <p className="text-xs text-muted-foreground">Selected: {fileName}</p>}
      </div>
      {summary && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{summary}</p>}
      {message && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm" role="status">{message}</p>}
      <Button onClick={save} disabled={isPending || !examId || !payload}>{isPending ? "Importing…" : "Import 90 theory questions"}</Button>
    </CardContent></Card>
  </div>;
}

export interface ParsedQuestion {
  section: "OBJECTIVE" | "THEORY";
  questionText: string;
  optionA?: string;
  optionB?: string;
  optionC?: string;
  optionD?: string;
  correctAnswer?: string;
  markingGuide?: string;
}

// Supports blank-line separated questions and numbered questions pasted continuously.
// Objective answers use "Answer: B"; theory guides use "Marking guide: ...".
export function parseQuestions(raw: string): ParsedQuestion[] {
  const lines = raw.replace(/\r/g, "").split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    const startsQuestion = /^\s*(?:Q\s*)?\d+\s*[.):\-]\s+/.test(line);
    if (startsQuestion && current.some((item) => item.trim())) {
      blocks.push(current.join("\n").trim());
      current = [];
    } else if (!line.trim() && current.some((item) => item.trim())) {
      blocks.push(current.join("\n").trim());
      current = [];
      continue;
    }
    if (line.trim()) current.push(line.trim());
  }
  if (current.some((item) => item.trim())) blocks.push(current.join("\n").trim());

  const out: ParsedQuestion[] = [];
  for (const block of blocks) {
    const blockLines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const opts: Record<string, string> = {};
    const stem: string[] = [];
    const guide: string[] = [];
    let answer: string | undefined;
    let lastOpt: string | null = null;
    let inGuide = false;

    for (const line of blockLines) {
      const answerMatch = line.match(/^(?:correct answer|answer|ans)\s*[:\-]\s*\(?([A-Da-d])\)?\s*$/i);
      if (answerMatch) { answer = answerMatch[1].toUpperCase(); lastOpt = null; inGuide = false; continue; }
      const guideMatch = line.match(/^(?:marking guide|suggested answer|expected answer)\s*[:\-]?\s*(.*)$/i);
      if (guideMatch) { inGuide = true; lastOpt = null; if (guideMatch[1]) guide.push(guideMatch[1]); continue; }
      if (inGuide) { guide.push(line); continue; }
      const optionMatch = line.match(/^\(?([A-Da-d])[.)]\s+(.*)$/);
      if (optionMatch) { lastOpt = optionMatch[1].toUpperCase(); opts[lastOpt] = optionMatch[2].trim(); continue; }
      if (lastOpt) { opts[lastOpt] += " " + line; continue; }
      stem.push(line);
    }

    const stripNumber = (text: string) => text.replace(/^\s*(?:Q\s*)?\d+\s*[.):\-]\s*/i, "").trim();
    if (opts.A && opts.B && opts.C && opts.D) {
      const questionText = stripNumber(stem.join(" "));
      if (questionText) out.push({ section: "OBJECTIVE", questionText, optionA: opts.A, optionB: opts.B, optionC: opts.C, optionD: opts.D, correctAnswer: answer });
    } else {
      const questionText = stripNumber(stem.join("\n"));
      if (questionText) out.push({ section: "THEORY", questionText, markingGuide: guide.join("\n").trim() || undefined });
    }
  }
  return out;
}

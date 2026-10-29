export interface ParsedQuestion {
  section: "OBJECTIVE" | "THEORY";
  questionText: string;
  optionA?: string;
  optionB?: string;
  optionC?: string;
  optionD?: string;
  correctAnswer?: string;
}

// Turns pasted text into questions. Questions are separated by a blank line.
// A question with options A, B, C and D is objective; anything else is theory.
//
//   1. What is 2 + 2?
//   A. 3
//   B. 4
//   C. 5
//   D. 6
//   Answer: B
export function parseQuestions(raw: string): ParsedQuestion[] {
  const blocks = raw
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const out: ParsedQuestion[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const opts: Record<string, string> = {};
    const stem: string[] = [];
    let answer: string | undefined;
    let lastOpt: string | null = null;

    for (const line of lines) {
      const a = line.match(/^(?:correct answer|answer|ans)\s*[:\-]\s*\(?([A-Da-d])\)?\s*$/i);
      if (a) {
        answer = a[1].toUpperCase();
        lastOpt = null;
        continue;
      }
      const o = line.match(/^\(?([A-Da-d])[.)]\s+(.*)$/);
      if (o) {
        lastOpt = o[1].toUpperCase();
        opts[lastOpt] = o[2].trim();
        continue;
      }
      if (lastOpt) {
        opts[lastOpt] += " " + line;
        continue;
      }
      stem.push(line);
    }

    const stripNumber = (t: string) => t.replace(/^\s*(?:Q\s*)?\d+\s*[.):\-]\s*/i, "").trim();

    if (opts.A && opts.B && opts.C && opts.D) {
      const text = stripNumber(stem.join(" "));
      if (!text) continue;
      out.push({
        section: "OBJECTIVE",
        questionText: text,
        optionA: opts.A,
        optionB: opts.B,
        optionC: opts.C,
        optionD: opts.D,
        correctAnswer: answer,
      });
    } else {
      const text = stripNumber(lines.filter((l) => !/^(?:correct answer|answer|ans)\s*[:\-]/i.test(l)).join("\n"));
      if (!text) continue;
      out.push({ section: "THEORY", questionText: text });
    }
  }
  return out;
}

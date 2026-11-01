// Quick Mark: pure scoring helpers (no database, no browser), so they can be tested.
//
// A teacher types the letters a pupil wrote on the answer sheet, for example "ABCDDBAC".
// Anything that is not A, B, C or D (a dash, a dot, a question mark, "X") counts as "not answered".
// Spaces, commas and new lines are ignored.

export type ParsedAnswers = {
  letters: string[]; // one entry per question: "A".."D" or "" when not answered
  tooMany: boolean; // more letters were typed than there are questions
  typed: number; // how many answer characters were typed
};

export function parseAnswers(raw: string, questionCount: number): ParsedAnswers {
  const chars = Array.from(raw.toUpperCase().replace(/[\s,;]+/g, ""));
  const letters: string[] = [];
  for (let i = 0; i < questionCount; i++) {
    const c = chars[i];
    letters.push(c && "ABCD".includes(c) ? c : "");
  }
  return { letters, tooMany: chars.length > questionCount, typed: chars.length };
}

export type KeyItem = { answer: string; marks: number };

export type ObjectiveResult = {
  score: number; // marks earned on the objective section
  correct: number;
  wrong: number;
  blank: number;
};

export function scoreObjective(letters: string[], key: KeyItem[]): ObjectiveResult {
  let score = 0;
  let correct = 0;
  let wrong = 0;
  let blank = 0;
  key.forEach((k, i) => {
    const given = letters[i] ?? "";
    if (!given) blank += 1;
    else if (given === k.answer.toUpperCase()) {
      correct += 1;
      score += k.marks;
    } else wrong += 1;
  });
  return { score, correct, wrong, blank };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// The result is saved out of 100, like every other score in the Results grid and report cards.
export function toOutOf100(earned: number, possible: number): number {
  if (!(possible > 0)) throw new Error("The paper total must be more than zero.");
  const pct = (earned / possible) * 100;
  return round2(Math.min(100, Math.max(0, pct)));
}

// Same grade bands as the Results grid (exams.ts), so both pages agree.
export function gradeFor(scoreOutOf100: number): string {
  if (scoreOutOf100 >= 70) return "A";
  if (scoreOutOf100 >= 60) return "B";
  if (scoreOutOf100 >= 50) return "C";
  if (scoreOutOf100 >= 45) return "D";
  if (scoreOutOf100 >= 40) return "E";
  return "F";
}

export type RowCheck =
  | { ok: true; objective: ObjectiveResult; theory: number; earned: number; outOf100: number }
  | { ok: false; reason: string };

export function checkRow(args: {
  answers: string;
  theory: number | null; // null = nothing typed
  key: KeyItem[];
  theoryMax: number;
  possible: number;
}): RowCheck {
  const { answers, theory, key, theoryMax, possible } = args;
  const parsed = parseAnswers(answers, key.length);
  if (parsed.tooMany) {
    return { ok: false, reason: `${parsed.typed} letters typed but the paper has ${key.length} questions.` };
  }
  if (theory !== null) {
    if (!Number.isFinite(theory) || theory < 0) return { ok: false, reason: "Theory score must be zero or more." };
    if (theory > theoryMax) return { ok: false, reason: `Theory score is more than ${theoryMax}.` };
  }
  const objective = scoreObjective(parsed.letters, key);
  const t = theory ?? 0;
  const earned = objective.score + t;
  return { ok: true, objective, theory: t, earned, outOf100: toOutOf100(earned, possible) };
}

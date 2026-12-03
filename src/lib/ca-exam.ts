// CA + Exam scoring: continuous assessment is 30 marks, the exam is 70 marks,
// and the exam is split into an objective part and a theory part that the class teacher sets.
// The total out of 100 is always worked out here, never typed in.

export const CA_MAX = 30;
export const EXAM_MAX = 70;

export type Parts = {
  ca: number | null;
  objective: number | null;
  theory: number | null;
};

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// The objective and theory maximums must add up to the 70 exam marks.
export function checkExamSplit(objectiveMax: number, theoryMax: number): string | null {
  if (!Number.isFinite(objectiveMax) || !Number.isFinite(theoryMax) || objectiveMax < 0 || theoryMax < 0) {
    return "Objective and theory marks must be numbers of 0 or more.";
  }
  if (Math.abs(objectiveMax + theoryMax - EXAM_MAX) > 0.005) {
    return `Objective and theory marks must add up to ${EXAM_MAX}. They now add up to ${round2(objectiveMax + theoryMax)}.`;
  }
  return null;
}

// Checks each typed part against its maximum. Returns a message, or null when everything is fine.
export function checkParts(parts: Parts, objectiveMax: number, theoryMax: number): string | null {
  if (parts.ca !== null && !(Number.isFinite(parts.ca) && parts.ca >= 0 && parts.ca <= CA_MAX)) {
    return `CA must be from 0 to ${CA_MAX}.`;
  }
  if (parts.objective !== null && !(Number.isFinite(parts.objective) && parts.objective >= 0 && parts.objective <= objectiveMax)) {
    return `Objective must be from 0 to ${round2(objectiveMax)}.`;
  }
  if (parts.theory !== null && !(Number.isFinite(parts.theory) && parts.theory >= 0 && parts.theory <= theoryMax)) {
    return `Theory must be from 0 to ${round2(theoryMax)}.`;
  }
  return null;
}

// Total out of 100. A part that is not entered yet counts as 0, so a teacher can enter CA first and the exam later.
export function totalOf(parts: Parts): number {
  return round2((parts.ca ?? 0) + (parts.objective ?? 0) + (parts.theory ?? 0));
}

// Typing one of the two exam maximums fills in the other so they always add up to 70.
export function otherMax(typed: number): number {
  if (!Number.isFinite(typed) || typed < 0) return EXAM_MAX;
  return round2(Math.max(0, EXAM_MAX - typed));
}

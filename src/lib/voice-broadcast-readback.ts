export type BroadcastReadback = {
  category: "ANNOUNCEMENTS" | "EMERGENCY";
  title: string;
  message: string;
  recipientRoles: string[];
  recipientCount: number;
};

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "administrators",
  TEACHER: "teachers",
  STAFF: "staff",
  STUDENT: "students",
  PARENT: "parents",
  LIBRARIAN: "librarians",
  ACCOUNTANT: "accountants",
  MANAGER: "managers",
  REGISTRAR: "registrars",
};

export function normalizeVoiceReadback(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function buildBroadcastReadbackTerms(readback: BroadcastReadback): string[] {
  return [
    readback.category === "EMERGENCY" ? "emergency alert" : "announcement",
    readback.title,
    readback.message,
    ...readback.recipientRoles.map((role) => ROLE_LABELS[role] || role),
    String(readback.recipientCount),
  ].map(normalizeVoiceReadback).filter(Boolean);
}

export function hasCompleteBroadcastReadback(terms: string[], assistantTranscript: string) {
  const normalized = normalizeVoiceReadback(assistantTranscript);
  return terms.length > 0 && terms.every((term) => normalized.includes(term));
}

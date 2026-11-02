// One rule for who may change, import, print or download exam questions.
// Only the administrator (proprietor) may. Teachers and the manager can read the questions of their own papers,
// but cannot add, edit, delete, import, print or download them. Use this everywhere so the rule cannot drift.
export function canManageExamQuestions(role: string | null | undefined): boolean {
  return role === "ADMIN";
}

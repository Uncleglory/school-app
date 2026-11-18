// One rule for who may change, import, print or download exam questions.
// Only the administrator and the school manager may. Teachers can read the questions
// of their own assigned papers (so they can mark), but cannot add, edit, delete,
// import, print or download them. Use this everywhere so the rule cannot drift.
export function canManageExamQuestions(role: string | null | undefined): boolean {
  return role === "ADMIN" || role === "MANAGER";
}

// Bulk import is deliberately narrower than ordinary question management.
export function canBulkImportExamPapers(role: string | null | undefined): boolean {
  return role === "ADMIN";
}

// A teacher may see question counts only for a class assigned to them.
// Admins and managers retain the existing school-wide access.
export function canViewExamQuestionCounts(
  role: string | null | undefined,
  isAssignedClass = false
): boolean {
  if (role === "ADMIN" || role === "MANAGER") return true;
  return role === "TEACHER" && isAssignedClass;
}

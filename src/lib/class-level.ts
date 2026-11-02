// Lower school = Creche, KG, Nursery and Primary. In these classes one class teacher teaches every subject,
// so the class teacher is treated as the subject teacher for all subjects of that class.
// JSS and SSS work differently: each subject has its own teacher.
export function isLowerSchoolClassName(name: string): boolean {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (n.startsWith("jss") || n.startsWith("sss") || n.startsWith("ss") || n.includes("secondary")) return false;
  return (
    n.startsWith("creche") ||
    n.startsWith("kg") ||
    n.startsWith("kindergarten") ||
    n.startsWith("nursery") ||
    n.startsWith("nosh") ||
    n.startsWith("primary") ||
    n.startsWith("pry") ||
    n.startsWith("basic")
  );
}

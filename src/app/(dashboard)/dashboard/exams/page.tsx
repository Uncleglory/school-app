import { redirect } from "next/navigation";

// Keep the old Exams URL working, but send everyone straight to the
// single examination workspace instead of showing the duplicate landing page.
export default function ExamsPage() {
  redirect("/dashboard/exams/questions");
}

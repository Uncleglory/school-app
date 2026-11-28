import { redirect } from "next/navigation";

export default function StudentIdCardsPage() {
  redirect("/dashboard/student-logins?tab=id-cards");
}

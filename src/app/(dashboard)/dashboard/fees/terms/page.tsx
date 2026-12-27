import { redirect } from "next/navigation";

export default function TermFeesRedirect() {
  redirect("/dashboard/fees");
}

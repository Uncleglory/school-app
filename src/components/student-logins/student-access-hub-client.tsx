"use client";

import { useState } from "react";
import { KeyRound, IdCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StudentLoginsClient } from "@/components/student-logins/student-logins-client";
import { StudentIdCardsClient } from "@/components/student-id-cards/student-id-cards-client";

type ClassRow = { id: string; name: string; total: number; withLogin: number };
type Student = {
  id: string; admissionNo: string; firstName: string; lastName: string; otherName: string | null;
  photoUrl: string | null; className: string; hasLogin: boolean;
};
type School = { name: string; motto: string; address: string; logoUrl: string; phone?: string; email?: string };

export function StudentAccessHubClient({
  classes, students, school, canManageLogins, initialTab,
}: {
  classes: ClassRow[]; students: Student[]; school: School;
  canManageLogins: boolean; initialTab: "logins" | "id-cards";
}) {
  const [tab, setTab] = useState<"logins" | "id-cards">(initialTab);
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border bg-card p-2 shadow-sm print:hidden">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {canManageLogins && (
            <Button type="button" variant={tab === "logins" ? "default" : "outline"}
              className="h-11 rounded-xl" onClick={() => setTab("logins")}>
              <KeyRound className="mr-2 h-4 w-4" /> Student Login
            </Button>
          )}
          <Button type="button" variant={tab === "id-cards" ? "default" : "outline"}
            className="h-11 rounded-xl" onClick={() => setTab("id-cards")}>
            <IdCard className="mr-2 h-4 w-4" /> Student ID Cards
          </Button>
        </div>
      </div>
      {tab === "logins" && canManageLogins
        ? <StudentLoginsClient classes={classes} />
        : <StudentIdCardsClient students={students} school={school} />}
    </div>
  );
}

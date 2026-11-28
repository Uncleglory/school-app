"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, CheckSquare, Loader2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getStudentsForClassTransfer, moveStudentsToClass } from "@/server/actions/students";

type TransferStudent = {
  id: string;
  firstName: string;
  lastName: string;
  admissionNo: string;
  gender: "MALE" | "FEMALE" | "OTHER";
};

type DestinationClass = { id: string; name: string; capacity: number };

export function ClassTransferPanel({
  sourceClassId,
  sourceClassName,
  sourceCount,
  classes,
}: {
  sourceClassId: string;
  sourceClassName: string;
  sourceCount: number;
  classes: DestinationClass[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [students, setStudents] = useState<TransferStudent[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [destinationClassId, setDestinationClassId] = useState("");
  const [notice, setNotice] = useState("");
  const [isPending, startTransition] = useTransition();

  async function openPanel() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setNotice("");
    setLoadingRoster(true);
    try {
      const roster = await getStudentsForClassTransfer(sourceClassId);
      setStudents(roster);
      setSelectedIds([]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to load this class register.");
    } finally {
      setLoadingRoster(false);
    }
  }

  function toggleStudent(id: string) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  function submitTransfer() {
    if (!destinationClassId || selectedIds.length === 0) {
      setNotice("Select students and a destination class first.");
      return;
    }
    const destination = classes.find((item) => item.id === destinationClassId);
    if (!destination) {
      setNotice("Choose a valid destination class.");
      return;
    }
    if (!window.confirm(
      `Move ${selectedIds.length} active student(s) from ${sourceClassName} to ${destination.name}? Student records and attendance history will remain intact. Existing invoices are not deleted; destination-class automatic fee rules may apply.`
    )) return;

    startTransition(async () => {
      try {
        const result = await moveStudentsToClass(selectedIds, sourceClassId, destinationClassId);
        setNotice(`${result.moved} student(s) moved to ${result.to} successfully.`);
        setStudents((current) => current.filter((student) => !selectedIds.includes(student.id)));
        setSelectedIds([]);
        setDestinationClassId("");
        router.refresh();
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "The transfer could not be completed.");
      }
    });
  }

  return (
    <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
      <Button type="button" size="sm" variant="outline" className="w-full justify-center border-indigo-200 text-indigo-700 hover:bg-indigo-50" onClick={openPanel} disabled={loadingRoster || classes.length === 0}>
        <ArrowRightLeft className="mr-2 h-4 w-4" />
        {open ? "Close student transfer" : "Move students to another class"}
      </Button>

      {open && (
        <div className="mt-3 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">Transfer from {sourceClassName}</p>
              <p className="text-xs text-slate-600">Choose active students, then select their new class. Maximum 100 per transfer.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close transfer panel" className="rounded-md p-1 text-slate-500 hover:bg-white"><X className="h-4 w-4" /></button>
          </div>

          {loadingRoster ? (
            <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" /> Loading active students…</p>
          ) : students.length === 0 ? (
            <p className="rounded-lg bg-white p-3 text-sm text-slate-600">No active students are available to transfer from this class.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">{selectedIds.length} of {students.length} selected</span>
                <button type="button" className="text-xs font-semibold text-indigo-700 hover:underline" onClick={() => setSelectedIds(selectedIds.length === students.length ? [] : students.map((student) => student.id))}>
                  {selectedIds.length === students.length ? "Clear selection" : "Select all active"}
                </button>
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                {students.map((student) => (
                  <label key={student.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-slate-50">
                    <input type="checkbox" checked={selectedIds.includes(student.id)} onChange={() => toggleStudent(student.id)} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{student.lastName} {student.firstName}</span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">{student.admissionNo}</span>
                  </label>
                ))}
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Move selected students to</span>
                <select value={destinationClassId} onChange={(event) => setDestinationClassId(event.target.value)} className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm">
                  <option value="">Choose destination class</option>
                  {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <Button type="button" onClick={submitTransfer} disabled={isPending || loadingRoster || selectedIds.length === 0 || !destinationClassId} className="w-full bg-indigo-600 hover:bg-indigo-700">
                {isPending ? "Moving students…" : <><CheckSquare className="mr-2 h-4 w-4" /> Move {selectedIds.length || ""} selected student(s)</>}
              </Button>
            </>
          )}
          {notice && <p role="status" className="rounded-lg bg-white px-3 py-2 text-xs text-slate-700">{notice}</p>}
          <p className="text-[11px] text-slate-500"><Users className="mr-1 inline h-3 w-3" /> {sourceCount} students currently appear in this class. Transfers are limited to active students.</p>
        </div>
      )}
    </div>
  );
}

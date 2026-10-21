"use client";

import { useMemo, useState } from "react";
import { requireStudentPasswordChanges } from "@/server/actions/student-logins";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Student = {
  id: string; admissionNo: string; firstName: string; lastName: string; otherName: string | null;
  photoUrl: string | null; className: string; hasLogin: boolean;
};
type Credential = { className: string; name: string; admissionNo: string; password: string };
type School = { name: string; motto: string; address: string; logoUrl: string };

function parseCsv(text: string): Credential[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); if (row.some((v) => v.trim())) rows.push(row);
      row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  if (!rows.length) return [];
  const headers = rows.shift()!.map((v) => v.trim().toLowerCase());
  const idx = (terms: string[]) => headers.findIndex((h) => terms.some((t) => h.includes(t)));
  const classI = idx(["class"]), nameI = idx(["name"]), idI = idx(["admission no", "login id", "admission number"]), passI = idx(["password"]);
  if (idI < 0 || passI < 0) throw new Error("The CSV must contain Admission No (login ID) and Password columns.");
  return rows.map((r) => ({
    className: r[classI] || "", name: r[nameI] || "", admissionNo: (r[idI] || "").trim(),
    password: (r[passI] || "").trim(),
  })).filter((r) => r.admissionNo && r.password);
}

export function StudentIdCardsClient({ students, school }: { students: Student[]; school: School }) {
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [onlyWithPasswords, setOnlyWithPasswords] = useState(false);
  const [busy, setBusy] = useState(false);
  const [requireCount, setRequireCount] = useState<number | null>(null);
  const matched = useMemo(() => students.map((s) => ({ ...s, temporaryPassword: credentials[s.admissionNo] || "" })), [students, credentials]);
  const visible = matched.filter((s) => !onlyWithPasswords || Boolean(s.temporaryPassword));
  async function loadFile(file?: File) {
    if (!file) return;
    try {
      const parsed = parseCsv(await file.text());
      const map: Record<string, string> = {};
      parsed.forEach((c) => { map[c.admissionNo] = c.password; });
      const count = students.filter((s) => map[s.admissionNo]).length;
      setCredentials(map);
      setMessage(`Loaded ${parsed.length} credential rows; matched ${count} of ${students.length} current students by admission number.`);
    } catch (e) {
      setCredentials({});
      setMessage(e instanceof Error ? e.message : "Could not read this CSV.");
    }
  }
  async function markForChange() {
    if (!window.confirm("This will require every active student account to change their current password at the next sign-in. Continue only after the ID cards/temporary credentials are ready to distribute.")) return;
    setBusy(true);
    try {
      const result = await requireStudentPasswordChanges();
      setRequireCount(result.count);
      setMessage(`${result.count} active student accounts will be required to change their password at next sign-in.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not update student accounts.");
    } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border p-4 print:hidden">
        <div className="min-w-60 flex-1 space-y-1">
          <label htmlFor="credentialCsv" className="text-sm font-medium">Student logins CSV</label>
          <Input id="credentialCsv" type="file" accept=".csv,text/csv" onChange={(e) => void loadFile(e.target.files?.[0])} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyWithPasswords} onChange={(e) => setOnlyWithPasswords(e.target.checked)} /> Only cards with matched passwords</label>
        <Button onClick={() => window.print()}>Print ID cards</Button>
      </div>
      {message && <p role="status" className="rounded-md border p-3 text-sm print:hidden">{message}</p>}
      <div className="rounded-xl border p-4 print:hidden">
        <h2 className="font-semibold">First-login password change</h2>
        <p className="my-2 text-sm text-muted-foreground">Newly created student logins will require a password change automatically. Use this one-time control for existing student accounts after preparing the temporary credentials for distribution.</p>
        <Button variant="outline" disabled={busy} onClick={markForChange}>{busy ? "Updating…" : "Require all current student accounts to change password"}</Button>
        {requireCount !== null && <p className="mt-2 text-sm">{requireCount} student accounts updated.</p>}
      </div>
      <div className="id-card-grid">
        {visible.map((s) => (
          <article key={s.id} className="id-card">
            <header className="id-card-header">
              {school.logoUrl ? <img src={school.logoUrl} alt="" className="id-logo" /> : <div className="id-logo id-logo-fallback">GS</div>}
              <div><div className="id-school">{school.name}</div><div className="id-motto">{school.motto}</div></div>
            </header>
            <div className="id-body">
              {s.photoUrl ? <img src={s.photoUrl} alt={`${s.firstName} ${s.lastName}`} className="id-photo" /> : <div className="id-photo id-photo-empty">STUDENT PHOTO</div>}
              <div className="id-details">
                <div className="id-name">{s.lastName} {s.firstName} {s.otherName || ""}</div>
                <div><b>Class:</b> {s.className}</div>
                <div><b>Admission No:</b> {s.admissionNo}</div>
                <div><b>Login ID:</b> {s.admissionNo}</div>
                {!s.hasLogin && <div className="id-warning">Student login not created</div>}
              </div>
            </div>
            <footer className="id-footer"><span>{school.address}</span>{s.temporaryPassword && <span className="id-password">{s.temporaryPassword}</span>}</footer>
          </article>
        ))}
      </div>
      <style jsx global>{`
        .id-card-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
        .id-card { width:100%; min-height:205px; border:1.5px solid #173b67; border-radius:9px; padding:10px; background:#fff; color:#15243a; break-inside:avoid; font-family:Arial,sans-serif; display:flex; flex-direction:column; }
        .id-card-header { display:flex; align-items:center; gap:8px; border-bottom:2px solid #c7a44a; padding-bottom:7px; }
        .id-logo { width:35px; height:35px; object-fit:contain; flex-shrink:0; }
        .id-logo-fallback { background:#173b67; color:#f4d37d; display:flex; align-items:center; justify-content:center; font-weight:800; border-radius:50%; }
        .id-school { font-weight:800; font-size:13px; color:#173b67; letter-spacing:.4px; }
        .id-motto { font-size:8px; font-style:italic; margin-top:2px; }
        .id-body { display:flex; gap:10px; padding:9px 0; flex:1; }
        .id-photo { width:65px; height:78px; object-fit:cover; border:1px solid #ccd2da; border-radius:3px; flex-shrink:0; }
        .id-photo-empty { display:flex; align-items:center; justify-content:center; text-align:center; font-size:8px; color:#687487; background:#f1f4f7; }
        .id-details { font-size:10px; line-height:1.55; overflow-wrap:anywhere; }
        .id-name { font-weight:800; font-size:12px; color:#173b67; margin-bottom:3px; text-transform:uppercase; }
        .id-warning { color:#a33; font-weight:700; margin-top:3px; }
        .id-footer { border-top:1px solid #d5dbe4; padding-top:5px; display:flex; align-items:end; justify-content:space-between; gap:5px; font-size:7px; color:#536176; }
        .id-password { font-size:8px; color:#26364c; letter-spacing:.5px; }
        @media print {
          @page { size:A4 portrait; margin:8mm; }
          body { background:white !important; }
          .id-card-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:7mm 5mm; }
          .id-card { min-height:53mm; height:53mm; box-shadow:none; }
          .id-card, .id-card * { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        }
        @media (max-width:700px) { .id-card-grid { grid-template-columns:1fr; } }
      `}</style>
    </div>
  );
}

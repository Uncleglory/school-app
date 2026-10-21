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
  const classI = idx(["class"]), nameI = idx(["name"]), idI = idx(["admission no", "login id", "admission number", "admission"]), passI = idx(["password", "temp", "pin"]);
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
  const matchedCount = matched.filter((s) => s.temporaryPassword).length;

  async function loadFile(file?: File) {
    if (!file) return;
    try {
      const parsed = parseCsv(await file.text());
      const map: Record<string, string> = {};
      parsed.forEach((c) => { map[c.admissionNo] = c.password; });
      const byLower: Record<string, string> = {};
      Object.entries(map).forEach(([k, v]) => { byLower[k.toLowerCase()] = v; });
      const resolved: Record<string, string> = { ...credentials };
      students.forEach((s) => {
        const p = map[s.admissionNo] || byLower[s.admissionNo.toLowerCase()];
        if (p) resolved[s.admissionNo] = p;
      });
      const count = students.filter((s) => resolved[s.admissionNo]).length;
      setCredentials(resolved);
      setMessage(`Loaded ${parsed.length} rows from “${file.name}”. Matched passwords for ${count} of ${students.length} students. You can upload another CSV to add more.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not read this CSV.");
    }
  }

  async function markForChange() {
    if (!window.confirm("This will require every active student account to change their current password at the next sign-in. Continue only after the ID cards are ready to distribute.")) return;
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
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 print:hidden">
        <p className="font-semibold">Temporary passwords on the cards</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>From <b>Student Logins</b>, after creating logins, click <b>Download for Excel</b>.</li>
          <li>Or upload any CSV you already saved (batch 1 then batch 2 — they combine).</li>
          <li>Passwords appear as a green <b>PIN</b> on each matched card.</li>
        </ol>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border p-4 print:hidden">
        <div className="min-w-60 flex-1 space-y-1">
          <label htmlFor="credentialCsv" className="text-sm font-medium">Upload student-logins CSV</label>
          <Input id="credentialCsv" type="file" accept=".csv,text/csv,.txt" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <label className="flex items-center gap-2 text-sm pb-1">
          <input type="checkbox" checked={onlyWithPasswords} onChange={(e) => setOnlyWithPasswords(e.target.checked)} />
          Only cards with matched passwords
        </label>
        <Button onClick={() => window.print()}>Print 8 per page</Button>
      </div>

      {message && <p role="status" className="rounded-md border p-3 text-sm print:hidden">{message}</p>}
      {matchedCount === 0 && (
        <p className="text-sm text-muted-foreground print:hidden">
          No passwords on cards yet. Upload <b>student-logins (2).csv</b> from your Google Drive.
        </p>
      )}

      <div className="rounded-xl border p-4 print:hidden">
        <h2 className="font-semibold">First-login password change</h2>
        <p className="my-2 text-sm text-muted-foreground">After cards are printed and handed out, require students to change the temporary PIN at next sign-in.</p>
        <Button variant="outline" disabled={busy} onClick={markForChange}>{busy ? "Updating…" : "Require all current student accounts to change password"}</Button>
        {requireCount !== null && <p className="mt-2 text-sm">{requireCount} student accounts updated.</p>}
      </div>

      {/* Always 2 columns — fills the right side with another student */}
      <div className="id-card-grid">
        {visible.map((s) => (
          <article key={s.id} className="id-card">
            <div className="id-photo-wrap">
              {s.photoUrl ? (
                <img src={s.photoUrl} alt="" className="id-photo" />
              ) : (
                <div className="id-photo id-photo-empty">PHOTO</div>
              )}
            </div>
            <div className="id-body">
              <div className="id-top">
                {school.logoUrl ? (
                  <img src={school.logoUrl} alt="" className="id-logo" />
                ) : (
                  <div className="id-logo id-logo-fallback">GS</div>
                )}
                <div className="id-school-block">
                  <div className="id-school">{school.name}</div>
                  <div className="id-motto">{school.motto}</div>
                </div>
              </div>
              <div className="id-name">{s.lastName} {s.firstName}{s.otherName ? ` ${s.otherName}` : ""}</div>
              <div className="id-meta">
                <span><b>Class</b> {s.className}</span>
                <span><b>Login</b> {s.admissionNo}</span>
              </div>
              {s.temporaryPassword ? (
                <div className="id-pin">PIN {s.temporaryPassword}</div>
              ) : (
                <div className="id-pin-missing">PIN: upload CSV</div>
              )}
              {!s.hasLogin && <div className="id-warning">No login</div>}
              <div className="id-address">{school.address}</div>
            </div>
          </article>
        ))}
      </div>

      <style jsx global>{`
        .id-card-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 5px;
          width: 100%;
        }
        .id-card {
          display: grid;
          grid-template-columns: 36% 1fr;
          gap: 4px;
          width: 100%;
          min-width: 0;
          height: 92px;
          box-sizing: border-box;
          border: 1.2px solid #173b67;
          border-radius: 5px;
          padding: 4px;
          background: #fff;
          color: #15243a;
          break-inside: avoid;
          page-break-inside: avoid;
          font-family: Arial, Helvetica, sans-serif;
          overflow: hidden;
        }
        .id-photo-wrap {
          min-width: 0;
          height: 100%;
        }
        .id-photo {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border: 1px solid #c5ced8;
          border-radius: 3px;
          display: block;
          background: #eef2f6;
        }
        .id-photo-empty {
          display: flex;
          align-items: center;
          justify-content: center;
          color: #7a8796;
          font-size: 7px;
          letter-spacing: 0.4px;
        }
        .id-body {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 1px;
          overflow: hidden;
        }
        .id-top {
          display: flex;
          align-items: center;
          gap: 3px;
          min-width: 0;
        }
        .id-logo {
          width: 14px;
          height: 14px;
          object-fit: contain;
          flex-shrink: 0;
        }
        .id-logo-fallback {
          width: 14px;
          height: 14px;
          background: #173b67;
          color: #f4d37d;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 800;
          font-size: 6px;
          border-radius: 50%;
          flex-shrink: 0;
        }
        .id-school-block {
          min-width: 0;
          flex: 1;
        }
        .id-school {
          font-weight: 800;
          font-size: 7.5px;
          color: #173b67;
          text-transform: uppercase;
          line-height: 1.1;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .id-motto {
          font-size: 5.5px;
          font-style: italic;
          color: #5a6574;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .id-name {
          font-weight: 800;
          font-size: 9px;
          color: #12263f;
          text-transform: uppercase;
          line-height: 1.15;
          margin-top: 1px;
          overflow: hidden;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
        }
        .id-meta {
          display: flex;
          flex-direction: column;
          gap: 0;
          font-size: 7px;
          color: #243447;
          line-height: 1.25;
        }
        .id-meta b {
          color: #6b7787;
          font-weight: 600;
          margin-right: 3px;
        }
        .id-pin {
          margin-top: 2px;
          align-self: flex-start;
          font-size: 8px;
          font-weight: 800;
          letter-spacing: 0.4px;
          color: #0c3d2c;
          background: #d9f3e6;
          border: 1px solid #7fc9a8;
          border-radius: 2px;
          padding: 0 4px;
          line-height: 1.4;
        }
        .id-pin-missing {
          margin-top: 1px;
          font-size: 6.5px;
          color: #9a7b2e;
          font-style: italic;
        }
        .id-warning {
          font-size: 6.5px;
          color: #a33;
          font-weight: 700;
        }
        .id-address {
          margin-top: auto;
          font-size: 5.5px;
          color: #6b7787;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        @media print {
          @page { size: A4 portrait; margin: 6mm; }
          body { background: #fff !important; }
          .id-card-grid {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 3mm 4mm !important;
          }
          .id-card {
            height: 64mm !important;
            max-height: 64mm !important;
            grid-template-columns: 32% 1fr !important;
            gap: 2mm !important;
            padding: 2mm !important;
            box-shadow: none !important;
          }
          .id-logo, .id-logo-fallback { width: 6mm; height: 6mm; }
          .id-school { font-size: 8.5pt; }
          .id-motto { font-size: 6.5pt; }
          .id-name { font-size: 10.5pt; }
          .id-meta { font-size: 8pt; }
          .id-pin { font-size: 9.5pt; }
          .id-address { font-size: 6pt; }
          .id-card, .id-card * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
    </div>
  );
}

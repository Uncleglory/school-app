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
type Density = 6 | 8;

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
  const [density, setDensity] = useState<Density>(8);
  const matched = useMemo(() => students.map((s) => ({ ...s, temporaryPassword: credentials[s.admissionNo] || "" })), [students, credentials]);
  const visible = matched.filter((s) => !onlyWithPasswords || Boolean(s.temporaryPassword));
  const matchedCount = matched.filter((s) => s.temporaryPassword).length;

  async function loadFile(file?: File) {
    if (!file) return;
    try {
      const parsed = parseCsv(await file.text());
      const map: Record<string, string> = {};
      parsed.forEach((c) => { map[c.admissionNo] = c.password; });
      // Also try case-insensitive admission number match
      const byLower: Record<string, string> = {};
      Object.entries(map).forEach(([k, v]) => { byLower[k.toLowerCase()] = v; });
      const resolved: Record<string, string> = {};
      students.forEach((s) => {
        const p = map[s.admissionNo] || byLower[s.admissionNo.toLowerCase()];
        if (p) resolved[s.admissionNo] = p;
      });
      const count = Object.keys(resolved).length;
      setCredentials(resolved);
      setMessage(`Loaded ${parsed.length} password rows from the CSV. Matched ${count} of ${students.length} students by admission number. Temporary passwords now show on those cards.`);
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
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 print:hidden">
        <p className="font-semibold">How temporary passwords appear on the cards</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Go to <b>Student Logins</b>, create logins for the classes you need.</li>
          <li>On that same page, click <b>Download for Excel</b> (or Print list) — that file has the passwords. They are shown only once when created.</li>
          <li>Come back here and upload that CSV with the file box below. Passwords are matched by admission number and printed on the cards.</li>
        </ol>
        <p className="mt-2 text-amber-900/80">Passwords are never stored in plain text in the database, so there is nothing to “click” on a card to reveal them until you upload the CSV.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border p-4 print:hidden">
        <div className="min-w-60 flex-1 space-y-1">
          <label htmlFor="credentialCsv" className="text-sm font-medium">Upload student-logins CSV</label>
          <Input id="credentialCsv" type="file" accept=".csv,text/csv" onChange={(e) => void loadFile(e.target.files?.[0])} />
        </div>
        <div className="space-y-1">
          <span className="text-sm font-medium">Cards per A4 page</span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant={density === 6 ? "default" : "outline"} onClick={() => setDensity(6)}>6</Button>
            <Button type="button" size="sm" variant={density === 8 ? "default" : "outline"} onClick={() => setDensity(8)}>8</Button>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm pb-1">
          <input type="checkbox" checked={onlyWithPasswords} onChange={(e) => setOnlyWithPasswords(e.target.checked)} />
          Only cards with matched passwords
        </label>
        <Button onClick={() => window.print()}>Print ID cards</Button>
      </div>

      {message && <p role="status" className="rounded-md border p-3 text-sm print:hidden">{message}</p>}
      {matchedCount === 0 && (
        <p className="text-sm text-muted-foreground print:hidden">
          No temporary passwords on the cards yet ({students.length} students listed). Upload the CSV from Student Logins to show passwords.
        </p>
      )}

      <div className="rounded-xl border p-4 print:hidden">
        <h2 className="font-semibold">First-login password change</h2>
        <p className="my-2 text-sm text-muted-foreground">Newly created student logins will require a password change automatically. Use this after cards are printed and ready to hand out, for existing accounts.</p>
        <Button variant="outline" disabled={busy} onClick={markForChange}>{busy ? "Updating…" : "Require all current student accounts to change password"}</Button>
        {requireCount !== null && <p className="mt-2 text-sm">{requireCount} student accounts updated.</p>}
      </div>

      <div className={`id-card-grid density-${density}`}>
        {visible.map((s) => (
          <article key={s.id} className="id-card">
            <header className="id-card-header">
              {school.logoUrl ? <img src={school.logoUrl} alt="" className="id-logo" /> : <div className="id-logo id-logo-fallback">GS</div>}
              <div className="id-header-text">
                <div className="id-school">{school.name}</div>
                <div className="id-motto">{school.motto}</div>
              </div>
            </header>
            <div className="id-body">
              {s.photoUrl ? (
                <img src={s.photoUrl} alt={`${s.firstName} ${s.lastName}`} className="id-photo" />
              ) : (
                <div className="id-photo id-photo-empty">PHOTO</div>
              )}
              <div className="id-details">
                <div className="id-name">{s.lastName} {s.firstName}{s.otherName ? ` ${s.otherName}` : ""}</div>
                <div><b>Class:</b> {s.className}</div>
                <div><b>Adm No:</b> {s.admissionNo}</div>
                <div><b>Login:</b> {s.admissionNo}</div>
                {!s.hasLogin && <div className="id-warning">No login yet</div>}
                {s.temporaryPassword ? (
                  <div className="id-temp-pass"><b>Temp PIN:</b> {s.temporaryPassword}</div>
                ) : (
                  <div className="id-no-pass">Upload CSV for password</div>
                )}
              </div>
            </div>
            <footer className="id-footer">{school.address}</footer>
          </article>
        ))}
      </div>

      <style jsx global>{`
        .id-card-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
        .id-card {
          width: 100%;
          border: 1.2px solid #173b67;
          border-radius: 6px;
          padding: 6px 7px;
          background: #fff;
          color: #15243a;
          break-inside: avoid;
          font-family: Arial, Helvetica, sans-serif;
          display: flex;
          flex-direction: column;
          box-sizing: border-box;
        }
        .density-6 .id-card { min-height: 118px; }
        .density-8 .id-card { min-height: 96px; }
        .id-card-header {
          display: flex;
          align-items: center;
          gap: 6px;
          border-bottom: 1.5px solid #c7a44a;
          padding-bottom: 4px;
        }
        .id-logo { width: 22px; height: 22px; object-fit: contain; flex-shrink: 0; }
        .id-logo-fallback {
          width: 22px; height: 22px; background: #173b67; color: #f4d37d;
          display: flex; align-items: center; justify-content: center;
          font-weight: 800; font-size: 8px; border-radius: 50%;
        }
        .id-header-text { min-width: 0; }
        .id-school { font-weight: 800; font-size: 9px; color: #173b67; letter-spacing: 0.2px; line-height: 1.15; }
        .id-motto { font-size: 7px; font-style: italic; margin-top: 1px; color: #4a5568; }
        .id-body { display: flex; gap: 6px; padding: 5px 0 3px; flex: 1; min-height: 0; }
        .id-photo {
          width: 42px; height: 50px; object-fit: cover;
          border: 1px solid #ccd2da; border-radius: 2px; flex-shrink: 0;
        }
        .density-6 .id-photo { width: 48px; height: 56px; }
        .id-photo-empty {
          display: flex; align-items: center; justify-content: center;
          text-align: center; font-size: 7px; color: #687487; background: #f1f4f7;
        }
        .id-details { font-size: 8.5px; line-height: 1.35; overflow-wrap: anywhere; min-width: 0; }
        .id-name {
          font-weight: 800; font-size: 10px; color: #173b67;
          margin-bottom: 2px; text-transform: uppercase; line-height: 1.15;
        }
        .id-warning { color: #a33; font-weight: 700; margin-top: 2px; font-size: 8px; }
        .id-temp-pass {
          margin-top: 3px; font-size: 9px; font-weight: 700; color: #0f3d2e;
          background: #e8f6ef; border: 1px solid #9fd5b8; border-radius: 3px;
          padding: 2px 4px; letter-spacing: 0.4px;
        }
        .id-no-pass { margin-top: 2px; font-size: 7.5px; color: #8a6a2a; font-style: italic; }
        .id-footer {
          border-top: 1px solid #d5dbe4; padding-top: 2px;
          font-size: 6.5px; color: #536176; line-height: 1.2;
        }

        @media print {
          @page { size: A4 portrait; margin: 8mm; }
          body { background: white !important; }
          .id-card-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 4mm 5mm !important;
          }
          .density-6 .id-card {
            height: 82mm;
            min-height: 82mm;
            max-height: 82mm;
          }
          .density-8 .id-card {
            height: 62mm;
            min-height: 62mm;
            max-height: 62mm;
          }
          .id-card, .id-card * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }

        @media (max-width: 700px) {
          .id-card-grid { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}

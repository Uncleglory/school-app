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
type School = {
  name: string; motto: string; address: string; logoUrl: string;
  phone?: string; email?: string;
};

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
  const [showBack, setShowBack] = useState(true);
  const [showPins, setShowPins] = useState(true);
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
      setMessage(`Loaded ${parsed.length} rows from “${file.name}”. Matched passwords for ${count} of ${students.length} students.`);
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

  const phones = (school.phone || "08063021584 · 07083454684 · 08161617886").split(/[·,;/]+/).map((p) => p.trim()).filter(Boolean);
  const email = school.email || "talk2gloryschool@gmail.com";
  const address = school.address || "Oba Olaosebikan Street, Okuku, Osun State.";
  const schoolTitle = (school.name || "GLORY SCHOOLS").toUpperCase();

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 print:hidden">
        <p className="font-semibold">Temporary passwords (PIN) on the front of the card</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Upload <b>student-logins CSV</b> from Student Logins / Google Drive.</li>
          <li>Password prints at the bottom-left of each matched card.</li>
          <li>Print fronts, then flip paper / print backs on the reverse if your printer supports duplex.</li>
        </ol>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border p-4 print:hidden">
        <div className="min-w-60 flex-1 space-y-1">
          <label htmlFor="credentialCsv" className="text-sm font-medium">Upload student-logins CSV</label>
          <Input id="credentialCsv" type="file" accept=".csv,text/csv,.txt" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <label className="flex items-center gap-2 text-sm pb-1">
          <input type="checkbox" checked={onlyWithPasswords} onChange={(e) => setOnlyWithPasswords(e.target.checked)} />
          Only with PIN
        </label>
        <label className="flex items-center gap-2 text-sm pb-1">
          <input type="checkbox" checked={showBack} onChange={(e) => setShowBack(e.target.checked)} />
          Include card backs
        </label>
        <label className="flex items-center gap-2 text-sm pb-1">
          <input type="checkbox" checked={showPins} onChange={(e) => setShowPins(e.target.checked)} />
          Print password on cards (bottom-left, under the photo)
        </label>
        <Button onClick={() => window.print()}>Print cards</Button>
      </div>

      {message && <p role="status" className="rounded-md border p-3 text-sm print:hidden">{message}</p>}
      {matchedCount === 0 && (
        <p className="text-sm text-muted-foreground print:hidden">No PINs yet — upload student-logins CSV to show temporary passwords on the front.</p>
      )}

      <div className="rounded-xl border p-4 print:hidden">
        <h2 className="font-semibold">First-login password change</h2>
        <p className="my-2 text-sm text-muted-foreground">After cards are handed out, require students to change the temporary PIN at next sign-in.</p>
        <Button variant="outline" disabled={busy} onClick={markForChange}>{busy ? "Updating…" : "Require all students to change password"}</Button>
        {requireCount !== null && <p className="mt-2 text-sm">{requireCount} accounts updated.</p>}
      </div>

      <h3 className="text-sm font-semibold print:hidden">Front of cards</h3>
      <div className="id-sheet">
        {visible.map((s) => {
          const fullName = `${s.lastName} ${s.firstName}${s.otherName ? ` ${s.otherName}` : ""}`.trim();
          return (
            <article key={s.id} className="id-card id-front">
              <header className="id-header">
                <div className="id-header-logo">
                  {school.logoUrl ? (
                    <img src={school.logoUrl} alt="" />
                  ) : (
                    <div className="id-logo-fallback">GS</div>
                  )}
                </div>
                <div className="id-header-text">
                  <div className="id-school-name">{schoolTitle}</div>
                  <div className="id-school-place">OKUKU, OSUN STATE</div>
                  <div className="id-school-motto">{school.motto || "To God Be The Glory"}</div>
                </div>
              </header>
              <div className="id-main">
                <div className="id-left">
                  <div className="id-photo-box">
                    {s.photoUrl ? (
                      <img src={s.photoUrl} alt="" />
                    ) : (
                      <span>PASTE<br />PHOTO</span>
                    )}
                  </div>
                  {showPins && s.temporaryPassword ? (
                    <div className="id-pin-left">
                      <span className="id-label">PASSWORD</span>
                      <span className="id-value id-pin">{s.temporaryPassword}</span>
                    </div>
                  ) : null}
                </div>
                <div className="id-fields">
                  <div className="id-field">
                    <span className="id-label">STUDENT NAME</span>
                    <span className="id-value id-student-name">{fullName}</span>
                  </div>
                  <div className="id-field">
                    <span className="id-label">CLASS</span>
                    <span className="id-value">{s.className}</span>
                  </div>
                  <div className="id-field">
                    <span className="id-label">ADMISSION NO. (LOGIN ID)</span>
                    <span className="id-value id-adm">{s.admissionNo}</span>
                  </div>
                </div>
              </div>
              <footer className="id-footer">STUDENT IDENTITY CARD</footer>
            </article>
          );
        })}
      </div>

      {showBack && (
        <>
          <h3 className="text-sm font-semibold print:hidden mt-6">Back of cards (same order — print on reverse)</h3>
          <div className="id-sheet id-backs">
            {visible.map((s) => (
              <article key={`back-${s.id}`} className="id-card id-back">
                <header className="id-header id-header-back">
                  <div className="id-header-text">
                    <div className="id-school-name">{schoolTitle.includes("OKUKU") ? schoolTitle : `${schoolTitle}, OKUKU`}</div>
                  </div>
                </header>
                <div className="id-back-body">
                  <div className="id-back-logo">
                    {school.logoUrl ? <img src={school.logoUrl} alt="" /> : <div className="id-logo-fallback">GS</div>}
                  </div>
                  <div className="id-back-info">
                    <p className="id-back-address">{address}</p>
                    {phones.map((p) => (
                      <p key={p} className="id-back-line">Tel: {p}</p>
                    ))}
                    <p className="id-back-line">{email}</p>
                    <p className="id-back-notice">This card is the property of Glory Schools. If found, please return it to the school address above.</p>
                    <div className="id-sign">
                      <div className="id-sign-line" />
                      <span>Principal&apos;s signature</span>
                    </div>
                  </div>
                </div>
                <footer className="id-footer id-footer-back">TO GOD BE THE GLORY</footer>
              </article>
            ))}
          </div>
        </>
      )}

      <style jsx global>{`
        .id-sheet {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          width: 100%;
        }
        .id-card {
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
          border: 2px solid #c9a227;
          border-radius: 4px;
          overflow: hidden;
          background: #fff;
          color: #0a1628;
          font-family: Arial, Helvetica, sans-serif;
          display: flex;
          flex-direction: column;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        .id-front { min-height: 118px; }
        .id-back { min-height: 118px; }

        /* TOP ONLY — light green (footer stays navy) */
        .id-header {
          display: flex;
          align-items: center;
          gap: 6px;
          background: #c8e6c9;
          color: #1b5e20;
          padding: 5px 7px;
          border-bottom: 2px solid #c9a227;
        }
        .id-header-back {
          justify-content: center;
          text-align: center;
        }
        .id-header-logo {
          width: 28px;
          height: 28px;
          flex-shrink: 0;
          background: #fff;
          border-radius: 3px;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .id-header-logo img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }
        .id-logo-fallback {
          width: 100%;
          height: 100%;
          background: #2e7d32;
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 800;
          font-size: 9px;
        }
        .id-header-text { min-width: 0; flex: 1; }
        .id-school-name {
          font-weight: 800;
          font-size: 10px;
          letter-spacing: 0.4px;
          line-height: 1.15;
          color: #1b5e20;
          text-transform: uppercase;
        }
        .id-school-place {
          font-size: 6.5px;
          letter-spacing: 0.3px;
          color: #33691e;
          text-transform: uppercase;
        }
        .id-school-motto {
          font-size: 6px;
          font-style: italic;
          color: #558b2f;
          margin-top: 1px;
        }

        .id-main {
          display: grid;
          grid-template-columns: 32% 1fr;
          gap: 6px;
          padding: 6px 7px;
          flex: 1;
          align-items: stretch;
        }
        .id-left { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
        .id-left .id-photo-box { flex: 1; }
        .id-pin-left { min-width: 0; text-align: left; }
        .id-photo-box {
          border: 1px solid #c9a227;
          background: #f5f0e0;
          border-radius: 2px;
          min-height: 58px;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .id-photo-box img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .id-photo-box span {
          text-align: center;
          font-size: 7px;
          color: #8a7a4a;
          font-weight: 700;
          letter-spacing: 0.3px;
          line-height: 1.3;
        }
        .id-fields {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 3px;
          justify-content: center;
        }
        .id-field { min-width: 0; }
        .id-label {
          display: block;
          font-size: 5.5px;
          font-weight: 700;
          letter-spacing: 0.4px;
          color: #5a6a80;
          text-transform: uppercase;
        }
        .id-value {
          display: block;
          font-size: 9px;
          font-weight: 700;
          color: #0a1628;
          line-height: 1.2;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .id-student-name {
          font-size: 10px;
          text-transform: uppercase;
          white-space: normal;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
        }
        .id-adm { font-family: "Courier New", monospace; font-size: 9px; }
        .id-pin {
          display: inline-block;
          background: #e8f6ef;
          border: 1px solid #7fc9a8;
          border-radius: 2px;
          padding: 0 4px;
          font-family: "Courier New", monospace;
          letter-spacing: 0.5px;
          color: #0c3d2c;
        }

        /* BOTTOM — navy (unchanged) */
        .id-footer {
          background: #0b1f4a;
          color: #f4d37d;
          text-align: center;
          font-size: 7px;
          font-weight: 800;
          letter-spacing: 1px;
          padding: 3px 4px;
          border-top: 2px solid #c9a227;
        }
        .id-footer-back {
          letter-spacing: 1.2px;
        }

        .id-back-body {
          display: grid;
          grid-template-columns: 28% 1fr;
          gap: 6px;
          padding: 6px 7px;
          flex: 1;
        }
        .id-back-logo {
          width: 100%;
          aspect-ratio: 1;
          max-height: 52px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .id-back-logo img {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
        }
        .id-back-info {
          min-width: 0;
          font-size: 7px;
          line-height: 1.35;
          color: #1a2a40;
        }
        .id-back-address { font-weight: 700; margin: 0 0 2px; }
        .id-back-line { margin: 0; }
        .id-back-notice {
          margin: 4px 0 3px;
          font-size: 6px;
          color: #4a5568;
          font-style: italic;
        }
        .id-sign {
          margin-top: 4px;
        }
        .id-sign-line {
          border-bottom: 1px solid #0b1f4a;
          width: 70%;
          margin-bottom: 1px;
        }
        .id-sign span {
          font-size: 5.5px;
          color: #5a6a80;
        }

        @media print {
          @page { size: A4 portrait; margin: 8mm; }
          body { background: #fff !important; }
          .id-sheet {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 4mm 5mm !important;
          }
          .id-card {
            height: 52mm !important;
            min-height: 52mm !important;
            max-height: 52mm !important;
          }
          .id-backs {
            page-break-before: always;
          }
          .id-card, .id-card * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { previewReportCardSms, sendReportCardSms } from "@/server/actions/messaging";
import { publishReportCards, unpublishReportCards, saveReportCardEdit, type ReportCardData } from "@/server/actions/report-cards";
import type { ReportCardEditData } from "@/lib/report-card-data";
import {
  buildCards,
  fmt,
  gradeFor,
  ordinal,
  overallComment,
  type CardData,
  type ExamCol,
} from "@/lib/report-card";
import { Button } from "@/components/ui/button";

export const PRINT_CSS = `
.rc-print-root { display: none; }
.rc-page { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
.rc-box { border: 2px solid #14532d; padding: 4mm 5mm; box-sizing: border-box; display: flex; flex-direction: column; gap: 2.2mm; height: 100%; }
.rc-head { display: flex; align-items: center; gap: 4mm; border-bottom: 2px solid #14532d; padding-bottom: 2mm; }
.rc-head img.rc-logo { width: 18mm; height: 18mm; object-fit: contain; }
.rc-head .rc-school { flex: 1; text-align: center; line-height: 1.2; }
.rc-head h2 { margin: 0; font-size: 17pt; color: #14532d; text-transform: uppercase; letter-spacing: .3px; }
.rc-head p { margin: 0; font-size: 8pt; }
.rc-title { text-align: center; font-weight: 700; font-size: 11pt; background: #14532d; color: #fff; padding: 1mm 0; letter-spacing: .6px; text-transform: uppercase; }
.rc-info { display: flex; gap: 4mm; align-items: stretch; }
.rc-info table { flex: 1; border-collapse: collapse; font-size: 9.6pt; }
.rc-info td { padding: .7mm 1.5mm; border: 1px solid #999; }
.rc-info td.l { background: #f0fdf4; width: 26%; font-weight: 700; }
.rc-photo { width: 24mm; height: 30mm; border: 1px solid #555; object-fit: cover; flex: none; display: flex; align-items: center; justify-content: center; font-size: 7pt; color: #777; text-align: center; }
.rc-table { width: 100%; border-collapse: collapse; font-size: 9.6pt; }
.rc-table th, .rc-table td { border: 1px solid #666; padding: 1.2mm 1.4mm; text-align: center; }
.rc-table th { background: #14532d; color: #fff; font-size: 8pt; }
.rc-table td.s { text-align: left; font-weight: 600; }
.rc-table tr.tot td { background: #f0fdf4; font-weight: 700; }
.rc-two { display: flex; gap: 4mm; font-size: 8.5pt; }
.rc-two > div { flex: 1; border: 1px solid #666; padding: 1.5mm 2.5mm; }
.rc-two h4 { margin: 0 0 1mm; font-size: 8.5pt; text-transform: uppercase; color: #14532d; }
.rc-two p { margin: .3mm 0; }
.rc-lines { font-size: 8.5pt; }
.rc-lines .ln { border-bottom: 1px solid #555; height: 7.5mm; }
.rc-sign { display: flex; gap: 8mm; font-size: 8.5pt; margin-top: auto; padding-top: 3mm; }
.rc-sign > div { flex: 1; text-align: center; }
.rc-sign .sg { border-bottom: 1px solid #000; height: 9mm; }
.rc-stamp-wrap { position: relative; width: 34mm; height: 22mm; margin: 0 auto 1mm; }
.rc-stamp { display: block; width: 100%; height: 100%; object-fit: contain; }
.rc-stamp-date { position: absolute; left: 50%; top: 72%; transform: translate(-50%, -50%); font: 700 5pt Arial, sans-serif; color: #111; white-space: nowrap; }
.rc-foot { text-align: center; font-size: 7.5pt; color: #333; }
.rc-screen-card { width: 210mm; max-width: 100%; height: 297mm; padding: 6mm; box-sizing: border-box; border: 1px solid #ccc; background: #fff; box-shadow: 0 1px 6px rgba(0,0,0,.15); transform-origin: top left; }
@media print {
  @page { size: A4 portrait; margin: 6mm; }
  html, body { background: #fff !important; height: auto !important; }
  aside, header { display: none !important; }
  [data-dashboard-shell], [data-dashboard-shell] > div { display: block !important; min-height: 0 !important; }
  [data-dashboard-shell] main { overflow: visible !important; padding: 0 !important; }
  .rc-screen, .rc-screen-only { display: none !important; }
  /* The workspace contains every class on screen. Hide its global controls and
     class headings, but let each class's own print root remain available. */
  .rc-workspace > form { display: none !important; }
  .rc-workspace > section { display: contents !important; }
  .rc-workspace > section > div:first-child { display: none !important; }
  .rc-workspace > section > .rc-screen { display: none !important; }
  .rc-workspace > section > .rc-print-root { display: block !important; }
  .rc-print-root { display: block !important; }
  .rc-print-root .rc-page { width: 198mm; height: 285mm; box-sizing: border-box; break-after: page; page-break-after: always; overflow: hidden; }
  .rc-print-root .rc-page:last-child { break-after: auto; page-break-after: auto; }
}
`;

const DEFAULT_NEXT_TERM = "4 January 2027";

type School = ReportCardData["school"];

export function Card({
  card,
  exams,
  data,
  nextTerm,
  edit,
}: {
  card: CardData;
  exams: ExamCol[];
  data: ReportCardData;
  nextTerm: string;
  edit?: ReportCardEditData;
}) {
  const s = card.student;
  const school: School = data.school;
  const savedEdit: ReportCardEditData = edit ?? data.cardEdits[s.id] ?? {
    overallRemark: null, formTeacherComment: null, headTeacherRemark: null, nextTerm: null, present: null, absent: null,
  };
  const present = savedEdit.present ?? s.present;
  const absent = savedEdit.absent ?? s.absent;
  const printedNextTerm = savedEdit.nextTerm?.trim() || nextTerm;
  const overrides = savedEdit.cardOverrides ?? {};
  const ov = (key: string, fallback: unknown) => Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : fallback;
  const studentName = String(ov("studentName", s.name));
  const admissionNo = String(ov("admissionNo", s.admissionNo));
  const printedClass = String(ov("className", data.className));
  const printedSchoolName = String(ov("schoolName", school.name));
  const printedAddress = String(ov("schoolAddress", school.address));
  const printedPhone = String(ov("schoolPhone", school.phone));
  const printedMotto = String(ov("schoolMotto", school.motto));
  const printedFormTeacher = String(ov("formTeacher", data.formTeacher));
  const printedProprietor = String(ov("proprietorName", school.principal));
  const printedStampDate = String(ov("proprietorDate", "10/12/2026"));
  const printedSchoolDays = Number(ov("schoolDays", data.schoolDays));
  const printedPhotoUrl = String(ov("photoUrl", s.photoUrl ?? ""));
  const position = ov("position", card.position) as number | null;
  const classSize = Number(ov("classSize", card.classSize));
  const average = Number(ov("average", card.average));
  const overallTotal = Number(ov("overallTotal", card.overallTotal));
  const overallOutOf = Number(ov("overallOutOf", card.overallOutOf));
  const overallGrade = String(ov("grade", card.grade));
  const subjectOverrides = (overrides.subjects && typeof overrides.subjects === "object" ? overrides.subjects : {}) as Record<string, Record<string, unknown>>;
  const period = data.term ? `${data.term.name} · ${data.term.sessionName} session` : "";
  return (
    <div className="rc-page">
      <div className="rc-box">
        <div className="rc-head">
          {school.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rc-logo" src={school.logoUrl} alt="" />
          ) : null}
          <div className="rc-school">
            <h2>{printedSchoolName}</h2>
            <p>{printedAddress}</p>
            <p>{printedPhone}{printedMotto ? ` · Motto: ${printedMotto}` : ""}</p>
          </div>
        </div>
        <div className="rc-title">Termly Report Card</div>
        <div className="rc-info">
          <table>
            <tbody>
              <tr><td className="l">Name</td><td colSpan={3}><b>{studentName}</b></td></tr>
              <tr>
                <td className="l">Admission No</td><td>{admissionNo}</td>
                <td className="l">Class</td><td>{printedClass}</td>
              </tr>
              <tr>
                <td className="l">Term / Session</td><td colSpan={3}>{period}</td>
              </tr>
              <tr>
                <td className="l">Position in class</td>
                <td><b>{position ? `${ordinal(position)} of ${classSize}` : "-"}</b></td>
                <td className="l">Average</td>
                <td><b>{card.hasScores ? `${fmt(average)}% (${overallGrade})` : "-"}</b></td>
              </tr>
            </tbody>
          </table>
          {printedPhotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rc-photo" src={printedPhotoUrl} alt="" />
          ) : (
            <div className="rc-photo">Photo</div>
          )}
        </div>

        <table className="rc-table">
          <thead>
            <tr>
              <th style={{ textAlign: "left" }}>Subject</th>
              {exams.filter((e) => e.weight > 0).map((e) => (
                <th key={e.id}>{e.name}<br />({fmt(e.weight)})</th>
              ))}
              <th>Total Score</th>
              <th>%</th>
              <th>Grade</th>
              <th>Class Avg (%)</th>
              <th>Remark</th>
            </tr>
          </thead>
          <tbody>
            {card.rows.map((r) => {
              const editRow = subjectOverrides[r.subjectId] ?? {};
              const val = (key: string, fallback: unknown) => Object.prototype.hasOwnProperty.call(editRow, key) ? editRow[key] : fallback;
              return (
              <tr key={r.subjectId}>
                <td className="s">{String(val("subjectName", r.subjectName))}</td>
                {exams.filter((e) => e.weight > 0).map((e) => {
                  const scores = (editRow.examScores && typeof editRow.examScores === "object" ? editRow.examScores : {}) as Record<string, { score?: number; max?: number }>;
                  const raw = scores[e.id] ?? r.rawCells[e.id];
                  return <td key={e.id}>{raw == null ? "-" : `${fmt(raw.score ?? 0)} / ${fmt(raw.max ?? 0)}`}</td>;
                })}
                <td><b>{fmt(Number(val("total", r.total)))} / {fmt(Number(val("outOf", r.outOf)))}</b></td>
                <td>{fmt(Number(val("pct", r.pct)))}%</td>
                <td><b>{String(val("grade", r.grade))}</b></td>
                <td>{fmt(Number(val("classAvg", r.classAvg)))}</td>
                <td>{String(val("remark", r.remark))}</td>
              </tr>
            );
            })}
            {card.rows.length === 0 && (
              <tr><td colSpan={exams.filter((e) => e.weight > 0).length + 6}>No scores recorded yet.</td></tr>
            )}
            {card.rows.length > 0 && (
              <tr className="tot">
                <td className="s">OVERALL</td>
                <td colSpan={exams.filter((e) => e.weight > 0).length}>
                  {fmt(overallTotal)} out of {fmt(overallOutOf)}
                </td>
                <td colSpan={5}>Average {fmt(average)}% · Grade {overallGrade}</td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="rc-two">
          <div>
            <h4>Attendance</h4>
            <p>Times school opened: <b>{printedSchoolDays}</b></p>
            <p>Times present: <b>{present}</b></p>
            <p>Times absent: <b>{absent}</b></p>
          </div>
          <div>
            <h4>Grading key</h4>
            <p>A 70-100 Excellent · B 60-69 Very Good</p>
            <p>C 50-59 Good · D 45-49 Fair</p>
            <p>E 40-44 Pass · F 0-39 Fail</p>
          </div>
        </div>

        <div className="rc-lines">
          <p style={{ margin: "0 0 1mm" }}>
            <b>Overall remark:</b> {savedEdit.overallRemark?.trim() || (card.hasScores ? overallComment(card.average) : "-")}
          </p>
          <p style={{ margin: "0" }}><b>Form teacher&apos;s comment:</b> {savedEdit.formTeacherComment || "—"}</p>
          <p style={{ margin: "1mm 0 0" }}><b>Head teacher&apos;s remark:</b> {savedEdit.headTeacherRemark || "—"}</p>
        </div>

        <div className="rc-sign">
          <div><div className="sg" />Form Teacher{printedFormTeacher ? `: ${printedFormTeacher}` : ""}</div>
          <div><div className="rc-stamp-wrap"><img className="rc-stamp" src="/images/proprietor-stamp.jpg" alt="Proprietor stamp and signature" /><span className="rc-stamp-date">{printedStampDate}</span></div>Proprietor{printedProprietor ? `: ${printedProprietor}` : ""}</div>
          <div><b>Next term begins: {printedNextTerm || "........................"}</b><div className="sg" /></div>
        </div>
        <div className="rc-foot">{printedSchoolName} · {printedAddress}</div>
      </div>
    </div>
  );
}

function ReportCardsClassClient({ data, hideFilters = false }: { data: ReportCardData; hideFilters?: boolean }) {
  const termKey = data.term?.id ?? "none";
  const examIds = data.exams.map((e) => e.id).join(",");

  const [weights, setWeights] = useState<Record<string, number>>(() => {
    if (data.publication) {
      const w: Record<string, number> = {};
      for (const e of data.exams) w[e.id] = Number(data.publication.weights[e.id]) || 0;
      return w;
    }
    const n = data.exams.length;
    const w: Record<string, number> = {};
    data.exams.forEach((e, i) => {
      w[e.id] = n === 0 ? 0 : i === n - 1 ? 100 - Math.round(100 / n) * (n - 1) : Math.round(100 / n);
    });
    return w;
  });
  const [nextTerm, setNextTerm] = useState(data.publication?.nextTerm || DEFAULT_NEXT_TERM);
  const [pubBusy, setPubBusy] = useState(false);
  const [pubMsg, setPubMsg] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [printSet, setPrintSet] = useState<CardData[] | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [studentQuery, setStudentQuery] = useState("");
  const [cardEdits, setCardEdits] = useState<Record<string, ReportCardEditData>>(data.cardEdits ?? {});
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editMessage, setEditMessage] = useState("");
  const [editDraft, setEditDraft] = useState({
    overallRemark: "",
    formTeacherComment: "",
    headTeacherRemark: "",
    nextTerm: DEFAULT_NEXT_TERM,
    present: 0,
    absent: 0,
    cardOverrides: {} as Record<string, unknown>,
  });

  // Remember the weights for this term on this device
  useEffect(() => {
    if (data.publication) return; // the published weights are the truth for this class
    try {
      const raw = localStorage.getItem(`rc-weights-${termKey}`);
      if (raw) {
        const saved = JSON.parse(raw) as Record<string, number>;
        setWeights((cur) => {
          const next = { ...cur };
          for (const id of Object.keys(next)) if (typeof saved[id] === "number") next[id] = saved[id];
          return next;
        });
      }
    } catch {
      /* storage may be unavailable; the defaults still work */
    }
  }, [termKey, examIds]);
  useEffect(() => {
    try {
      localStorage.setItem(`rc-weights-${termKey}`, JSON.stringify(weights));
    } catch {
      /* ignore */
    }
  }, [weights, termKey]);

  const exams: ExamCol[] = useMemo(
    () => data.exams.map((e) => ({ id: e.id, name: e.name, weight: Number(weights[e.id]) || 0 })),
    [data.exams, weights],
  );
  const totalWeight = exams.reduce((a, e) => a + e.weight, 0);

  const cards = useMemo(
    () => buildCards(data.students, data.subjects, exams),
    [data.students, data.subjects, exams],
  );

  // Default selection: everyone who has scores
  useEffect(() => {
    setSelected(new Set(cards.filter((c) => c.hasScores).map((c) => c.student.id)));
  }, [data.classId, data.term?.id, cards.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!printSet) return;
    let cancelled = false;
    (async () => {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".rc-print-root img"));
      const loaded = Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.onload = () => res();
                img.onerror = () => res();
              }),
        ),
      );
      await Promise.race([loaded, new Promise((r) => setTimeout(r, 5000))]);
      await new Promise((r) => setTimeout(r, 150));
      if (!cancelled) window.print();
    })();
    const done = () => setPrintSet(null);
    window.addEventListener("afterprint", done);
    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", done);
    };
  }, [printSet]);

  const chosen = cards.filter((c) => selected.has(c.student.id));
  const visibleCards = useMemo(() => {
    const query = studentQuery.trim().toLowerCase();
    if (!query) return cards;
    return cards.filter((card) =>
      card.student.name.toLowerCase().includes(query) ||
      card.student.admissionNo.toLowerCase().includes(query)
    );
  }, [cards, studentQuery]);
  const withScores = cards.filter((c) => c.hasScores).length;
  const preview = cards.find((c) => c.student.id === previewId) ?? null;

  async function publish() {
    setPubBusy(true);
    setPubMsg("");
    try {
      await publishReportCards({
        termId: data.term!.id,
        classId: data.classId,
        weights,
        nextTerm,
        from: data.from,
        to: data.to,
      });
      setPubMsg("Published. Parents of this class can now see their child's report card.");
    } catch (e: any) {
      setPubMsg(e?.message || "Could not publish. Please try again.");
    } finally {
      setPubBusy(false);
    }
  }

  async function textParents() {
    setPubBusy(true);
    setPubMsg("");
    try {
      const pv = await previewReportCardSms({ termId: data.term!.id, classId: data.classId });
      if (pv.parents === 0) {
        setPubMsg("No valid parent phone numbers in this class.");
        return;
      }
      const ok = confirm(
        `Send ${pv.parents} text message${pv.parents === 1 ? "" : "s"} to the parents of ${data.className}?` +
          (pv.missing ? `\n(${pv.missing} children have no valid parent number and will be skipped.)` : "") +
          `\n\nExample:\n${pv.sample}`,
      );
      if (!ok) return;
      const r = await sendReportCardSms({ termId: data.term!.id, classId: data.classId, expectedParents: pv.parents });
      setPubMsg(`${r.sent} sent, ${r.failed} failed.${r.errors.length ? " " + r.errors.join(" ") : ""}`);
    } catch (e: any) {
      setPubMsg(e?.message || "Could not send the texts.");
    } finally {
      setPubBusy(false);
    }
  }

  async function unpublish() {
    setPubBusy(true);
    setPubMsg("");
    try {
      await unpublishReportCards({ termId: data.term!.id, classId: data.classId });
      setPubMsg("Taken off. Parents can no longer see these report cards.");
    } catch (e: any) {
      setPubMsg(e?.message || "Could not take it off. Please try again.");
    } finally {
      setPubBusy(false);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openEditor(card: CardData) {
    const saved = cardEdits[card.student.id];
    setPreviewId(card.student.id);
    setEditingStudentId(card.student.id);
    setEditMessage("");
    setEditDraft({
      overallRemark: saved?.overallRemark ?? (card.hasScores ? overallComment(card.average) : ""),
      formTeacherComment: saved?.formTeacherComment ?? "",
      headTeacherRemark: saved?.headTeacherRemark ?? "",
      nextTerm: saved?.nextTerm ?? nextTerm,
      present: saved?.present ?? card.student.present,
      absent: saved?.absent ?? card.student.absent,
      cardOverrides: saved?.cardOverrides ?? {},
    });
  }

  async function saveEdit() {
    const studentId = editingStudentId;
    if (!studentId || !data.term) return;
    setEditBusy(true);
    setEditMessage("");
    try {
      const saved = await saveReportCardEdit({
        termId: data.term.id,
        classId: data.classId,
        studentId,
        overallRemark: editDraft.overallRemark,
        formTeacherComment: editDraft.formTeacherComment,
        headTeacherRemark: editDraft.headTeacherRemark,
        nextTerm: editDraft.nextTerm,
        present: editDraft.present,
        absent: editDraft.absent,
        cardOverrides: editDraft.cardOverrides,
      });
      setCardEdits((current) => ({ ...current, [studentId]: saved.edit }));
      setEditMessage("Saved. This student's report card will use the updated details when previewed or printed.");
    } catch (error) {
      setEditMessage(error instanceof Error ? error.message : "Could not save this report card.");
    } finally {
      setEditBusy(false);
    }
  }

  return (
    <>
      <style>{PRINT_CSS}</style>

      <div className="rc-screen space-y-5">
        {!hideFilters && <form method="get" className="grid max-w-3xl gap-3 rounded-lg border p-4 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Term</span>
            <select name="termId" defaultValue={data.term?.id ?? ""} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
              {data.terms.map((t) => (
                <option key={t.id} value={t.id}>{t.name} - {t.sessionName}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Class</span>
            <select name="classId" defaultValue={data.classId} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Attendance counted from</span>
            <input type="date" name="from" defaultValue={data.from} className="h-10 w-full rounded-md border bg-background px-3 text-sm" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Attendance counted to</span>
            <input type="date" name="to" defaultValue={data.to} className="h-10 w-full rounded-md border bg-background px-3 text-sm" />
          </label>
          <div className="sm:col-span-2">
            <Button type="submit">Show this class</Button>
          </div>
        </form>}

        {data.exams.length === 0 ? (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            No exams are set up for this term yet. Create the term&apos;s exams (for example
            &quot;1st CA&quot;, &quot;2nd CA&quot; and &quot;Exam&quot;) under Exams, and teachers can then enter
            scores under Results.
          </p>
        ) : (
          <div className="max-w-3xl space-y-3 rounded-lg border p-4">
            <h2 className="font-semibold">What does each exam count for?</h2>
            <p className="text-sm text-muted-foreground">
              Scores are entered out of 100, so tell the report card how many marks each exam
              is worth. For example 1st CA = 20, 2nd CA = 20, Exam = 60.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {data.exams.map((e) => (
                <label key={e.id} className="text-sm">
                  <span className="mb-1 block font-medium">{e.name}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={weights[e.id] ?? 0}
                    onChange={(ev) => setWeights((w) => ({ ...w, [e.id]: Number(ev.target.value) }))}
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  />
                </label>
              ))}
            </div>
            <p className={`text-sm ${totalWeight === 100 ? "text-green-700" : "text-amber-700"}`}>
              Total marks: {totalWeight}
              {totalWeight === 100 ? " - good." : " - usually this should add up to 100."}
            </p>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Next term begins (printed on every card)</span>
              <input
                type="text"
                value={nextTerm}
                onChange={(e) => setNextTerm(e.target.value)}
                placeholder="e.g. Monday 4 January 2027"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              />
            </label>
            <div className="space-y-2 rounded-md border border-dashed p-3">
              <p className="text-sm font-medium">
                Parents&apos; view:{" "}
                {data.publication ? (
                  <span className="text-green-700">
                    published {new Date(data.publication.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                ) : (
                  <span className="text-amber-700">not published</span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                Publishing lets each parent of {data.className} see only their own child&apos;s card, using the marks,
                attendance dates and next-term text above. Check the cards first. If you change scores later, press
                Publish again to update what parents see.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={publish} disabled={pubBusy || totalWeight <= 0 || withScores === 0}>
                  {pubBusy ? "Please wait..." : data.publication ? "Update published cards" : `Publish ${data.className} to parents`}
                </Button>
                {data.publication && (
                  <Button type="button" variant="outline" onClick={textParents} disabled={pubBusy}>
                    Text parents that cards are ready
                  </Button>
                )}
                {data.publication && (
                  <Button type="button" variant="outline" onClick={unpublish} disabled={pubBusy}>
                    Take off parents&apos; view
                  </Button>
                )}
              </div>
              {pubMsg && <p className="text-sm">{pubMsg}</p>}
            </div>
          </div>
        )}

        {cards.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="relative block w-full max-w-md">
                <span className="sr-only">Find a student by name or admission number</span>
                <input value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} placeholder="Find a student by name or admission number" className="h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15" />
              </label>
              <p className="text-sm">
                <b>{data.className}</b>: {cards.length} students, {withScores} with scores. {data.schoolDays} school days counted.
              </p>
              <Button
                disabled={chosen.length === 0}
                onClick={() => setPrintSet(chosen)}
              >
                Print {chosen.length} report card{chosen.length === 1 ? "" : "s"}
              </Button>
              <Button variant="outline" onClick={() => setSelected((prev) => new Set([...prev, ...visibleCards.map((c) => c.student.id)]))}>Select visible</Button>
              <Button variant="outline" onClick={() => setSelected(new Set())}>Clear</Button>
            </div>
            <p className="text-xs text-muted-foreground">
              In the print window choose A4, portrait, and turn on &quot;Background graphics&quot; so the green headings print.
            </p>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="p-2 w-10"></th>
                    <th className="p-2">Student</th>
                    <th className="p-2">Admission No</th>
                    <th className="p-2">Subjects</th>
                    <th className="p-2">Average</th>
                    <th className="p-2">Position</th>
                    <th className="p-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCards.map((c) => (
                    <tr key={c.student.id} className="border-t">
                      <td className="p-2">
                        <input type="checkbox" checked={selected.has(c.student.id)} onChange={() => toggle(c.student.id)} />
                      </td>
                      <td className="p-2">{c.student.name}</td>
                      <td className="p-2">{c.student.admissionNo}</td>
                      <td className="p-2">{c.hasScores ? c.rows.length : <span className="text-amber-700">no scores</span>}</td>
                      <td className="p-2">{c.hasScores ? `${fmt(c.average)}%` : "-"}</td>
                      <td className="p-2">{c.position ? `${ordinal(c.position)} / ${c.classSize}` : "-"}</td>
                      <td className="p-2 text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          <button type="button" className="text-sm font-medium text-blue-700 underline" onClick={() => setPreviewId(previewId === c.student.id ? null : c.student.id)}>
                            {previewId === c.student.id ? "Hide" : "Preview"}
                          </button>
                          <button type="button" className="text-sm font-medium text-amber-700 underline" onClick={() => openEditor(c)}>Edit</button>
                          <button type="button" className="text-sm font-medium text-green-700 underline" onClick={() => setPrintSet([c])}>Print</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visibleCards.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No student matches that search.</p>}
            </div>
          </div>
        )}

        {preview && (
          <>
            <div className="overflow-x-auto pb-4">
              <div className="rc-screen-card">
                <Card card={preview} exams={exams} data={{ ...data, cardEdits }} nextTerm={nextTerm} edit={cardEdits[preview.student.id]} />
              </div>
            </div>
            <div className="rc-screen flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setPrintSet([preview])}>Print this result</Button>
              <Button type="button" variant="outline" onClick={() => openEditor(preview)}>Edit report card</Button>
            </div>
            {editingStudentId === preview.student.id && (
              <div className="rc-screen mt-4 max-w-3xl space-y-4 rounded-xl border bg-white p-4 shadow-sm">
                <div>
                  <h3 className="font-semibold">Edit report card — {preview.student.name}</h3>
                  <p className="text-xs text-muted-foreground">These saved fields apply only to this student and term. Subject marks remain linked to Academic Results.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm sm:col-span-2">
                    <span className="mb-1 block font-medium">Overall remark</span>
                    <textarea rows={2} value={editDraft.overallRemark} onChange={(e) => setEditDraft((v) => ({ ...v, overallRemark: e.target.value }))} className="w-full rounded-md border bg-background p-2" maxLength={500} />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block font-medium">Form teacher&apos;s comment</span>
                    <textarea rows={3} value={editDraft.formTeacherComment} onChange={(e) => setEditDraft((v) => ({ ...v, formTeacherComment: e.target.value }))} className="w-full rounded-md border bg-background p-2" maxLength={500} />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block font-medium">Head teacher&apos;s remark</span>
                    <textarea rows={3} value={editDraft.headTeacherRemark} onChange={(e) => setEditDraft((v) => ({ ...v, headTeacherRemark: e.target.value }))} className="w-full rounded-md border bg-background p-2" maxLength={500} />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block font-medium">Next term begins</span>
                    <input type="text" value={editDraft.nextTerm} onChange={(e) => setEditDraft((v) => ({ ...v, nextTerm: e.target.value }))} className="h-10 w-full rounded-md border bg-background px-3" maxLength={80} />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-sm">
                      <span className="mb-1 block font-medium">Times present</span>
                      <input type="number" min={0} max={400} value={editDraft.present} onChange={(e) => setEditDraft((v) => ({ ...v, present: Number(e.target.value) }))} className="h-10 w-full rounded-md border bg-background px-3" />
                    </label>
                    <label className="text-sm">
                      <span className="mb-1 block font-medium">Times absent</span>
                      <input type="number" min={0} max={400} value={editDraft.absent} onChange={(e) => setEditDraft((v) => ({ ...v, absent: Number(e.target.value) }))} className="h-10 w-full rounded-md border bg-background px-3" />
                    </label>
                  </div>
                </div>
                <div className="space-y-3 rounded-lg border p-3">
                  <h4 className="font-semibold">Student and class details (this report card only)</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {([
                      ["studentName", "Student name", preview.student.name, "text"],
                      ["admissionNo", "Admission number", preview.student.admissionNo, "text"],
                      ["className", "Class displayed", data.className, "text"],
                      ["position", "Position in class", preview.position ?? 0, "number"],
                      ["classSize", "Class size", preview.classSize, "number"],
                      ["average", "Average (%)", preview.average, "number"],
                      ["overallTotal", "Overall total", preview.overallTotal, "number"],
                      ["overallOutOf", "Overall out of", preview.overallOutOf, "number"],
                      ["grade", "Overall grade", preview.grade, "text"],
                      ["schoolName", "School name", data.school.name, "text"],
                      ["schoolAddress", "School address", data.school.address, "text"],
                      ["schoolPhone", "School phone", data.school.phone, "text"],
                      ["schoolMotto", "School motto", data.school.motto, "text"],
                      ["formTeacher", "Form teacher name", data.formTeacher, "text"],
                      ["proprietorName", "Proprietor name", data.school.principal, "text"],
                      ["proprietorDate", "Stamp date", "10/12/2026", "text"],
                      ["schoolDays", "Times school opened", data.schoolDays, "number"],
                      ["photoUrl", "Student photo URL", preview.student.photoUrl ?? "", "text"],
                    ] as const).map(([key, label, fallback, type]) => (
                      <label key={key} className="text-sm">
                        <span className="mb-1 block font-medium">{label}</span>
                        <input type={type} value={String((editDraft.cardOverrides as Record<string, unknown>)[key] ?? fallback)}
                          onChange={(e) => setEditDraft((v) => ({ ...v, cardOverrides: { ...(v.cardOverrides as Record<string, unknown>), [key]: type === "number" ? Number(e.target.value) : e.target.value } }))}
                          className="h-10 w-full rounded-md border bg-background px-3" />
                      </label>
                    ))}
                  </div>
                </div>
                <div className="space-y-3 rounded-lg border p-3">
                  <h4 className="font-semibold">Subject rows (report card only)</h4>
                  <p className="text-xs text-muted-foreground">Change the displayed subject details, totals, percentages, grades and remarks without changing the Academic Results register.</p>
                  {preview.rows.map((row) => {
                    const all = editDraft.cardOverrides as Record<string, unknown>;
                    const subjects = (all.subjects && typeof all.subjects === "object" ? all.subjects : {}) as Record<string, Record<string, unknown>>;
                    const current = subjects[row.subjectId] ?? {};
                    const fields = [
                      ["subjectName", "Subject", row.subjectName, "text"],
                      ["total", "Total score", row.total, "number"],
                      ["outOf", "Out of", row.outOf, "number"],
                      ["pct", "Percentage", row.pct, "number"],
                      ["grade", "Grade", row.grade, "text"],
                      ["classAvg", "Class average", row.classAvg, "number"],
                      ["remark", "Remark", row.remark, "text"],
                    ] as const;
                    return <div key={row.subjectId} className="rounded-md bg-muted/40 p-3">
                      <p className="mb-2 text-sm font-semibold">{row.subjectName}</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {fields.map(([key, label, fallback, type]) => (
                          <label key={key} className="text-xs">
                            <span className="mb-1 block font-medium">{label}</span>
                            <input type={type} value={String(current[key] ?? fallback)}
                              onChange={(e) => setEditDraft((v) => {
                                const root = v.cardOverrides as Record<string, unknown>;
                                const oldSubjects = (root.subjects && typeof root.subjects === "object" ? root.subjects : {}) as Record<string, Record<string, unknown>>;
                                return { ...v, cardOverrides: { ...root, subjects: { ...oldSubjects, [row.subjectId]: { ...(oldSubjects[row.subjectId] ?? {}), [key]: type === "number" ? Number(e.target.value) : e.target.value } } } };
                              })}
                              className="h-9 w-full rounded-md border bg-background px-2" />
                          </label>
                        ))}
                      </div>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {exams.filter((exam) => exam.weight > 0).map((exam) => {
                          const examScores = (current.examScores && typeof current.examScores === "object" ? current.examScores : {}) as Record<string, { score?: number; max?: number }>;
                          const raw = examScores[exam.id] ?? row.rawCells[exam.id];
                          return <div key={exam.id} className="grid grid-cols-2 gap-2 rounded border p-2">
                            <span className="col-span-2 text-xs font-semibold">{exam.name}</span>
                            <label className="text-xs">Score
                              <input type="number" value={raw?.score ?? ""} onChange={(e) => setEditDraft((v) => {
                                const root = v.cardOverrides as Record<string, unknown>;
                                const oldSubjects = (root.subjects && typeof root.subjects === "object" ? root.subjects : {}) as Record<string, Record<string, unknown>>;
                                const subject = oldSubjects[row.subjectId] ?? {};
                                const oldScores = (subject.examScores && typeof subject.examScores === "object" ? subject.examScores : {}) as Record<string, { score?: number; max?: number }>;
                                return { ...v, cardOverrides: { ...root, subjects: { ...oldSubjects, [row.subjectId]: { ...subject, examScores: { ...oldScores, [exam.id]: { ...(oldScores[exam.id] ?? raw ?? {}), score: Number(e.target.value) } } } } } };
                              })} className="mt-1 h-9 w-full rounded-md border bg-background px-2" />
                            </label>
                            <label className="text-xs">Maximum
                              <input type="number" value={raw?.max ?? ""} onChange={(e) => setEditDraft((v) => {
                                const root = v.cardOverrides as Record<string, unknown>;
                                const oldSubjects = (root.subjects && typeof root.subjects === "object" ? root.subjects : {}) as Record<string, Record<string, unknown>>;
                                const subject = oldSubjects[row.subjectId] ?? {};
                                const oldScores = (subject.examScores && typeof subject.examScores === "object" ? subject.examScores : {}) as Record<string, { score?: number; max?: number }>;
                                return { ...v, cardOverrides: { ...root, subjects: { ...oldSubjects, [row.subjectId]: { ...subject, examScores: { ...oldScores, [exam.id]: { ...(oldScores[exam.id] ?? raw ?? {}), max: Number(e.target.value) } } } } } };
                              })} className="mt-1 h-9 w-full rounded-md border bg-background px-2" />
                            </label>
                          </div>;
                        })}
                      </div>
                    </div>;
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" onClick={saveEdit} disabled={editBusy}>{editBusy ? "Saving..." : "Save report card"}</Button>
                  <Button type="button" variant="outline" onClick={() => { setEditingStudentId(null); setEditMessage(""); }}>Cancel</Button>
                  {editMessage && <p className="text-sm text-muted-foreground">{editMessage}</p>}
                </div>
              </div>
            )}
          </>
        )}
        {cards.length === 0 && data.classId && (
          <p className="text-sm text-muted-foreground">There are no active students in this class.</p>
        )}
      </div>

      <div className="rc-print-root">
        {(printSet ?? []).map((c) => (
          <Card key={c.student.id} card={c} exams={exams} data={{ ...data, cardEdits }} nextTerm={nextTerm} edit={cardEdits[c.student.id]} />
        ))}
      </div>
    </>
  );
}


/**
 * One continuous school-wide workspace. The outer filter changes the term and
 * attendance window for every class; each class keeps its own review,
 * publication, parent-notification and printing controls.
 */
export function ReportCardsClient({ data }: { data: ReportCardData[] }) {
  const first = data[0];
  if (!first) {
    return <p className="rounded-lg border p-5 text-sm text-muted-foreground">No classes have been created yet.</p>;
  }

  return (
    <div className="rc-workspace space-y-7">
      <form method="get" className="grid max-w-4xl gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Term for all classes</span>
          <select name="termId" defaultValue={first.term?.id ?? ""} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
            {first.terms.map((term) => (
              <option key={term.id} value={term.id}>{term.name} - {term.sessionName}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Attendance counted from</span>
          <input type="date" name="from" defaultValue={first.from} className="h-10 w-full rounded-md border bg-background px-3 text-sm" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Attendance counted to</span>
          <input type="date" name="to" defaultValue={first.to} className="h-10 w-full rounded-md border bg-background px-3 text-sm" />
        </label>
        <p className="text-xs text-muted-foreground sm:col-span-3">
          All classes below use this same term and attendance period. Scroll down from Creche to SS3; you do not need to open or close individual classes.
        </p>
        <div className="sm:col-span-3">
          <Button type="submit">Apply to all classes</Button>
        </div>
      </form>

      {data.map((classData, index) => (
        <section key={classData.classId || index} className="space-y-4 border-b pb-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-l-4 border-amber-500 pl-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight">{classData.className || "Unassigned class"}</h2>
              <p className="text-xs text-muted-foreground">
                {classData.students.length} students · {classData.students.filter((student) => Object.keys(student.scores).length > 0).length} with recorded scores
              </p>
            </div>
            <span className="rounded-full border px-3 py-1 text-xs font-medium">{index + 1} of {data.length} classes</span>
          </div>
          <ReportCardsClassClient data={classData} hideFilters />
        </section>
      ))}
    </div>
  );
}

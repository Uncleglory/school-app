
"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  getExamSummaryForClass,
  getPrintablePaper,
  getPrintablePapersBatch,
} from "@/server/actions/exam-print";
import { Button } from "@/components/ui/button";
import { illustrate, illustrateTheory } from "@/lib/exam-pictures";
import { OptionLabel, QuestionPicture } from "@/components/exams/question-picture";
import { Label } from "@/components/ui/label";
import {
  Printer,
  Loader2,
  ArrowLeft,
  CheckSquare,
  Square,
} from "lucide-react";

type Summary = Awaited<ReturnType<typeof getExamSummaryForClass>>;
type Paper = Awaited<ReturnType<typeof getPrintablePaper>>;

const SELECT =
  "flex h-12 w-full rounded-lg border-2 border-gold/40 bg-white px-4 text-base font-semibold text-navy shadow-sm focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30";

function paperKey(examId: string, subjectId: string) {
  return `${examId}::${subjectId}`;
}

const KID_COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"];

/** Fun picture strip for lower-class papers, chosen from the subject name. */
function subjectPictures(name: string) {
  const n = name.toLowerCase();
  const map: [RegExp, string][] = [
    [/math|number|numeracy|arithmetic/, "🔢➕🧮"],
    [/english|phonics|literacy|letter|language|verbal|reading|writing/, "🔤📖✏️"],
    [/science|nature|environment/, "🔬🌱🐞"],
    [/social|citizen|civic|culture|history/, "🏠🇳🇬👨‍👩‍👧"],
    [/health|hygiene|physical/, "🍎🧼🏃"],
    [/art|craft|drawing|colour|color/, "🎨🖍️✂️"],
    [/music|rhythm|song/, "🎵🥁🎶"],
    [/bible|christian|crk|islamic|irk|religio/, "🙏📖⭐"],
    [/computer|digital|ict/, "💻🖱️⌨️"],
    [/yoruba|igbo|hausa/, "🗣️📚🌍"],
    [/practical|vocational|life/, "🧵🍳🛠️"],
  ];
  for (const [re, pics] of map) if (re.test(n)) return pics;
  return "⭐🌈📚";
}





function PaperBody({
  paper,
  large,
}: {
  paper: Paper;
  large: boolean;
}) {

  return (
    <div
      className={large ? "gs-kids text-base leading-relaxed" : "text-sm"}
      style={{
        fontFamily: large
          ? '"Comic Sans MS", "Chalkboard SE", "Trebuchet MS", sans-serif'
          : '"Times New Roman", Times, serif',
      }}
    >
      <div className="mb-6 border-b border-black/20 pb-4 text-center">
        {large && (
          <div
            style={{
              height: 10,
              borderRadius: 6,
              marginBottom: 10,
              background:
                "linear-gradient(90deg,#ef4444,#f59e0b,#eab308,#22c55e,#3b82f6,#a855f7)",
            }}
          />
        )}
        <h1
          className={large ? "text-2xl font-black tracking-wide" : "text-xl font-black tracking-wide"}
          style={large ? { color: "#1e3a8a" } : undefined}
        >
          GLORY SCHOOLS
        </h1>
        <p className={`gs-school-address mt-1 ${large ? "text-xs" : "text-[10px]"}`}>
          Oba Olaosebikan Street, Okuku, Osun State, Nigeria
        </p>

        <p className={`gs-exam-meta mt-2 font-bold uppercase tracking-wide ${large ? "text-sm" : "text-xs"}`}>
          {paper.exam.name}
          {paper.exam.term ? ` · ${paper.exam.term}` : ""} · {paper.exam.year}
        </p>

        <p
          className={`gs-exam-subject mt-2 font-bold ${
            large ? "text-lg" : "text-base"
          }`}
          style={
            large
              ? {
                  display: "inline-block",
                  background: "#fef3c7",
                  border: "2px solid #f59e0b",
                  color: "#92400e",
                  borderRadius: 999,
                  padding: "4px 18px",
                }
              : undefined
          }
        >
          {paper.subject.name}
          {paper.subject.code ? ` (${paper.subject.code})` : ""} —{" "}
          {paper.className}
        </p>

        {large && (
          <p className="gs-pics mt-2" style={{ fontSize: 28, letterSpacing: 8 }}>
            {subjectPictures(paper.subject.name)}
          </p>
        )}

        <p className={`mt-1 text-gray-600 ${large ? "text-sm" : "text-xs"}`}>
          {paper.objective.length > 0 && (
            <span>{paper.objective.length} objective</span>
          )}
          {paper.objective.length > 0 && paper.theory.length > 0 && " · "}
          {paper.theory.length > 0 && (
            <span>{paper.theory.length} theory</span>
          )}
          {" · Total marks: "}
          {paper.totalMarks}
        </p>

        <p
          className={`gs-exam-pupil mt-4 text-left ${
            large ? "text-sm" : "text-xs"
          }`}
        >
          Name: ________________________________
          &nbsp;&nbsp; Class: ______________
          &nbsp;&nbsp; Date: ____________
        </p>
      </div>

      {paper.objective.length > 0 && (
        <section className="mb-8">
          <h2
            className={`gs-section mb-4 font-bold uppercase tracking-wide ${
              large ? "text-base" : "text-sm"
            }`}
            style={
              large
                ? { background: "#dbeafe", color: "#1d4ed8", borderRadius: 10, padding: "6px 14px", borderBottom: "none" }
                : undefined
            }
          >
            Section A — Objective
            {large ? " (Choose the correct answer)" : ""}
          </h2>

          <div className={large ? "space-y-5" : "space-y-3"}>
            {paper.objective.map((q) => {
              const v = illustrate({
                className: paper.className,
                text: q.questionText,
                options: [q.optionA, q.optionB, q.optionC, q.optionD],
              });
              return (
              <div key={`obj-${q.number}`} className="gs-q">
                <p
                  className={`gs-q-text font-semibold ${
                    large ? "text-base" : "text-sm"
                  }`}
                >
                  {q.number}. {v.text}{" "}
                  <span className="font-normal text-gray-500">
                    ({q.marks} mark{q.marks === 1 ? "" : "s"})
                  </span>
                </p>
                {q.questionImageUrl && (
                  <img src={q.questionImageUrl} alt={`Picture for question ${q.number}`} className="my-2 max-h-48 max-w-full rounded-md object-contain print:max-h-40" />
                )}

                {v.picture && (
                  <div className="gs-pic">
                    <QuestionPicture picture={v.picture} scale={large ? 1 : 0.85} />
                  </div>
                )}

                <div className="gs-opts">
                  {q.optionA && (
                    <span className="gs-opt">A. <OptionLabel text={q.optionA} lower={v.lower} /></span>
                  )}

                  {q.optionB && (
                    <span className="gs-opt">B. <OptionLabel text={q.optionB} lower={v.lower} /></span>
                  )}

                  {q.optionC && (
                    <span className="gs-opt">C. <OptionLabel text={q.optionC} lower={v.lower} /></span>
                  )}

                  {q.optionD && (
                    <span className="gs-opt">D. <OptionLabel text={q.optionD} lower={v.lower} /></span>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </section>
      )}

      {paper.theory.length > 0 && (
        <section>
          <h2
            className={`gs-section mb-4 font-bold uppercase tracking-wide ${
              large ? "text-base" : "text-sm"
            }`}
            style={
              large
                ? { background: "#fce7f3", color: "#be185d", borderRadius: 10, padding: "6px 14px", borderBottom: "none" }
                : undefined
            }
          >
            Section B — Theory
            {large ? " (Answer in the spaces)" : ""}
          </h2>

          <div className={large ? "space-y-7" : "space-y-4"}>
            {paper.theory.map((q) => {
              const v = illustrateTheory({ className: paper.className, text: q.questionText });
              return (
              <div key={`th-${q.number}`} className="gs-q">
                <p
                  className={`gs-q-text font-semibold ${
                    large ? "text-base" : "text-sm"
                  }`}
                >
                  {q.number}. {v.text}{" "}
                  <span className="font-normal text-gray-500">
                    ({q.marks} mark{q.marks === 1 ? "" : "s"})
                  </span>
                </p>
                {q.questionImageUrl && (
                  <img src={q.questionImageUrl} alt={`Picture for theory question ${q.number}`} className="my-2 max-h-48 max-w-full rounded-md object-contain print:max-h-40" />
                )}

                {v.picture && (
                  <div className="gs-pic">
                    <QuestionPicture picture={v.picture} scale={large ? 1 : 0.85} />
                  </div>
                )}

                <div className="gs-lines mt-3">
                  {Array.from({ length: large ? 4 : 2 }).map((_, i) => (
                    <div
                      key={i}
                      className={`gs-line border-b border-gray-400 ${
                        large ? "mb-2 h-7" : "mb-1 h-5"
                      }`}
                      style={
                        large
                          ? { borderBottomStyle: "dashed", borderColor: KID_COLORS[i % KID_COLORS.length] }
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>
              );
            })}
          </div>
        </section>
      )}

      <p className="gs-footer mt-10 text-center text-xs text-gray-500">
        {large ? "🌟 Well done! 🌟 " : ""}End of paper — Glory Schools 360
      </p>
    </div>
  );
}

/** Detect lower classes requiring larger print. */
function isLowerClass(name: string) {
  const n = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[._\/\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/\b(creche|crech|kreche|kretch|kretsch|creeche)\b/.test(n)) {
    return true;
  }

  if (/\bk\s*g\s*(1|2|3|one|two|three)\b/.test(n)) {
    return true;
  }

  if (/\bkg\s*(1|2|3|one|two|three)\b/.test(n)) {
    return true;
  }

  if (/\b(nursery|nurs|ns)\s*(1|2|3|one|two|three)?\b/.test(n)) {
    return true;
  }

  if (
    /\b(prep|play\s*group|pre\s*nursery|pre\s*school|reception|toddler)\b/.test(
      n
    )
  ) {
    return true;
  }

  return false;
}

const PRINT_ID = "gs-exam-print-root";

function printExamPaper(el: HTMLElement | null, large: boolean) {
  if (!el) return;

  document.getElementById(PRINT_ID)?.remove();
  document.getElementById("gs-exam-print-style")?.remove();

  const style = document.createElement("style");
  style.id = "gs-exam-print-style";

  // Print font sizes are in points (pt), like Microsoft Word.
  const base = large ? 14 : 12;
  const title = large ? 22 : 18;
  const q = large ? 16 : 12;
  const opt = large ? 14 : 11;

  style.textContent = `
@media screen {
  #${PRINT_ID} {
    display: none !important;
  }
}

@media print {
  @page {
    size: A4 portrait;
    margin: ${large ? "14mm" : "10mm 12mm"};
  }

  body > *:not(#${PRINT_ID}) {
    display: none !important;
  }

  html, body {
    background: #fff !important;
    height: auto !important;
    overflow: visible !important;
  }

  #${PRINT_ID} {
    display: block !important;
    color: #000 !important;
    background: #fff !important;
    font-family: "Times New Roman", Times, serif;
    font-size: ${base}pt;
    line-height: ${large ? 1.45 : 1.35};
  }

  #${PRINT_ID} h1 {
    font-size: ${title}pt;
    margin: 0 0 3px;
    font-weight: 700;
  }

  #${PRINT_ID} .gs-exam-meta {
    font-size: ${large ? 14 : 10}pt;
    margin: 1px 0;
  }

  #${PRINT_ID} .gs-exam-subject {
    font-size: ${large ? 18 : 13}pt;
    font-weight: 700;
    margin: 6px 0 3px;
  }

  #${PRINT_ID} .gs-exam-pupil {
    font-size: ${large ? 14 : 10}pt;
    margin-top: 8px;
  }

  #${PRINT_ID} .gs-section {
    font-size: ${large ? 15 : 11}pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin: ${large ? 18 : 10}px 0 ${large ? 10 : 6}px;
    border-bottom: 1px solid #333;
    padding-bottom: 2px;
  }

  #${PRINT_ID} .gs-q {
    font-size: ${q}pt;
    margin: 0 0 ${large ? 14 : 7}px;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  #${PRINT_ID} .gs-counting-visual {
    display: flex !important;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 7px 0 4px 28px;
    padding: 8px 12px;
    border: 1.5px solid #f2c14e;
    border-radius: 10px;
    background: #fff8dc !important;
    font-size: 25pt;
    line-height: 1.35;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  #${PRINT_ID} .gs-counter-groups { gap: 12px; }
  #${PRINT_ID} .gs-counter-groups > span { display: inline-flex; gap: 3px; }
  #${PRINT_ID} .gs-counter-groups strong { font-size: 18pt; }


  #${PRINT_ID} .gs-picture-math {
    display: flex !important;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
    width: fit-content;
    max-width: 100%;
    margin: 8px 0 8px 28px;
    padding: 8px 12px;
    border: 1.5px solid #e7b93e;
    border-radius: 12px;
    background: #fff8df !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  #${PRINT_ID} .gs-object-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 3px; }
  #${PRINT_ID} .gs-crossed-object { position: relative; opacity: .72; }
  #${PRINT_ID} .gs-picture-operator, #${PRINT_ID} .gs-picture-equals { font-size: 20pt; font-weight: 800; color: #1e3a8a; }
  #${PRINT_ID} .gs-picture-groups { display: flex; flex-wrap: wrap; gap: 10px; }
  #${PRINT_ID} .gs-picture-group { display: inline-flex; border: 1px dashed #d69e22; border-radius: 8px; padding: 3px; }
  #${PRINT_ID} .gs-opt { display: inline-flex !important; align-items: center; gap: 4px; }

  #${PRINT_ID} .gs-q-text {
    font-size: ${q}pt !important;
    font-weight: 600;
    margin-bottom: ${large ? 4 : 2}px;
  }

  /* Drawn pictures keep their colours on paper. */
  #${PRINT_ID} .gs-pic {
    margin: ${large ? 8 : 5}px 0 ${large ? 8 : 5}px 8px;
  }

  #${PRINT_ID} svg {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* Keep A, B, C and D on one horizontal line where space permits. */
  #${PRINT_ID} .gs-opts {
    display: flex !important;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    justify-content: flex-start !important;
    align-items: baseline;
    gap: ${large ? 12 : 10}px;
    width: 100%;
    margin: ${large ? "4px 0 0 8px" : "3px 0 0 8px"};
    padding: 0;
  }

  #${PRINT_ID} .gs-opt {
    display: inline-block !important;
    flex: 0 1 auto;
    font-size: ${opt}pt !important;
    margin: 0 !important;
    line-height: 1.3;
    white-space: nowrap;
  }

  #${PRINT_ID} .gs-lines {
    margin-top: ${large ? 8 : 4}px;
  }

  #${PRINT_ID} .gs-line {
    border-bottom: 1px solid #999;
    height: ${large ? 28 : 18}px;
    margin-bottom: ${large ? 4 : 2}px;
  }

  #${PRINT_ID} .gs-footer {
    text-align: center;
    font-size: 10pt;
    color: #555;
    margin-top: 16px;
  }

  ${
    large
      ? `
  #${PRINT_ID}, #${PRINT_ID} * {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  #${PRINT_ID} .gs-pics {
    font-size: 26pt;
    letter-spacing: 8px;
    margin: 4px 0;
  }
  #${PRINT_ID} .gs-kids {
    font-family: "Comic Sans MS", "Chalkboard SE", "Trebuchet MS", Arial, sans-serif;
  }
  #${PRINT_ID} .gs-section {
    border-bottom: none;
    padding: 6px 14px;
  }
  #${PRINT_ID} .gs-opts {
    flex-wrap: wrap !important;
    gap: 8px 18px;
  }
  #${PRINT_ID} .gs-opt {
    white-space: normal;
  }
  #${PRINT_ID} .gs-line {
    border-bottom-style: dashed;
  }
`
      : ""
  }

  #${PRINT_ID} .gs-paper-break {
    page-break-after: always;
    break-after: page;
  }

  #${PRINT_ID} .gs-paper-break:last-child {
    page-break-after: auto;
    break-after: auto;
  }
}
`;

  document.head.appendChild(style);

  const root = document.createElement("div");
  root.id = PRINT_ID;

  const clone = el.cloneNode(true) as HTMLElement;

  clone
    .querySelectorAll("button, input, select, textarea, .no-print")
    .forEach((n) => n.remove());

  root.appendChild(clone);
  document.body.appendChild(root);

  const cleanup = () => {
    root.remove();
    style.remove();
    window.removeEventListener("afterprint", cleanup);
  };

  window.addEventListener("afterprint", cleanup);
  window.print();
}

export function ExamPrintClient({
  classes,
  initialClassId = "",
  initialExamId = "",
  initialSubjectId = "",
}: {
  classes: { id: string; name: string }[];
  initialClassId?: string;
  initialExamId?: string;
  initialSubjectId?: string;
}) {
  const [classId, setClassId] = useState(initialClassId);

  const [summary, setSummary] = useState<Summary | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [batchPapers, setBatchPapers] = useState<Paper[] | null>(null);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");

  const [isPending, startTransition] = useTransition();

  const printRef = useRef<HTMLDivElement>(null);
  const batchRef = useRef<HTMLDivElement>(null);

  const allPaperKeys = useMemo(() => {
    if (!summary) {
      return [] as {
        key: string;
        examId: string;
        subjectId: string;
      }[];
    }

    const list: {
      key: string;
      examId: string;
      subjectId: string;
    }[] = [];

    for (const exam of summary.exams) {
      for (const p of exam.papers) {
        list.push({
          key: paperKey(exam.examId, p.subjectId),
          examId: exam.examId,
          subjectId: p.subjectId,
        });
      }
    }

    return list;
  }, [summary]);

  function loadSummary(nextClass: string) {
    setClassId(nextClass);
    setSummary(null);
    setPaper(null);
    setBatchPapers(null);
    setSelected(new Set());
    setMessage("");

    if (!nextClass) return;

    startTransition(async () => {
      try {
        const data = await getExamSummaryForClass(nextClass);

        setSummary(data);

        const keys = new Set<string>();

        for (const exam of data.exams) {
          for (const p of exam.papers) {
            keys.add(paperKey(exam.examId, p.subjectId));
          }
        }

        setSelected(keys);

        if (data.exams.length === 0) {
          setMessage("No exam papers are ready for this class yet.");
        }
      } catch (err) {
        setMessage(
          err instanceof Error ? err.message : "Could not load papers."
        );
      }
    });
  }

  function loadPaper(examId: string, subjectId: string) {
    if (!classId || !examId || !subjectId) return;

    setPaper(null);
    setBatchPapers(null);
    setMessage("");

    startTransition(async () => {
      try {
        const data = await getPrintablePaper(
          examId,
          classId,
          subjectId
        );

        setPaper(data);
      } catch (err) {
        setMessage(
          err instanceof Error ? err.message : "Could not load paper."
        );
      }
    });
  }

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);

      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }

      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(allPaperKeys.map((p) => p.key)));
  }

  function selectNone() {
    setSelected(new Set());
  }

  function runBatchPrint(keys: Set<string>) {
    if (!classId || keys.size === 0) {
      setMessage("Select at least one paper to print.");
      return;
    }

    const papers = allPaperKeys
      .filter((p) => keys.has(p.key))
      .map((p) => ({
        examId: p.examId,
        subjectId: p.subjectId,
      }));

    setPaper(null);
    setMessage("");

    startTransition(async () => {
      try {
        const data = await getPrintablePapersBatch(classId, papers);

        setBatchPapers(data);

        requestAnimationFrame(() => {
          setTimeout(() => {
            const large = data.some((p) =>
              isLowerClass(p.className)
            );

            printExamPaper(batchRef.current, large);
          }, 150);
        });
      } catch (err) {
        setMessage(
          err instanceof Error
            ? err.message
            : "Could not prepare batch print."
        );
      }
    });
  }

  useEffect(() => {
    if (initialClassId) {
      loadSummary(initialClassId);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (summary && initialExamId && initialSubjectId) {
      loadPaper(initialExamId, initialSubjectId);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  const large = paper ? isLowerClass(paper.className) : false;

  const selectedCount = selected.size;
  const totalCount = allPaperKeys.length;

  function handlePrintOne() {
    if (!paper || !printRef.current) return;

    printExamPaper(printRef.current, large);
  }

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#071b3a] via-[#102f59] to-[#17456b] p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full border-[24px] border-white/5" />
        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">Glory Schools · Assessment Centre</p>
            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Examination Papers & Printing</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">Select a class, review ready subject papers, and print one paper or a complete class batch. Lower-class papers retain their larger print layout.</p>
          </div>
          <div className="grid min-w-[220px] grid-cols-2 gap-2">
            <div className="rounded-xl border border-white/15 bg-white/10 p-3">
              <p className="text-xs text-blue-100">Ready papers</p>
              <p className="mt-1 text-2xl font-black tabular-nums">{totalCount}</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-3">
              <p className="text-xs text-blue-100">Selected</p>
              <p className="mt-1 text-2xl font-black tabular-nums">{selectedCount}</p>
            </div>
          </div>
        </div>
      </section>
      <div className="gold-card rounded-xl border border-gold/25 bg-white p-5 shadow-sm sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
          <div className="space-y-2">
            <Label className="text-base font-bold text-navy">
              Choose class
            </Label>

            <select
              value={classId}
              onChange={(e) => loadSummary(e.target.value)}
              className={SELECT}
            >
              <option value="">Select a class…</option>

              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <p className="text-sm leading-6 text-muted-foreground">
            Tick the papers you want, or use{" "}
            <strong>Print all</strong> at the bottom to print every
            ready paper for this class in one batch.
          </p>
        </div>
      </div>

      {message && (
        <p className="rounded-lg border border-gold/30 bg-secondary px-4 py-3 text-base font-medium text-navy">
          {message}
        </p>
      )}

      {isPending && !paper && !batchPapers && (
        <p className="flex items-center gap-2 text-base font-medium text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-gold" />
          Loading…
        </p>
      )}

      {summary && summary.exams.length > 0 && !paper && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-navy sm:text-2xl">
              Ready papers for {summary.className}
            </h2>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-10 border-2 border-navy/20 text-sm font-bold text-navy"
                onClick={selectAll}
              >
                <CheckSquare className="mr-1.5 h-4 w-4 text-gold" />
                Select all
              </Button>

              <Button
                type="button"
                variant="outline"
                className="h-10 border-2 border-navy/20 text-sm font-bold text-navy"
                onClick={selectNone}
              >
                <Square className="mr-1.5 h-4 w-4" />
                Clear
              </Button>
            </div>
          </div>

          {summary.exams.map((exam) => (
            <div
              key={exam.examId}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="border-b border-white/10 bg-gradient-to-r from-[#0b2142] to-[#17456b] px-5 py-4 text-white">
                <h3 className="text-lg font-bold">
                  {exam.examName}
                </h3>

                <p className="mt-0.5 text-sm font-medium text-gold-soft">
                  {exam.year}
                  {exam.term ? ` · ${exam.term}` : ""}
                </p>
              </div>

              <div className="divide-y divide-gold/15">
                {exam.papers.map((p) => {
                  const key = paperKey(exam.examId, p.subjectId);
                  const checked = selected.has(key);

                  return (
                    <div
                      key={p.subjectId}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-secondary/50"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(key)}
                          className="mt-1.5 h-5 w-5 accent-[var(--color-gold)]"
                        />

                        <span>
                          <span className="block text-lg font-bold text-navy">
                            {p.subjectName}
                          </span>

                          <span className="mt-0.5 block text-sm font-semibold text-muted-foreground">
                            {p.objective} objective · {p.theory} theory ·{" "}
                            {p.totalMarks} marks
                          </span>
                        </span>
                      </label>

                      <Button
                        className="h-11 border-2 border-gold/50 bg-white px-4 text-base font-bold text-navy hover:bg-secondary"
                        variant="outline"
                        onClick={() =>
                          loadPaper(exam.examId, p.subjectId)
                        }
                        disabled={isPending}
                      >
                        <Printer className="mr-2 h-5 w-5 text-gold" />
                        Preview
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="sticky bottom-3 z-10 rounded-xl border border-amber-300 bg-[#0b2142] p-4 text-white shadow-xl sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-display text-lg font-bold text-amber-300">
                  Batch print
                </p>

                <p className="mt-1 text-sm font-medium text-white/80">
                  {selectedCount} of {totalCount} paper
                  {totalCount === 1 ? "" : "s"} selected
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  className="h-12 bg-gold px-6 text-base font-bold text-navy hover:bg-gold/90"
                  disabled={isPending || selectedCount === 0}
                  onClick={() => runBatchPrint(selected)}
                >
                  <Printer className="mr-2 h-5 w-5" />
                  Print selected ({selectedCount})
                </Button>

                <Button
                  type="button"
                  className="h-12 border-2 border-gold bg-transparent px-6 text-base font-bold text-gold hover:bg-gold/15"
                  disabled={isPending || totalCount === 0}
                  onClick={() => {
                    const all = new Set(
                      allPaperKeys.map((p) => p.key)
                    );

                    setSelected(all);
                    runBatchPrint(all);
                  }}
                >
                  <Printer className="mr-2 h-5 w-5" />
                  Print all
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {paper && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <Button
              variant="outline"
              className="h-11 border-2 border-navy/20 text-base font-bold text-navy"
              onClick={() => setPaper(null)}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to list
            </Button>

            <div className="flex flex-wrap items-center gap-3">
              {large && (
                <span className="rounded-full bg-gold/25 px-3 py-1.5 text-sm font-bold text-navy">
                  Large print for {paper.className}
                </span>
              )}

              <Button
                className="h-11 bg-gold px-6 text-base font-bold text-navy hover:bg-gold/90"
                onClick={handlePrintOne}
              >
                <Printer className="mr-2 h-5 w-5" />
                Print this paper
              </Button>
            </div>
          </div>

          <div
            ref={printRef}
            className="rounded-xl border-2 border-gold/30 bg-white p-6 text-black shadow-sm"
          >
            <PaperBody paper={paper} large={large} />
          </div>
        </div>
      )}

      {batchPapers && batchPapers.length > 0 && (
        <div className="sr-only" aria-hidden>
          <div ref={batchRef}>
            {batchPapers.map((p, i) => (
              <div
                key={`${p.exam.id}-${p.subject.id}-${i}`}
                className="gs-paper-break"
              >
                <PaperBody
                  paper={p}
                  large={isLowerClass(p.className)}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

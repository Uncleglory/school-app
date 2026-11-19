
"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  getExamSummaryForClass,
  getPrintablePaper,
  getPrintablePapersBatch,
} from "@/server/actions/exam-print";
import { Button } from "@/components/ui/button";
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

function QNum({ n, large }: { n: number; large: boolean }) {
  if (!large) return <>{n}. </>;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "1.7em",
        height: "1.7em",
        borderRadius: "50%",
        background: KID_COLORS[(n - 1) % KID_COLORS.length],
        color: "#fff",
        fontWeight: 700,
        fontSize: "0.85em",
        marginRight: 8,
      }}
    >
      {n}
    </span>
  );
}

type PictureKind = "apple" | "orange" | "fish" | "ball" | "banana" | "egg" | "book" | "pencil" | "star";

function pictureKindFrom(text: string): PictureKind {
  const value = text.toLowerCase();
  if (/fish|fishes/.test(value)) return "fish";
  if (/orange|oranges/.test(value)) return "orange";
  if (/banana|bananas/.test(value)) return "banana";
  if (/egg|eggs/.test(value)) return "egg";
  if (/book|books/.test(value)) return "book";
  if (/pencil|pencils/.test(value)) return "pencil";
  if (/ball|balls/.test(value)) return "ball";
  if (/star|stars/.test(value)) return "star";
  return "apple";
}

function ObjectPicture({ kind, size = 42 }: { kind: PictureKind; size?: number }) {
  const common = { stroke: "#754c24", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={kind} style={{ flex: "0 0 auto", overflow: "visible" }}>
      {kind === "apple" && <><path d="M24 13c-5-6-13-2-14 7-2 12 5 22 14 22s16-10 14-22c-1-9-9-13-14-7Z" fill="#ef4444" {...common}/><path d="M24 14c-1-5 1-8 4-10" fill="none" stroke="#6b4423" strokeWidth="3"/><path d="M27 7c5-5 10-2 10-2-1 5-5 8-10 7" fill="#22c55e" stroke="#166534" strokeWidth="1.5"/><path d="M15 22c1-4 3-5 5-6" fill="none" stroke="#fecaca" strokeWidth="2"/></>}
      {kind === "orange" && <><circle cx="24" cy="25" r="17" fill="#fb923c" {...common}/><path d="M24 8c-1-4 2-6 5-6" fill="none" stroke="#6b4423" strokeWidth="2.5"/><path d="M27 6c5-4 9-1 9-1-2 4-6 6-10 5" fill="#22c55e" stroke="#166534" strokeWidth="1.5"/><path d="M13 21c2-6 6-9 10-10" fill="none" stroke="#fed7aa" strokeWidth="2"/></>}
      {kind === "fish" && <><path d="M5 24c8-12 24-15 33-2l7-8v20l-7-8C29 39 13 36 5 24Z" fill="#38bdf8" {...common}/><circle cx="16" cy="21" r="2" fill="#172554"/><path d="M25 15c-2 6-2 12 0 18" fill="none" stroke="#0e7490" strokeWidth="1.5"/><path d="M8 24h4" stroke="#fff" strokeWidth="2"/></>}
      {kind === "ball" && <><circle cx="24" cy="24" r="18" fill="#facc15" {...common}/><path d="M7 20c10 2 20 8 25 20M17 7c4 9 6 21 3 35M7 29c11-5 23-8 34-5" fill="none" stroke="#2563eb" strokeWidth="3"/></>}
      {kind === "banana" && <><path d="M8 10c8 20 19 27 31 19-5 13-19 15-29 5C3 27 4 17 8 10Z" fill="#facc15" {...common}/><path d="M8 10 5 7M39 29l4 1" stroke="#654321" strokeWidth="3" strokeLinecap="round"/><path d="M12 15c7 14 16 19 25 15" fill="none" stroke="#fef08a" strokeWidth="2"/></>}
      {kind === "egg" && <><ellipse cx="24" cy="25" rx="14" ry="19" fill="#fff7ed" stroke="#a16207" strokeWidth="1.8"/><path d="M17 17c3-5 8-7 12-5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/></>}
      {kind === "book" && <><path d="M5 10c8-3 14-1 19 3v28c-6-4-12-5-19-2Z" fill="#60a5fa" {...common}/><path d="M43 10c-8-3-14-1-19 3v28c6-4 12-5 19-2Z" fill="#fca5a5" {...common}/><path d="M24 13v28M10 17c4-1 7 0 10 2M28 19c4-2 7-3 11-2" stroke="#fff" strokeWidth="1.5" fill="none"/></>}
      {kind === "pencil" && <><path d="m13 36 4-9L34 10l7 7-17 17-9 4Z" fill="#facc15" {...common}/><path d="m34 10 4-4 7 7-4 4" fill="#fda4af" {...common}/><path d="m13 36-2 5 7-2" fill="#d6d3d1" {...common}/><path d="m18 28 7 7" stroke="#fff" strokeWidth="2"/></>}
      {kind === "star" && <><path d="m24 4 6 13 14 2-10 10 3 14-13-7-13 7 3-14L4 19l14-2Z" fill="#facc15" stroke="#a16207" strokeWidth="1.8" strokeLinejoin="round"/><circle cx="20" cy="22" r="1.5" fill="#fff"/></>}
    </svg>
  );
}

function Opt({ letter, text, illustrated }: { letter: string; text: string; illustrated: boolean }) {
  const hasObject = /apple|orange|fish|banana|egg|book|pencil|ball|star/i.test(text);
  return (
    <span className="gs-opt">
      {letter}. {illustrated && hasObject && <ObjectPicture kind={pictureKindFrom(text)} size={25} />}
      {text}
    </span>
  );
}

function numberValue(value: string): number {
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  return words[value.toLowerCase()] ?? 0;
}

function QuestionPrompt({ text, illustrated }: { text: string; illustrated: boolean }) {
  const emojiPattern = /\p{Extended_Pictographic}\uFE0F?/gu;
  const cleanText = text.replace(emojiPattern, "").replace(/\s{2,}/g, " ").trim();
  const arithmetic = illustrated
    ? cleanText.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s*(\+|plus|−|minus|×|times|\*|x)\s*(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\b/i)
    : null;
  const left = arithmetic ? numberValue(arithmetic[1]) : 0;
  const right = arithmetic ? numberValue(arithmetic[3]) : 0;
  const operation = arithmetic?.[2]?.toLowerCase();
  const valid = !!arithmetic && left > 0 && right > 0 && left <= 10 && right <= 10;
  const kind = pictureKindFrom(cleanText);
  const isAddition = operation === "+" || operation === "plus";
  const isSubtraction = operation === "−" || operation === "minus";
  const isMultiplication = operation === "×" || operation === "*" || operation === "x" || operation === "times";
  const countMatch = illustrated && !arithmetic
    ? cleanText.match(/(?:count|how many|number of|circle)\s+(?:the\s+)?(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+(apples?|oranges?|fish|bananas?|eggs?|books?|pencils?|balls?|stars?)/i)
    : null;
  const count = countMatch ? numberValue(countMatch[1]) : 0;
  const renderGroup = (amount: number, crossed = false) => (
    <span className="gs-object-group">
      {Array.from({ length: amount }, (_, index) => (
        <span className={crossed ? "gs-crossed-object" : ""} key={index}>
          <ObjectPicture kind={kind} size={40} />
        </span>
      ))}
    </span>
  );

  return (
    <span className="gs-question-prompt">
      <span>{cleanText}</span>
      {illustrated && valid && (
        <span className="gs-picture-math" aria-label="Picture representation of the original arithmetic question">
          {isMultiplication ? (
            <span className="gs-picture-groups">
              {Array.from({ length: left }, (_, index) => <span className="gs-picture-group" key={index}>{renderGroup(right)}</span>)}
            </span>
          ) : isSubtraction ? (
            <>{renderGroup(left - right, false)}<span className="gs-picture-operator">+</span>{renderGroup(right, true)}</>
          ) : (
            <>{renderGroup(left)}<span className="gs-picture-operator">+</span>{renderGroup(right)}</>
          )}
          <span className="gs-picture-equals">= ?</span>
        </span>
      )}
      {illustrated && count > 0 && count <= 10 && (
        <span className="gs-picture-math" aria-label="Countable object pictures">{renderGroup(count)}</span>
      )}
    </span>
  );
}
function PaperBody({
  paper,
  large,
}: {
  paper: Paper;
  large: boolean;
}) {
  const countingSubject = /number work|quantitative|verbal reasoning|letter work|phonics|english|mathematics|\bmath\b|numeracy/i.test(paper.subject.name);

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
          className={large ? "text-2xl font-bold" : "text-xl font-bold"}
          style={large ? { color: "#1e3a8a" } : undefined}
        >
          Glory Schools, Okuku
        </h1>

        <p className={`gs-exam-meta mt-1 ${large ? "text-sm" : "text-xs"}`}>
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
            {paper.objective.map((q) => (
              <div key={`obj-${q.number}`} className="gs-q">
                <p
                  className={`gs-q-text font-semibold ${
                    large ? "text-base" : "text-sm"
                  }`}
                >
                  <QNum n={q.number} large={large} /><QuestionPrompt text={q.questionText} illustrated={large && countingSubject} />{" "}
                  <span className="font-normal text-gray-500">
                    ({q.marks} mark{q.marks === 1 ? "" : "s"})
                  </span>
                </p>

                <div className="gs-opts">
                  {q.optionA && (
                    <Opt letter="A" text={q.optionA} illustrated={large && countingSubject} />
                  )}

                  {q.optionB && (
                    <Opt letter="B" text={q.optionB} illustrated={large && countingSubject} />
                  )}

                  {q.optionC && (
                    <Opt letter="C" text={q.optionC} illustrated={large && countingSubject} />
                  )}

                  {q.optionD && (
                    <Opt letter="D" text={q.optionD} illustrated={large && countingSubject} />
                  )}
                </div>
              </div>
            ))}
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
            {paper.theory.map((q) => (
              <div key={`th-${q.number}`} className="gs-q">
                <p
                  className={`gs-q-text font-semibold ${
                    large ? "text-base" : "text-sm"
                  }`}
                >
                  <QNum n={q.number} large={large} />{q.questionText}{" "}
                  <span className="font-normal text-gray-500">
                    ({q.marks} mark{q.marks === 1 ? "" : "s"})
                  </span>
                </p>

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
            ))}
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
  #${PRINT_ID} .gs-crossed-object::after { content: ""; position: absolute; left: 0; top: 50%; width: 100%; border-top: 3px solid #dc2626; transform: rotate(-35deg); }
  #${PRINT_ID} .gs-picture-operator, #${PRINT_ID} .gs-picture-equals { font-size: 20pt; font-weight: 800; color: #1e3a8a; }
  #${PRINT_ID} .gs-picture-groups { display: flex; flex-wrap: wrap; gap: 10px; }
  #${PRINT_ID} .gs-picture-group { display: inline-flex; border: 1px dashed #d69e22; border-radius: 8px; padding: 3px; }
  #${PRINT_ID} .gs-opt { display: inline-flex !important; align-items: center; gap: 4px; }

  #${PRINT_ID} .gs-q-text {
    font-size: ${q}pt !important;
    font-weight: 600;
    margin-bottom: ${large ? 4 : 2}px;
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
    <div className="space-y-6">
      <div className="gold-card rounded-xl border border-gold/25 bg-white p-6 shadow-sm">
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

          <p className="text-base font-medium text-muted-foreground">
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
            <h2 className="font-display text-2xl font-bold text-navy">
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
              className="gold-card overflow-hidden rounded-xl border border-gold/20 bg-white shadow-sm"
            >
              <div className="border-b border-gold/20 bg-navy px-5 py-4 text-ivory">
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

          <div className="sticky bottom-3 z-10 rounded-xl border-2 border-gold bg-navy p-5 text-ivory shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-display text-xl font-bold text-gold">
                  Batch print
                </p>

                <p className="mt-1 text-base font-medium text-ivory/85">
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


"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  getExamSummaryForClass,
  getPrintablePaper,
  getPrintablePapersBatch,
} from "@/server/actions/exam-print";
import { Button } from "@/components/ui/button";
import { illustrate } from "@/lib/exam-pictures";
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

type PictureKind =
  | "apple" | "orange" | "fish" | "ball" | "banana" | "egg" | "book" | "pencil" | "star"
  | "cup" | "plate" | "crayon" | "bird" | "bead" | "button" | "spoon" | "mango"
  | "pawpaw" | "shoe" | "umbrella" | "cat" | "dog" | "cow" | "goat" | "person" | "mat" | "stone" | "hat" | "broom" | "soap" | "bell" | "sock" | "bag" | "map" | "circle" | "triangle" | "square" | "rectangle" | "leg" | "car" | "balloon" | "finger";

function pictureKindFrom(text: string): PictureKind {
  const value = text.toLowerCase();
  if (/plate has no oranges/.test(value)) return "plate";
  if (/umbrella/.test(value)) return "umbrella";
  if (/bus|car|cars|vehicle/.test(value)) return "car";
  if (/balloon|balloons/.test(value)) return "balloon";
  if (/sandal|shoe|shoes/.test(value)) return "shoe";
  if (/blanket|napkin|mat/.test(value)) return "mat";
  if (/mop|broom/.test(value)) return "broom";
  if (/school|book/.test(value)) return "book";
  if (/meal|plate/.test(value)) return "plate";
  if (/head|hand|ear|baby/.test(value)) return "person";
  if (/finger|fingers/.test(value)) return "finger";
  if (/foot|feet|legs?/.test(value)) return "leg";
  if (/sun/.test(value)) return "star";
  if (/block|blocks/.test(value)) return "square";
  if (/dot|dots|bean|beans/.test(value)) return "bead";
  if (/shell|shells/.test(value)) return "stone";
  if (/circle|no corners/.test(value)) return "circle";
  if (/triangle|3 sides|three sides/.test(value)) return "triangle";
  if (/square|four equal sides/.test(value)) return "square";
  if (/rectangle/.test(value)) return "rectangle";
  if (/\blegs?\b/.test(value)) return "leg";
  if (/stone|stones/.test(value)) return "stone";
  if (/hat/.test(value)) return "hat";
  if (/broom/.test(value)) return "broom";
  if (/soap/.test(value)) return "soap";
  if (/bell/.test(value)) return "bell";
  if (/sock/.test(value)) return "sock";
  if (/bag/.test(value)) return "bag";
  if (/map/.test(value)) return "map";
  if (/pawpaw|papaya/.test(value)) return "pawpaw";
  if (/mango/.test(value)) return "mango";
  if (/fish/.test(value)) return "fish";
  if (/bird|birds|chick|hen/.test(value)) return "bird";
  if (/orange|oranges/.test(value)) return "orange";
  if (/banana|bananas/.test(value)) return "banana";
  if (/guava|apple|apples|fruit|date|dates|crayon|crayons/.test(value)) return /crayon/.test(value) ? "crayon" : "apple";
  if (/egg|eggs/.test(value)) return "egg";
  if (/book|books/.test(value)) return "book";
  if (/pencil|pencils|pen\b/.test(value)) return "pencil";
  if (/ball|balls|marble|marbles/.test(value)) return "ball";
  if (/star|stars/.test(value)) return "star";
  if (/cup|cups|bowl|bowls|mug/.test(value)) return "cup";
  if (/plate|plates/.test(value)) return "plate";
  if (/spoon|spoons/.test(value)) return "spoon";
  if (/button|buttons/.test(value)) return "button";
  if (/bead|beads|counter|counters|marble|marbles/.test(value)) return "bead";
  if (/shoe|shoes|sock|socks/.test(value)) return "shoe";
  if (/cat|kitten/.test(value)) return "cat";
  if (/dog|puppy/.test(value)) return "dog";
  if (/cow|calf/.test(value)) return "cow";
  if (/goat/.test(value)) return "goat";
  if (/\bman\b|\bperson\b|\bteacher\b|\bchild\b/.test(value)) return "person";
  if (/\bmat\b/.test(value)) return "mat";
  return "apple";
}

function ObjectPicture({ kind, size = 42 }: { kind: PictureKind; size?: number }) {
  const common = { stroke: "#754c24", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={kind} style={{ flex: "0 0 auto", overflow: "visible" }}>
      {kind === "apple" && <><path d="M24 13c-5-6-13-2-14 7-2 12 5 22 14 22s16-10 14-22c-1-9-9-13-14-7Z" fill="#ef4444" {...common}/><path d="M24 14c-1-5 1-8 4-10" fill="none" stroke="#6b4423" strokeWidth="3"/><path d="M27 7c5-5 10-2 10-2-1 5-5 8-10 7" fill="#22c55e" stroke="#166534" strokeWidth="1.5"/><path d="M15 22c1-4 3-5 5-6" fill="none" stroke="#fecaca" strokeWidth="2"/></>}
      {kind === "orange" && <><circle cx="24" cy="25" r="17" fill="#fb923c" {...common}/><path d="M24 8c-1-4 2-6 5-6" fill="none" stroke="#6b4423" strokeWidth="2.5"/><path d="M27 6c5-4 9-1 9-1-2 4-6 6-10 5" fill="#22c55e" stroke="#166534" strokeWidth="1.5"/><path d="M13 21c2-6 6-9 10-10" fill="none" stroke="#fed7aa" strokeWidth="2"/></>}
      {kind === "mango" && <><path d="M9 29C7 15 20 6 31 10c11 4 12 17 3 27-10 10-23 3-25-8Z" fill="#facc15" {...common}/><path d="M29 11c2-5 6-6 10-5-1 5-5 8-10 8" fill="#22c55e" stroke="#166534" strokeWidth="1.5"/></>}
      {kind === "pawpaw" && <><path d="M8 25c0-10 7-17 16-17s16 7 16 17-7 16-16 16S8 35 8 25Z" fill="#fb923c" {...common}/><path d="M16 25c0-6 4-10 8-10s8 4 8 10-4 10-8 10-8-4-8-10Z" fill="#fef3c7" stroke="#a16207" strokeWidth="1.5"/><g fill="#78350f"><circle cx="21" cy="22" r="1.2"/><circle cx="27" cy="22" r="1.2"/><circle cx="24" cy="27" r="1.2"/><circle cx="20" cy="29" r="1.2"/><circle cx="28" cy="30" r="1.2"/></g></>}
      {kind === "fish" && <><path d="M5 24c8-12 24-15 33-2l7-8v20l-7-8C29 39 13 36 5 24Z" fill="#38bdf8" {...common}/><circle cx="16" cy="21" r="2" fill="#172554"/><path d="M25 15c-2 6-2 12 0 18" fill="none" stroke="#0e7490" strokeWidth="1.5"/></>}
      {kind === "bird" && <><ellipse cx="22" cy="27" rx="14" ry="10" fill="#60a5fa" {...common}/><circle cx="31" cy="15" r="8" fill="#93c5fd" {...common}/><path d="m38 15 8 3-8 3" fill="#f59e0b" stroke="#92400e" strokeWidth="1.3"/><circle cx="33" cy="13" r="1.5" fill="#172554"/><path d="m12 35-2 6m10-5-1 5" stroke="#92400e" strokeWidth="2"/></>}
      {kind === "ball" && <><circle cx="24" cy="24" r="18" fill="#facc15" {...common}/><path d="M7 20c10 2 20 8 25 20M17 7c4 9 6 21 3 35M7 29c11-5 23-8 34-5" fill="none" stroke="#2563eb" strokeWidth="3"/></>}
      {kind === "banana" && <><path d="M8 10c8 20 19 27 31 19-5 13-19 15-29 5C3 27 4 17 8 10Z" fill="#facc15" {...common}/><path d="M8 10 5 7M39 29l4 1" stroke="#654321" strokeWidth="3" strokeLinecap="round"/></>}
      {kind === "egg" && <><ellipse cx="24" cy="25" rx="14" ry="19" fill="#fff7ed" stroke="#a16207" strokeWidth="1.8"/><path d="M17 17c3-5 8-7 12-5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/></>}
      {kind === "book" && <><path d="M5 10c8-3 14-1 19 3v28c-6-4-12-5-19-2Z" fill="#60a5fa" {...common}/><path d="M43 10c-8-3-14-1-19 3v28c6-4 12-5 19-2Z" fill="#fca5a5" {...common}/><path d="M24 13v28M10 17c4-1 7 0 10 2M28 19c4-2 7-3 11-2" stroke="#fff" strokeWidth="1.5" fill="none"/></>}
      {kind === "pencil" && <><path d="m13 36 4-9L34 10l7 7-17 17-9 4Z" fill="#facc15" {...common}/><path d="m34 10 4-4 7 7-4 4" fill="#fda4af" {...common}/><path d="m13 36-2 5 7-2" fill="#d6d3d1" {...common}/></>}
      {kind === "crayon" && <><rect x="12" y="9" width="24" height="30" rx="5" fill="#f472b6" {...common}/><path d="m12 16 12-7 12 7M12 31h24" stroke="#fff" strokeWidth="2"/><path d="m18 9 6-6 6 6" fill="#fef08a" stroke="#a16207" strokeWidth="1.5"/></>}
      {kind === "star" && <><path d="m24 4 6 13 14 2-10 10 3 14-13-7-13 7 3-14L4 19l14-2Z" fill="#facc15" stroke="#a16207" strokeWidth="1.8" strokeLinejoin="round"/></>}
      {kind === "cup" && <><path d="M9 13h25l-3 27H13Z" fill="#7dd3fc" {...common}/><path d="M34 17h5c7 0 6 13-5 13" fill="none" stroke="#754c24" strokeWidth="3"/><path d="M13 20h17" stroke="#fff" strokeWidth="2"/></>}
      {kind === "plate" && <><ellipse cx="24" cy="25" rx="21" ry="14" fill="#bfdbfe" {...common}/><ellipse cx="24" cy="25" rx="13" ry="8" fill="#fff" stroke="#2563eb" strokeWidth="1.5"/></>}
      {kind === "spoon" && <><ellipse cx="18" cy="12" rx="7" ry="10" fill="#d1d5db" {...common}/><path d="m21 20 12 22" stroke="#9ca3af" strokeWidth="5" strokeLinecap="round"/><path d="m21 20 12 22" stroke="#fff" strokeWidth="1.2" strokeLinecap="round"/></>}
      {kind === "bead" && <><circle cx="24" cy="24" r="16" fill="#f472b6" {...common}/><circle cx="19" cy="18" r="4" fill="#fbcfe8"/><circle cx="24" cy="24" r="4" fill="#831843"/></>}
      {kind === "button" && <><circle cx="24" cy="24" r="17" fill="#f9a8d4" {...common}/><circle cx="18" cy="19" r="2.5" fill="#831843"/><circle cx="29" cy="19" r="2.5" fill="#831843"/><circle cx="18" cy="29" r="2.5" fill="#831843"/><circle cx="29" cy="29" r="2.5" fill="#831843"/></>}
      {kind === "shoe" && <><path d="M7 29c8 0 11-5 14-14l7 4c1 7 6 10 13 11 4 1 4 10-1 10H9c-6 0-7-8-2-11Z" fill="#2563eb" {...common}/><path d="M24 23h8m-10 4h9" stroke="#fff" strokeWidth="2"/></>}
      {kind === "umbrella" && <><path d="M5 23a19 19 0 0 1 38 0c-6-5-10 5-19 0-9 5-13-5-19 0Z" fill="#f472b6" {...common}/><path d="M24 23v17c0 6 9 6 9 0" fill="none" stroke="#754c24" strokeWidth="3" strokeLinecap="round"/></>}
      {kind === "cat" && <><path d="m10 19 2-12 10 7 10-7 4 12v14c0 10-26 10-26 0Z" fill="#fbbf24" {...common}/><circle cx="18" cy="25" r="2" fill="#172554"/><circle cx="30" cy="25" r="2" fill="#172554"/><path d="m21 31 3 2 3-2m-3-1v-2m-7 4-7 1m17-1 7 1" stroke="#754c24" strokeWidth="1.5" fill="none"/></>}
      {kind === "dog" && <><path d="M9 18 5 9l12 3h14l12-3-4 13v13c0 8-26 8-26 0Z" fill="#d6a56d" {...common}/><circle cx="18" cy="25" r="2" fill="#172554"/><circle cx="30" cy="25" r="2" fill="#172554"/><ellipse cx="24" cy="32" rx="5" ry="3" fill="#3f2d20"/></>}
      {kind === "cow" && <><path d="M9 17 5 8l11 4h16l11-4-4 12v16H9Z" fill="#fff" {...common}/><path d="M13 20c5-5 9 2 5 7-4 4-8-2-5-7Zm18 7c-3-5 2-9 6-5 3 4-2 9-6 5Z" fill="#334155"/><circle cx="18" cy="27" r="1.5"/><circle cx="30" cy="27" r="1.5"/><path d="M19 35c3 3 7 3 10 0" stroke="#be123c" strokeWidth="2" fill="none"/></>}
      {kind === "goat" && <><path d="M9 17 5 8l12 5h14l12-5-4 13v14c0 7-26 7-26 0Z" fill="#e5e7eb" {...common}/><path d="m15 13-3-8m21 8 3-8" stroke="#a16207" strokeWidth="2.5"/><circle cx="18" cy="26" r="1.8"/><circle cx="30" cy="26" r="1.8"/><path d="M21 34h6" stroke="#754c24" strokeWidth="2"/></>}
      {kind === "person" && <><circle cx="24" cy="11" r="8" fill="#b7794a" stroke="#754c24" strokeWidth="1.5"/><path d="M11 43c0-13 5-21 13-21s13 8 13 21Z" fill="#2563eb" {...common}/><path d="m18 29-7 9m19-9 7 9" stroke="#b7794a" strokeWidth="4" strokeLinecap="round"/></>}
      {kind === "mat" && <><rect x="5" y="12" width="38" height="25" rx="3" fill="#a16207" {...common}/><path d="M11 15v19m7-19v19m7-19v19m7-19v19m7-19v19" stroke="#fef3c7" strokeWidth="2"/><path d="M5 19h38M5 29h38" stroke="#fef3c7" strokeWidth="1.5"/></>}
      {kind === "stone" && <><path d="M7 30 13 14l13-6 13 10 3 14-12 9-18-3Z" fill="#9ca3af" {...common}/><path d="m15 18 8-5m-7 15 17 4" stroke="#e5e7eb" strokeWidth="2"/></>}
      {kind === "hat" && <><path d="M8 30c2-12 8-19 16-19s14 7 16 19Z" fill="#f59e0b" {...common}/><path d="M5 30h38v7H5Z" fill="#92400e" {...common}/></>}
      {kind === "broom" && <><path d="M12 5 35 34" stroke="#92400e" strokeWidth="4" strokeLinecap="round"/><path d="m26 29 13 9-5 5-14-9Z" fill="#facc15" {...common}/><path d="m23 31 11 10m-15-7 10 10" stroke="#a16207" strokeWidth="1.5"/></>}
      {kind === "soap" && <><rect x="7" y="13" width="34" height="25" rx="9" fill="#93c5fd" {...common}/><path d="M15 21c5-4 12-4 18 0" stroke="#fff" strokeWidth="2" fill="none"/></>}
      {kind === "bell" && <><path d="M11 33h26l-4-5V20a9 9 0 0 0-18 0v8Z" fill="#facc15" {...common}/><path d="M20 38c1 5 7 5 8 0" fill="none" stroke="#92400e" strokeWidth="2"/><path d="M24 8V4" stroke="#92400e" strokeWidth="2"/></>}
      {kind === "sock" && <><path d="M13 7h17v18c0 4 4 6 10 7 4 1 4 9-2 9H14c-5 0-7-5-3-9l4-4Z" fill="#f472b6" {...common}/><path d="M13 14h17" stroke="#fff" strokeWidth="3"/></>}
      {kind === "bag" && <><rect x="9" y="15" width="30" height="28" rx="5" fill="#60a5fa" {...common}/><path d="M17 16v-5a7 7 0 0 1 14 0v5" fill="none" stroke="#754c24" strokeWidth="2.5"/><path d="M18 27h12v9H18Z" fill="#bfdbfe" stroke="#1d4ed8" strokeWidth="1.5"/></>}
      {kind === "map" && <><path d="m5 12 12-5 14 5 12-5v29l-12 5-14-5-12 5Z" fill="#86efac" {...common}/><path d="M17 7v29m14-24v29" stroke="#166534" strokeWidth="1.5"/><path d="m11 30 6-7 6 4 5-9 5 4" fill="none" stroke="#2563eb" strokeWidth="2"/></>}
      {kind === "circle" && <circle cx="24" cy="24" r="17" fill="#60a5fa" {...common}/>}
      {kind === "triangle" && <path d="M24 6 44 41H4Z" fill="#facc15" {...common}/>}
      {kind === "square" && <rect x="7" y="7" width="34" height="34" rx="2" fill="#f87171" {...common}/>}
      {kind === "rectangle" && <rect x="4" y="12" width="40" height="24" rx="2" fill="#a78bfa" {...common}/>}
      {kind === "leg" && <><path d="M18 5h13l-2 22 7 9c2 4-1 7-5 7H14c-5 0-7-5-3-8l8-8Z" fill="#b7794a" {...common}/><path d="M13 36c5-2 11-2 18 0" fill="none" stroke="#754c24" strokeWidth="2"/></>}
      {kind === "car" && <><path d="M6 27 11 15h24l7 12v11H6Z" fill="#60a5fa" {...common}/><path d="M13 16 9 27h30l-5-11Z" fill="#bfdbfe" stroke="#1d4ed8" strokeWidth="1.5"/><circle cx="15" cy="38" r="4" fill="#334155"/><circle cx="34" cy="38" r="4" fill="#334155"/></>}
      {kind === "finger" && <><path d="M18 42c-3-1-5-4-5-8V19c0-3 5-3 5 0v8-17c0-4 6-4 6 0v16-20c0-4 6-4 6 0v20-15c0-4 6-4 6 0v18c0 8-5 13-13 13Z" fill="#f6c49b" stroke="#8b5e3c" strokeWidth="1.8" strokeLinejoin="round"/><path d="M19 34c5 2 10 2 15 0" fill="none" stroke="#d49a73" strokeWidth="1.5"/></>}
      {kind === "balloon" && <><path d="M24 5c-11 0-16 8-15 18 1 8 7 14 15 14s14-6 15-14C40 13 35 5 24 5Z" fill="#f472b6" {...common}/><path d="m21 37 3 6 3-6" fill="none" stroke="#754c24" strokeWidth="1.8"/><path d="M17 13c2-3 5-4 8-4" stroke="#fce7f3" strokeWidth="2" fill="none"/></>}
    </svg>
  );
}

function Opt({ letter, text, illustrated }: { letter: string; text: string; illustrated: boolean }) {
  const hasObject = /apple|orange|mango|pawpaw|papaya|fish|banana|egg|book|pencil|pen\b|ball|star|cup|bowl|plate|spoon|crayon|bird|button|bead|stone|shoe|sock|umbrella|cat|dog|cow|goat|mat|map|bag|hen|hat|broom|soap|bell|circle|triangle|square|rectangle|blocks?|dots?|beans?|cars?|balloons?|legs?|shells?|bus|sandal|blanket|mop|school|head|hand|ear|foot|sun/i.test(text);
  const quantityMatch = text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+(?:red\s+|blue\s+|green\s+|yellow\s+)?(?:apples?|oranges?|mangoes?|fish|bananas?|eggs?|books?|pencils?|pens?|balls?|stars?|cups?|bowls?|plates?|spoons?|crayons?|birds?|stones?|beads?|buttons?|marbles?|guavas?|dates?|shoes?|socks?|dots?|beans?|blocks?|cars?|balloons?|shells?)\b/i);
  const quantity = quantityMatch ? Math.min(numberValue(quantityMatch[1]), 6) : 1;
  const color = text.match(/\b(red|blue|green|yellow|orange|pink|purple|black|white)\b/i)?.[1]?.toLowerCase();
  const colorFill: Record<string, string> = { red: "#ef4444", blue: "#3b82f6", green: "#22c55e", yellow: "#eab308", orange: "#f97316", pink: "#ec4899", purple: "#a855f7", black: "#171717", white: "#f8fafc" };
  return (
    <span className="gs-opt" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      {letter}. {illustrated && color && <span aria-label={color} style={{ display: "inline-block", width: 20, height: 20, borderRadius: "50%", background: colorFill[color], border: "1px solid #64748b" }} />}
      {illustrated && hasObject && Array.from({ length: quantity }, (_, index) => <ObjectPicture key={index} kind={pictureKindFrom(text)} size={24} />)}
      {text}
    </span>
  );
}
function numberValue(value: string): number {
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
  return words[value.toLowerCase()] ?? 0;
}

function QuestionPrompt({ text, illustrated, numberVisual = false }: { text: string; illustrated: boolean; numberVisual?: boolean }) {
  const cleanText = text.replace(/\p{Extended_Pictographic}\uFE0F?/gu, "").replace(/\s{2,}/g, " ").trim();
  const numeric = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|\\d{1,2})";
  const arithmetic = illustrated
    ? cleanText.match(new RegExp("\\b(" + numeric + ")\\s*(\\+|plus|−|minus|-|take away|less|subtract)\\s*(" + numeric + ")\\b", "i"))
    : null;

  let left = arithmetic ? numberValue(arithmetic[1]) : 0;
  let right = arithmetic ? numberValue(arithmetic[3]) : 0;
  const operation = arithmetic?.[2]?.toLowerCase() ?? "";
  let mode: "add" | "subtract" | "multiply" | "divide" | null = arithmetic
    ? (["+", "plus"].includes(operation) ? "add" : "subtract")
    : null;
  let pairCounts: [number, number] | null = null;
  let pairKinds: [PictureKind, PictureKind] | null = null;
  let pairLabels: [string, string] | null = null;
  let pairVisualMode: "add" | "compare" | null = null;
  let visualKind = pictureKindFrom(cleanText);

  if (illustrated && !arithmetic) {
    const contextSubtract = cleanText.match(new RegExp("\\bhas\\s+(" + numeric + ")\\s+([a-z]+).*?(?:gives?|gave|given|give|loses?|lost|take away)\\s+(?:away\\s+)?(" + numeric + ")", "i"));
    const contextAdd = cleanText.match(new RegExp("\\bhas\\s+(" + numeric + ")\\s+([a-z]+).*?(?:gets?|get|receives?|received)\\s+(" + numeric + ")\\s+more", "i"));
    const addMore = cleanText.match(new RegExp("there are (" + numeric + ")\\s+([a-z]+).*?add (" + numeric + ")\\s+more", "i"));
    const contextAway = cleanText.match(new RegExp("\\b(" + numeric + ")\\s+([a-z]+).*?(" + numeric + ")\\s+(?:are\\s+)?(?:given away|taken away|fly away)", "i"));
    const shared = cleanText.match(new RegExp("\\b(" + numeric + ")\\s+.*?shared equally between\\s+(" + numeric + ")\\s+(?:bowls|groups|plates|cups)", "i"));
    const share = cleanText.match(new RegExp("\\bshare\\s+(" + numeric + ")\\s+[a-z]+ equally between\\s+(" + numeric + ")\\s+(?:plates|bowls|cups)", "i"));
    const groups = cleanText.match(new RegExp("\\b(" + numeric + ")\\s+(?:bowls|groups|rows)\\s+have\\s+(" + numeric + ")\\s+[a-z]+\\s+in each", "i"));
    const half = cleanText.match(new RegExp("\\bhalf of\\s+(" + numeric + ")\\s+[a-z]+", "i"));
    const childGroups = cleanText.match(new RegExp("\\b(" + numeric + ")\\s+children each need one\\s+([a-z]+)", "i"));
    const comparison = cleanText.match(new RegExp("\\bhas\\s+(" + numeric + ")\\s+[a-z]+.*?has\\s+(" + numeric + ")\\s+[a-z]+.*?(?:how many more|how many fewer|how many less)", "i"));
    const twoLengths = cleanText.match(/(\d{1,2})\s*cm.*?(\d{1,2})\s*cm.*?(?:how many|longer|shorter)/i);
    const pairAddition = cleanText.match(new RegExp("\\b(" + numeric + ")\\s+(?:(?:red|blue|green|yellow)\\s+)?([a-z]+)\\s+and\\s+(" + numeric + ")\\s+(?:(?:red|blue|green|yellow)\\s+)?([a-z]+).*?(?:altogether|in all)", "i"));
    const basketCompare = cleanText.match(new RegExp("Basket A has (" + numeric + ")\\s+([a-z]+).*?Basket B has (" + numeric + ")\\s+([a-z]+)", "i"));
    const groupCompare = cleanText.match(new RegExp("Group A has (" + numeric + ")\\s+([a-z]+).*?Group B has (" + numeric + ")\\s+([a-z]+)", "i"));
    const numberedGroups = cleanText.match(new RegExp("Group 1 has (" + numeric + ")\\s+([a-z]+).*?Group 2 has (" + numeric + ")\\s+([a-z]+)", "i"));
    const bowlCompare = cleanText.match(new RegExp("one bowl has (" + numeric + ")\\s+([a-z]+).*?another bowl has (" + numeric + ")\\s+([a-z]+)", "i"));
    const contextTakeAway = cleanText.match(new RegExp("there are (" + numeric + ")\\s+([a-z]+).*?take away (" + numeric + ")\\s+([a-z]+)", "i"));
    const contextEaten = cleanText.match(new RegExp("there are (" + numeric + ")\\s+([a-z]+).*?(" + numeric + ")\\s+is eaten", "i"));
    const needsMore = cleanText.match(new RegExp("there are (" + numeric + ")\\s+children and (" + numeric + ")\\s+cups.*?how many more cups", "i"));
    const rowsOfDots = cleanText.match(new RegExp("first row has (" + numeric + ")\\s+dots?.*?second row has (" + numeric + ")\\s+dots?", "i"));
    const tens = cleanText.match(new RegExp("how many tens make\\s+(" + numeric + ")", "i"));
    const moreThan = cleanText.match(new RegExp("what number is\\s+(" + numeric + ")\\s+more than\\s+(" + numeric + ")", "i"));
    const dogLegs = cleanText.match(new RegExp("(?:one|a) dog has\\s+(" + numeric + ")\\s+legs?.*?how many legs do\\s+(" + numeric + ")\\s+dogs?", "i"));
    const trayBeads = cleanText.match(new RegExp("tray has\\s+(" + numeric + ")\\s+beads?.*?(" + numeric + ")\\s+are red.*?how many are not red", "i"));

    if (contextSubtract) { left = numberValue(contextSubtract[1]); right = numberValue(contextSubtract[3]); mode = "subtract"; }
    else if (contextAdd) { left = numberValue(contextAdd[1]); right = numberValue(contextAdd[3]); mode = "add"; }
    else if (addMore) { left = numberValue(addMore[1]); right = numberValue(addMore[3]); mode = "add"; }
    else if (contextAway) { left = numberValue(contextAway[1]); right = numberValue(contextAway[3]); mode = "subtract"; }
    else if (shared) { left = numberValue(shared[1]); right = numberValue(shared[2]); mode = "divide"; }
    else if (share) { left = numberValue(share[1]); right = numberValue(share[2]); mode = "divide"; }
    else if (groups) { left = numberValue(groups[1]); right = numberValue(groups[2]); mode = "multiply"; }
    else if (half) { left = numberValue(half[1]); right = 2; mode = "divide"; }
    else if (childGroups) { left = numberValue(childGroups[1]); right = 1; mode = "multiply"; }
    else if (comparison) { left = numberValue(comparison[1]); right = numberValue(comparison[2]); mode = "subtract"; }
    else if (contextTakeAway) { left = numberValue(contextTakeAway[1]); right = numberValue(contextTakeAway[3]); mode = "subtract"; }
    else if (contextEaten) { left = numberValue(contextEaten[1]); right = numberValue(contextEaten[3]); mode = "subtract"; }
    else if (twoLengths) { left = Number(twoLengths[1]); right = Number(twoLengths[2]); mode = "subtract"; }
    else if (tens) { left = Math.floor(numberValue(tens[1]) / 10); right = 10; mode = "multiply"; visualKind = "bead"; }
    else if (moreThan) { left = numberValue(moreThan[2]); right = numberValue(moreThan[1]); mode = "add"; }
    else if (dogLegs) { left = numberValue(dogLegs[2]); right = numberValue(dogLegs[1]); mode = "multiply"; visualKind = "leg"; }
    else if (trayBeads) {
      const total = numberValue(trayBeads[1]);
      const red = numberValue(trayBeads[2]);
      pairCounts = [red, Math.max(0, total - red)];
      pairKinds = ["bead", "bead"];
      pairLabels = ["Red beads", "Not red"];
      pairVisualMode = "compare";
    } else if (rowsOfDots) {
      pairCounts = [numberValue(rowsOfDots[1]), numberValue(rowsOfDots[2])];
      pairKinds = ["bead", "bead"];
      pairLabels = ["Row 1", "Row 2"];
      pairVisualMode = "add";
      mode = "add";
    } else if (needsMore) {
      pairCounts = [numberValue(needsMore[1]), numberValue(needsMore[2])];
      pairKinds = ["person", "cup"];
      pairLabels = ["Children", "Cups"];
      pairVisualMode = "compare";
    } else if (pairAddition) {
      pairCounts = [numberValue(pairAddition[1]), numberValue(pairAddition[3])];
      pairKinds = [pictureKindFrom(pairAddition[2]), pictureKindFrom(pairAddition[4])];
      pairVisualMode = "add";
      mode = "add";
      left = pairCounts[0];
      right = pairCounts[1];
    } else if (basketCompare || groupCompare || numberedGroups || bowlCompare) {
      const pair = basketCompare ?? groupCompare ?? numberedGroups ?? bowlCompare!;
      pairCounts = [numberValue(pair[1]), numberValue(pair[3])];
      pairKinds = [pictureKindFrom(pair[2]), pictureKindFrom(pair[4])];
      pairLabels = basketCompare ? ["Basket A", "Basket B"] : groupCompare ? ["Group A", "Group B"] : numberedGroups ? ["Group 1", "Group 2"] : ["Bowl 1", "Bowl 2"];
      pairVisualMode = "compare";
    }
  }

  const shapeCue = /round|3\s+straight sides|three straight sides|3 sides|three sides/i.test(cleanText)
    ? "triangle"
    : /no corners/i.test(cleanText)
      ? "circle"
      : /four equal sides/i.test(cleanText)
        ? "square"
        : null;
  if (shapeCue) visualKind = shapeCue;
  const hasObjectWord = /\b(apples?|oranges?|mango|pawpaw|papaya|fish|bananas?|eggs?|books?|pencils?|pens?|balls?|stars?|cups?|plates?|spoons?|crayons?|birds?|stones?|beads?|buttons?|marbles?|guavas?|dates?|bowls?|children|cats?|dogs?|cows?|goats?|shoes?|socks?|umbrella|mat|hat|broom|soap|bell|bag|map|circle|triangle|square|rectangle|blocks?|dots?|beans?|cars?|balloons?|legs?|shells?|bus|sandal|blanket|mop|school|head|hand|ear|foot|finger|fingers|sun)\b/i.test(cleanText) || !!shapeCue;
  const quantityMatch = illustrated
    ? cleanText.match(new RegExp("\\b(" + numeric + ")\\s+(apples?|oranges?|mango|pawpaw|papaya|fish|bananas?|eggs?|books?|pencils?|pens?|balls?|stars?|cups?|plates?|spoons?|crayons?|birds?|stones?|counters?|beads?|buttons?|marbles?|guavas?|dates?|bowls?|children|cats?|dogs?|cows?|goats?|shoes?|socks?|dots?|beans?|blocks?|cars?|balloons?|legs?|shells?)\\b", "i"))
    : null;
  const quantity = quantityMatch ? numberValue(quantityMatch[1]) : 0;
  const literalDotCount = (cleanText.match(/●/g) ?? []).length;
  const numeralMatch = cleanText.match(/numeral\s+(\d{1,2})/i);
  const numeralCount = numeralMatch ? Number(numeralMatch[1]) : 0;
  const repeatedObjects = cleanText.match(/\b(button|star|fish|apple|orange|ball|bead|beads|pencil|spoon|cup|egg|book|stone|dot|dots|finger)s?\b(?:\s*,\s*\b\1s?\b){1,}/i);
  const repeatedCount = repeatedObjects ? repeatedObjects[0].split(",").length : 0;
  const colorWords = [...cleanText.matchAll(/\b(red|blue|green|yellow)\b/gi)].map((match) => match[1].toLowerCase());
  const shapeWords = [...cleanText.matchAll(/\b(circle|square|triangle|rectangle|star)\b/gi)].map((match) => match[1].toLowerCase() as PictureKind);
  const showPattern = illustrated && ((colorWords.length >= 3 && /(pattern|what colour|what color|comes next|row has)/i.test(cleanText)) || (shapeWords.length >= 4 && /(pattern|what comes next|comes next)/i.test(cleanText)));
  if (showPattern && shapeWords.length === 0 && !hasObjectWord) visualKind = "bead";
  const materialPrompt = /materials:|teacher shows pictures|picture cards showing|large picture cards|cards showing/i.test(cleanText);
  const materialKinds: PictureKind[] = materialPrompt ? ([
    [/apples?|apple/, "apple"], [/oranges?|orange/, "orange"], [/bananas?|banana/, "banana"], [/mangoes?|mango/, "mango"], [/fish/, "fish"], [/balls?|ball/, "ball"], [/cups?|cup/, "cup"], [/plates?|plate/, "plate"], [/spoons?|spoon/, "spoon"], [/books?|book/, "book"], [/pencils?|pencil|crayon/, "pencil"], [/bells?|bell/, "bell"], [/shoes?|sandal/, "shoe"], [/circles?|circle/, "circle"], [/squares?|square/, "square"], [/triangles?|triangle/, "triangle"], [/stars?|star/, "star"], [/hands?|head|ear/, "person"], [/napkin|blanket|mat/, "mat"], [/meal/, "plate"], [/brooms?|mop/, "broom"], [/cars?|bus/, "car"], [/blocks?|block/, "square"], [/counters?|beads?|stones?/, "bead"] ] as [RegExp, PictureKind][]).filter(([pattern]) => pattern.test(cleanText)).map(([, kind]) => kind).filter((kind, index, all) => all.indexOf(kind) === index) : [];
  const validArithmetic = !!mode && left > 0 && right > 0 && left <= 30 && right <= 30;
  const showPair = !!pairCounts && !!pairKinds;
  const renderGroup = (amount: number, crossedFrom = 0, objectKind: PictureKind = visualKind) => (
    <span className="gs-object-group" style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 3 }}>
      {Array.from({ length: amount }, (_, index) => (
        <span className={index >= amount - crossedFrom ? "gs-crossed-object" : ""} key={index} style={{ position: "relative", opacity: index >= amount - crossedFrom ? 0.8 : 1 }}>
          <ObjectPicture kind={objectKind} size={amount > 12 ? 24 : 36} />
          {index >= amount - crossedFrom && <span aria-hidden style={{ position: "absolute", left: 0, top: "50%", width: "100%", borderTop: "3px solid #dc2626", transform: "rotate(-35deg)" }} />}
        </span>
      ))}
    </span>
  );
  const renderSubtraction = () => (
    <span className="gs-object-group" style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 3 }}>
      {Array.from({ length: left }, (_, index) => (
        <span className={index >= left - right ? "gs-crossed-object" : ""} key={index} style={{ position: "relative", opacity: index >= left - right ? 0.8 : 1 }}>
          <ObjectPicture kind={visualKind} size={left > 12 ? 24 : 36} />
          {index >= left - right && <span aria-hidden style={{ position: "absolute", left: 0, top: "50%", width: "100%", borderTop: "3px solid #dc2626", transform: "rotate(-35deg)" }} />}
        </span>
      ))}
    </span>
  );
  const renderGroups = (groupsCount: number, each: number) => (
    <span className="gs-picture-groups" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
      {Array.from({ length: groupsCount }, (_, index) => <span className="gs-picture-group" key={index} style={{ display: "inline-flex", flexWrap: "wrap", gap: 3, padding: 3, border: "1px dashed #d69e22", borderRadius: 8 }}>{renderGroup(each)}</span>)}
    </span>
  );
  const renderPair = () => pairCounts && pairKinds ? (
    <>
      <span className="gs-picture-group" style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", flexWrap: "wrap", gap: 3, padding: 3, border: "1px dashed #d69e22", borderRadius: 8 }}>
        {pairLabels && <span style={{ fontSize: 12, fontWeight: 700 }}>{pairLabels[0]}</span>}
        {renderGroup(pairCounts[0], 0, pairKinds[0])}
      </span>
      <span className="gs-picture-operator" style={{ fontSize: 24, fontWeight: 800, color: "#1e3a8a" }}>{pairVisualMode === "compare" ? "vs" : "+"}</span>
      <span className="gs-picture-group" style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", flexWrap: "wrap", gap: 3, padding: 3, border: "1px dashed #d69e22", borderRadius: 8 }}>
        {pairLabels && <span style={{ fontSize: 12, fontWeight: 700 }}>{pairLabels[1]}</span>}
        {renderGroup(pairCounts[1], 0, pairKinds[1])}
      </span>
      {pairVisualMode === "add" && <span className="gs-picture-equals" style={{ fontSize: 24, fontWeight: 800, color: "#1e3a8a" }}>= ?</span>}
    </>
  ) : null;

  const shownCount = quantity || repeatedCount || literalDotCount || numeralCount;
  const showQuantity = !validArithmetic && !showPair && shownCount > 0 && shownCount <= 30;
  const showMaterialObjects = materialKinds.length > 1;
  const showNamedObject = !validArithmetic && !showQuantity && !showPair && !showMaterialObjects && illustrated && hasObjectWord;
  const showPicture = illustrated && (validArithmetic || showPair || showQuantity || showNamedObject || showPattern || showMaterialObjects);
  const sequence = numberVisual ? cleanText.match(/(?:after|next after)\s+(\d{1,2})/i) ?? cleanText.match(/before\s+(\d{1,2})/i) : null;
  const sequenceStart = sequence ? Number(sequence[1]) + (/before/i.test(cleanText) ? -1 : 0) : 0;
  const firstNumber = cleanText.match(/\b(\d{1,2})\b/);
  const showNumberCue = illustrated && numberVisual && !showPicture;

  return (
    <span className="gs-question-prompt">
      <span>{cleanText}</span>
      {showPicture && (
        <span className="gs-picture-math" aria-label="Picture representation of the original question" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, width: "fit-content", maxWidth: "100%", margin: "8px 0 8px 28px", padding: "8px 12px", border: "2px solid #e7b93e", borderRadius: 12, background: "#fff8df" }}>
          {showPair ? renderPair() : validArithmetic && mode === "subtract" ? renderSubtraction() : validArithmetic && mode === "multiply" ? renderGroups(left, right) : validArithmetic && mode === "divide" ? renderGroups(right, Math.floor(left / right)) : validArithmetic ? <>{renderGroup(left)}<span className="gs-picture-operator" style={{ fontSize: 24, fontWeight: 800, color: "#1e3a8a" }}>+</span>{renderGroup(right)}<span className="gs-picture-equals" style={{ fontSize: 24, fontWeight: 800, color: "#1e3a8a" }}>= ?</span></> : showQuantity ? renderGroup(shownCount) : showMaterialObjects ? materialKinds.map((kind, index) => <ObjectPicture key={index} kind={kind} size={36} />) : showPattern ? (shapeWords.length ? shapeWords.map((shape, index) => <span key={index} style={{ filter: colorWords[index] === "red" ? "hue-rotate(300deg) saturate(1.4)" : colorWords[index] === "blue" ? "hue-rotate(170deg) saturate(1.5)" : colorWords[index] === "green" ? "hue-rotate(80deg) saturate(1.4)" : colorWords[index] === "yellow" ? "hue-rotate(20deg) saturate(1.4)" : undefined }}><ObjectPicture kind={shape} size={30} /></span>) : colorWords.map((color, index) => <span key={index} style={{ filter: color === "red" ? "hue-rotate(300deg) saturate(1.4)" : color === "blue" ? "hue-rotate(170deg) saturate(1.5)" : color === "green" ? "hue-rotate(80deg) saturate(1.4)" : "hue-rotate(20deg) saturate(1.4)" }}><ObjectPicture kind={visualKind} size={30} /></span>)) : <ObjectPicture kind={visualKind} size={40} />}
        </span>
      )}
      {showNumberCue && <span className="gs-picture-math" aria-label="Coloured object counters for Number Work" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, width: "fit-content", maxWidth: "100%", margin: "8px 0 8px 28px", padding: "8px 12px", border: "2px solid #e7b93e", borderRadius: 12, background: "#fff8df" }}><span style={{ fontSize: 11, fontWeight: 800, color: "#92400e", width: "100%" }}>PICTURE COUNTERS</span>{sequence ? <><span style={{ fontSize: 26, fontWeight: 800, color: "#1e3a8a" }}>{sequenceStart}</span><span style={{ fontSize: 24, color: "#1e3a8a" }}>→</span><span style={{ fontSize: 26, fontWeight: 800, color: "#1e3a8a" }}>{sequenceStart + 1}</span></> : null}<span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 5 }}>{[0,1,2].map((n) => <ObjectPicture key={n} kind={visualKind} size={42} />)}</span>{firstNumber && <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 42, height: 42, borderRadius: 9, background: KID_COLORS[Number(firstNumber[1]) % KID_COLORS.length], color: "#fff", fontSize: 27, fontWeight: 900, padding: "0 8px" }}>{firstNumber[1]}</span>}</span>}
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
  const countingSubject = /number work|quantitative|verbal reasoning|letter work|phonics|english|mathematics|math|numeracy/i.test(paper.subject.name);
  const numberVisual = /number work|quantitative|numeracy|mathematics|math/i.test(paper.subject.name);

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
              const v = illustrate({ className: paper.className, text: q.questionText });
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

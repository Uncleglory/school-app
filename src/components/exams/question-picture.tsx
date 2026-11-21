import type { ReactNode } from "react";
import {
  COLOUR_HEX,
  emojiOnly,
  graphemes,
  isEmoji,
  normEmoji,
  type Picture,
  type ShapeName,
} from "@/lib/exam-pictures";

// Draws the pictures chosen by src/lib/exam-pictures.ts as plain SVG (no images, no storage).

const FONT = "Arial, Helvetica, sans-serif";
const INK = "#37474f";
const GREEN = "#2e7d32";

// ---------- small drawn icons, each on a 40 x 40 grid ----------

function disc(fill: string, stroke = "#00000033"): () => ReactNode {
  const Disc = () => <circle cx="20" cy="20" r="15" fill={fill} stroke={stroke} strokeWidth="1.5" />;
  return Disc;
}

const ICONS: Record<string, () => ReactNode> = {
  "🍎": () => (
    <>
      <path d="M20 12C12 8 5 14 7 25C9 34 15 37 20 34C25 37 31 34 33 25C35 14 28 8 20 12Z" fill="#e53935" stroke="#b71c1c" strokeWidth="1.5" />
      <path d="M20 12C20 8 21 6 23 4" stroke="#6d4c41" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M22 9C26 3 31 5 31 5C30 10 25 11 22 9Z" fill="#43a047" />
    </>
  ),
  "⭐": () => (
    <polygon
      points="20,3 25.5,14.5 38,16.3 29,25 31.2,37.5 20,31.5 8.8,37.5 11,25 2,16.3 14.5,14.5"
      fill="#fbc02d"
      stroke="#f57f17"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  ),
  "🍌": () => (
    <path d="M8 8C6 26 18 36 35 28C36 27 36 25 34 25C22 28 14 20 13 8C13 6 9 5 8 8Z" fill="#fdd835" stroke="#f9a825" strokeWidth="1.5" strokeLinejoin="round" />
  ),
  "🍊": () => (
    <>
      <circle cx="20" cy="22" r="14" fill="#fb8c00" stroke="#e65100" strokeWidth="1.5" />
      <path d="M20 8C20 5 22 4 24 4C24 7 22 9 20 8Z" fill="#43a047" />
      <ellipse cx="15" cy="17" rx="3" ry="2" fill="#ffffff55" />
    </>
  ),
  "🥭": () => (
    <>
      <ellipse cx="20" cy="22" rx="14" ry="11" fill="#ffa000" stroke="#e65100" strokeWidth="1.5" transform="rotate(-25 20 22)" />
      <path d="M26 9C29 5 33 6 33 6C32 10 29 12 26 9Z" fill="#43a047" />
    </>
  ),
  "🐟": () => (
    <>
      <ellipse cx="17" cy="20" rx="12" ry="8" fill="#29b6f6" stroke="#0277bd" strokeWidth="1.5" />
      <path d="M28 20L38 12L38 28Z" fill="#0288d1" />
      <circle cx="11" cy="18" r="2" fill="#fff" />
      <circle cx="11" cy="18" r="0.9" fill="#000" />
    </>
  ),
  "❤": () => (
    <path d="M20 35C4 22 6 8 14 8C18 8 20 11 20 13C20 11 22 8 26 8C34 8 36 22 20 35Z" fill="#e91e63" stroke="#ad1457" strokeWidth="1.5" strokeLinejoin="round" />
  ),
  "⚽": () => (
    <>
      <circle cx="20" cy="20" r="15" fill="#fff" stroke="#212121" strokeWidth="1.5" />
      <polygon points="20,12 27,17 24,26 16,26 13,17" fill="#212121" />
      <path d="M20 12V6M27 17L33 15M24 26L28 32M16 26L12 32M13 17L7 15" stroke="#212121" strokeWidth="1.5" />
    </>
  ),
  "🔴": disc(COLOUR_HEX.red),
  "🟡": disc(COLOUR_HEX.yellow, "#f9a82588"),
  "🔵": disc(COLOUR_HEX.blue),
  "🟢": disc(COLOUR_HEX.green),
  "⚪": disc("#ffffff", "#9e9e9e"),
  "⭕": () => <circle cx="20" cy="20" r="14" fill="none" stroke="#e53935" strokeWidth="4" />,
  "⬛": () => <rect x="6" y="6" width="28" height="28" rx="2" fill="#37474f" />,
  "🔺": () => <polygon points="20,5 36,34 4,34" fill="#e53935" stroke="#b71c1c" strokeWidth="1.5" strokeLinejoin="round" />,
};

function Icon({ e, x, y, size }: { e: string; x: number; y: number; size: number }) {
  const draw = ICONS[normEmoji(e)];
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 40})`}>
      {draw ? (
        draw()
      ) : (
        <text x="20" y="31" fontSize="30" textAnchor="middle">
          {e}
        </text>
      )}
    </g>
  );
}

function Frame({ w, h, scale, label, children }: { w: number; h: number; scale: number; label: string; children: ReactNode }) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      width={Math.round(w * scale)}
      height={Math.round(h * scale)}
      style={{ maxWidth: "100%", height: "auto", display: "block" }}
      fontFamily={FONT}
    >
      {children}
    </svg>
  );
}

function Card({ w, h, stroke = "#90a4ae", fill = "#ffffff", x = 0, y = 0 }: { w: number; h: number; stroke?: string; fill?: string; x?: number; y?: number }) {
  return <rect x={x + 1} y={y + 1} width={w - 2} height={h - 2} rx="12" fill={fill} stroke={stroke} strokeWidth="2" />;
}

// ---------- rows of objects ----------

function layout(n: number, perRow: number, cell: number, numbered = false) {
  const cols = Math.max(1, Math.min(perRow, n));
  const rows = Math.max(1, Math.ceil(n / perRow));
  const cellH = cell + (numbered ? 16 : 0);
  return { cols, rows, cellH, w: cols * cell, h: rows * cellH };
}

function Items({
  icons,
  x,
  y,
  perRow = 5,
  cell = 44,
  numbered = false,
  crossFrom,
}: {
  icons: string[];
  x: number;
  y: number;
  perRow?: number;
  cell?: number;
  numbered?: boolean;
  crossFrom?: number;
}) {
  const L = layout(icons.length, perRow, cell, numbered);
  return (
    <g transform={`translate(${x} ${y})`}>
      {icons.map((e, i) => {
        const cx = (i % perRow) * cell;
        const cy = Math.floor(i / perRow) * L.cellH;
        return (
          <g key={i}>
            <Icon e={e} x={cx + 3} y={cy + 3} size={cell - 6} />
            {crossFrom !== undefined && i >= crossFrom && (
              <path
                d={`M${cx + 6} ${cy + 6}L${cx + cell - 6} ${cy + cell - 6}M${cx + cell - 6} ${cy + 6}L${cx + 6} ${cy + cell - 6}`}
                stroke="#d32f2f"
                strokeWidth="4"
                strokeLinecap="round"
              />
            )}
            {numbered && (
              <text x={cx + cell / 2} y={cy + cell + 11} fontSize="13" fontWeight="700" textAnchor="middle" fill={GREEN}>
                {i + 1}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

const repeat = (icon: string, n: number) => Array.from({ length: n }, () => icon);

function CountPic({ p, scale }: { p: Extract<Picture, { kind: "count" }>; scale: number }) {
  const icons = p.groups.flatMap((g) => repeat(g.icon, g.n));
  const L = layout(icons.length, 5, 44, !!p.numbered);
  const pad = 12;
  const cardW = L.w + pad * 2;
  const W = cardW + (p.numbered ? 96 : 0);
  const H = L.h + pad * 2;
  return (
    <Frame w={W} h={H} scale={scale} label={`${icons.length} objects to count`}>
      <Card w={cardW} h={H} />
      <Items icons={icons} x={pad} y={pad} numbered={p.numbered} />
      {p.numbered && (
        <text x={cardW + 12} y={H / 2 + 14} fontSize="40" fontWeight="700" fill={GREEN}>
          = {icons.length}
        </text>
      )}
    </Frame>
  );
}

function ComparePic({ p, scale }: { p: Extract<Picture, { kind: "compare" }>; scale: number }) {
  const pad = 12;
  const head = 34;
  const colW = 5 * 44 + pad * 2;
  const rows = Math.max(layout(p.a.n, 5, 44).rows, layout(p.b.n, 5, 44).rows);
  const H = head + rows * 44 + pad;
  const W = colW * 2 + 20;
  const box = (g: typeof p.a, letter: "A" | "B", x: number) => {
    const win = p.winner === letter;
    return (
      <g key={letter}>
        <Card w={colW} h={H} x={x} stroke={win ? GREEN : "#90a4ae"} fill={win ? "#e8f5e9" : "#fff"} />
        <circle cx={x + 24} cy={20} r="13" fill="#fff" stroke="#546e7a" strokeWidth="2" />
        <text x={x + 24} y={26} fontSize="16" fontWeight="700" textAnchor="middle" fill={INK}>
          {letter}
        </text>
        {win && (
          <text x={x + colW - 18} y={28} fontSize="24" fontWeight="700" textAnchor="end" fill={GREEN}>
            ✓
          </text>
        )}
        <Items icons={repeat(g.icon, g.n)} x={x + pad} y={head} />
      </g>
    );
  };
  return (
    <Frame w={W} h={H} scale={scale} label="Two groups to compare">
      {box(p.a, "A", 0)}
      {box(p.b, "B", colW + 20)}
    </Frame>
  );
}

function SumPic({ p, scale }: { p: Extract<Picture, { kind: "sum" }>; scale: number }) {
  const pad = 12;
  const cell = 40;
  const answer = p.result !== undefined;
  const sign = (x: number, y: number, t: string) => (
    <text x={x} y={y} fontSize="34" fontWeight="700" textAnchor="middle" fill={INK}>
      {t}
    </text>
  );

  if (p.op === "+" && !answer) {
    const A = layout(p.a.n, 5, cell);
    const B = layout(p.b.n, 5, cell);
    const inner = Math.max(A.h, B.h);
    const W = pad * 2 + A.w + 44 + B.w;
    const H = inner + pad * 2;
    return (
      <Frame w={W} h={H} scale={scale} label="Adding two groups">
        <Card w={W} h={H} />
        <Items icons={repeat(p.a.icon, p.a.n)} x={pad} y={pad + (inner - A.h) / 2} perRow={5} cell={cell} />
        {sign(pad + A.w + 22, H / 2 + 12, "+")}
        <Items icons={repeat(p.b.icon, p.b.n)} x={pad + A.w + 44} y={pad + (inner - B.h) / 2} perRow={5} cell={cell} />
      </Frame>
    );
  }

  let icons: string[];
  let crossFrom: number | undefined;
  if (p.op === "+") {
    icons = [...repeat(p.a.icon, p.a.n), ...repeat(p.b.icon, p.b.n)];
  } else if (answer) {
    icons = repeat(p.a.icon, p.result ?? 0);
  } else {
    icons = repeat(p.a.icon, p.a.n);
    crossFrom = p.a.n - p.b.n;
  }
  const L = layout(icons.length, 5, cell);
  const cardW = L.w + pad * 2;
  const W = cardW + (answer ? 96 : 0);
  const H = L.h + pad * 2;
  return (
    <Frame w={W} h={H} scale={scale} label={p.op === "+" ? "Adding" : "Taking away"}>
      <Card w={cardW} h={H} />
      <Items icons={icons} x={pad} y={pad} cell={cell} crossFrom={crossFrom} />
      {answer && (
        <text x={cardW + 12} y={H / 2 + 14} fontSize="40" fontWeight="700" fill={GREEN}>
          = {p.result}
        </text>
      )}
    </Frame>
  );
}

function GroupsPic({ p, scale }: { p: Extract<Picture, { kind: "groups" }>; scale: number }) {
  const pad = 10;
  const cell = 36;
  const L = layout(p.per, 5, cell);
  const boxW = L.w + pad * 2;
  const boxH = L.h + pad * 2;
  const gap = 14;
  const W = p.times * boxW + (p.times - 1) * gap + (p.total ? 100 : 0);
  return (
    <Frame w={W} h={boxH} scale={scale} label={`${p.times} groups of ${p.per}`}>
      {Array.from({ length: p.times }, (_, i) => (
        <g key={i}>
          <Card w={boxW} h={boxH} x={i * (boxW + gap)} stroke="#7986cb" fill="#f3f4ff" />
          <Items icons={repeat(p.icon, p.per)} x={i * (boxW + gap) + pad} y={pad} cell={cell} />
        </g>
      ))}
      {p.total && (
        <text x={p.times * (boxW + gap) + 4} y={boxH / 2 + 14} fontSize="40" fontWeight="700" fill={GREEN}>
          = {p.times * p.per}
        </text>
      )}
    </Frame>
  );
}

function SequencePic({ p, scale }: { p: Extract<Picture, { kind: "sequence" }>; scale: number }) {
  const cell = 54;
  const gap = 8;
  const W = p.cells.length * (cell + gap) - gap + 4;
  const H = cell + 4;
  return (
    <Frame w={W} h={H} scale={scale} label="Number or letter boxes">
      {p.cells.map((c, i) => {
        const x = 2 + i * (cell + gap);
        const answerCell = !!p.filled && c.blank && c.text !== "";
        return (
          <g key={i}>
            <rect
              x={x}
              y={2}
              width={cell}
              height={cell}
              rx="8"
              fill={answerCell ? "#e8f5e9" : "#fff"}
              stroke={answerCell ? "#43a047" : c.blank ? "#90a4ae" : "#546e7a"}
              strokeWidth={answerCell ? 3 : 2}
              strokeDasharray={c.blank && !answerCell ? "6 4" : undefined}
            />
            {c.text && (
              <text x={x + cell / 2} y={2 + cell / 2 + 10} fontSize="28" fontWeight="700" textAnchor="middle" fill={answerCell ? GREEN : INK}>
                {c.text}
              </text>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

// ---------- shapes ----------

const SHAPE_POINTS: Record<Exclude<ShapeName, "circle">, [number, number][]> = {
  triangle: [[50, 8], [94, 88], [6, 88]],
  square: [[14, 14], [86, 14], [86, 86], [14, 86]],
  rectangle: [[6, 25], [94, 25], [94, 75], [6, 75]],
};

function ShapeGlyph({ shape }: { shape: ShapeName }) {
  const common = { fill: "#bbdefb", stroke: "#1565c0", strokeWidth: 3, strokeLinejoin: "round" as const };
  if (shape === "circle") return <circle cx="50" cy="50" r="42" {...common} />;
  return <polygon points={SHAPE_POINTS[shape].map((pt) => pt.join(",")).join(" ")} {...common} />;
}

function ShapePic({ p, scale }: { p: Extract<Picture, { kind: "shape" }>; scale: number }) {
  const marks: ReactNode[] = [];
  if (p.mark && p.shape !== "circle") {
    const pts = SHAPE_POINTS[p.shape];
    const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
    const cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
    pts.forEach((pt, i) => {
      const next = pts[(i + 1) % pts.length];
      const at: [number, number] = p.mark === "sides" ? [(pt[0] + next[0]) / 2, (pt[1] + next[1]) / 2] : pt;
      const dx = at[0] - cx;
      const dy = at[1] - cy;
      const len = Math.hypot(dx, dy) || 1;
      const off = p.mark === "sides" ? 14 : 15;
      const lx = at[0] + (dx / len) * off;
      const ly = at[1] + (dy / len) * off;
      marks.push(
        <g key={i}>
          {p.mark === "corners" && <circle cx={at[0]} cy={at[1]} r="5" fill="#e53935" />}
          <circle cx={lx} cy={ly} r="9" fill="#fff" stroke="#e53935" strokeWidth="2" />
          <text x={lx} y={ly + 5} fontSize="13" fontWeight="700" textAnchor="middle" fill="#c62828">
            {i + 1}
          </text>
        </g>
      );
    });
  }
  return (
    <svg
      role="img"
      aria-label={`A ${p.shape}`}
      viewBox="-22 -22 144 144"
      width={Math.round(130 * scale)}
      height={Math.round(130 * scale)}
      style={{ maxWidth: "100%", height: "auto", display: "block" }}
      fontFamily={FONT}
    >
      <ShapeGlyph shape={p.shape} />
      {marks}
    </svg>
  );
}

function ShapesPic({ p, scale }: { p: Extract<Picture, { kind: "shapes" }>; scale: number }) {
  const step = 104;
  return (
    <Frame w={p.items.length * step} h={122} scale={scale} label="Shapes to choose from">
      {p.items.map((it, i) => (
        <g key={i}>
          <g transform={`translate(${i * step + 6} 0) scale(0.9)`}>
            <ShapeGlyph shape={it.shape} />
          </g>
          <circle cx={i * step + 50} cy={106} r="12" fill="#fff" stroke="#546e7a" strokeWidth="2" />
          <text x={i * step + 50} y={111} fontSize="14" fontWeight="700" textAnchor="middle" fill={INK}>
            {it.letter}
          </text>
        </g>
      ))}
    </Frame>
  );
}

// ---------- colours, flag, rainbow ----------

const hex = (name: string) => COLOUR_HEX[name] ?? "#b0bec5";

function MixPic({ p, scale }: { p: Extract<Picture, { kind: "mix" }>; scale: number }) {
  const circle = (cx: number, fill: string, dashed = false, text?: string) => (
    <g>
      <circle cx={cx} cy={50} r="30" fill={fill} stroke="#546e7a" strokeWidth="2" strokeDasharray={dashed ? "6 5" : undefined} />
      {text && (
        <text x={cx} y={62} fontSize="34" fontWeight="700" textAnchor="middle" fill="#78909c">
          {text}
        </text>
      )}
    </g>
  );
  const op = (x: number, t: string) => (
    <text x={x} y={62} fontSize="34" fontWeight="700" textAnchor="middle" fill={INK}>
      {t}
    </text>
  );
  return (
    <Frame w={292} h={100} scale={scale} label="Mixing two colours">
      {circle(40, hex(p.a))}
      {op(92, "+")}
      {circle(144, hex(p.b))}
      {op(196, "=")}
      {p.result ? circle(250, hex(p.result)) : circle(250, "#fff", true, "?")}
    </Frame>
  );
}

function SwatchesPic({ p, scale }: { p: Extract<Picture, { kind: "swatches" }>; scale: number }) {
  const total = p.items.length + (p.blankLast ? 1 : 0);
  return (
    <Frame w={total * 76} h={72} scale={scale} label="Colours">
      {p.items.map((c, i) => (
        <circle key={i} cx={38 + i * 76} cy={36} r="28" fill={hex(c)} stroke="#546e7a" strokeWidth="2" />
      ))}
      {p.blankLast && (
        <g>
          <circle cx={38 + p.items.length * 76} cy={36} r="28" fill="#fff" stroke="#546e7a" strokeWidth="2" strokeDasharray="6 5" />
          <text x={38 + p.items.length * 76} y={47} fontSize="32" fontWeight="700" textAnchor="middle" fill="#78909c">
            ?
          </text>
        </g>
      )}
    </Frame>
  );
}

const RAINBOW = [
  ["Red", "#e53935"],
  ["Orange", "#fb8c00"],
  ["Yellow", "#fdd835"],
  ["Green", "#43a047"],
  ["Blue", "#1e88e5"],
  ["Indigo", "#3949ab"],
  ["Violet", "#8e24aa"],
] as const;

function RainbowPic({ p, scale }: { p: Extract<Picture, { kind: "rainbow" }>; scale: number }) {
  const cx = 150;
  const cy = 148;
  const H = p.labelled ? 208 : 168;
  return (
    <Frame w={300} h={H} scale={scale} label="A rainbow">
      {RAINBOW.map(([, colour], i) => {
        const r = 136 - i * 15;
        return <path key={colour} d={`M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke={colour} strokeWidth="15" />;
      })}
      <ellipse cx="22" cy={cy + 4} rx="26" ry="14" fill="#fff" stroke="#cfd8dc" strokeWidth="2" />
      <ellipse cx="278" cy={cy + 4} rx="26" ry="14" fill="#fff" stroke="#cfd8dc" strokeWidth="2" />
      {p.labelled &&
        RAINBOW.map(([name, colour], i) => {
          const row = i < 4 ? 0 : 1;
          const col = i < 4 ? i : i - 4;
          const x = (i < 4 ? 20 : 58) + col * 66;
          const y = 180 + row * 22;
          return (
            <g key={name}>
              <circle cx={x} cy={y - 4} r="6" fill={colour} />
              <text x={x + 10} y={y} fontSize="13" fontWeight="700" fill={INK}>
                {name}
              </text>
            </g>
          );
        })}
    </Frame>
  );
}

function FlagPic({ p, scale }: { p: Extract<Picture, { kind: "flag" }>; scale: number }) {
  return (
    <Frame w={184} h={p.labelled ? 140 : 114} scale={scale} label="The Nigerian flag: green, white, green">
      <rect x="2" y="2" width="60" height="110" fill="#008751" />
      <rect x="62" y="2" width="60" height="110" fill="#ffffff" />
      <rect x="122" y="2" width="60" height="110" fill="#008751" />
      <rect x="2" y="2" width="180" height="110" fill="none" stroke="#90a4ae" strokeWidth="2" />
      {p.labelled && (
        <text x="92" y="132" fontSize="14" fontWeight="700" textAnchor="middle" fill={INK}>
          Green · White · Green
        </text>
      )}
    </Frame>
  );
}

// ---------- hands and face ----------

function Hand({ fingers }: { fingers: number }) {
  const skin = "#f1c27d";
  const edge = "#a1887f";
  const raisedTop = [20, 12, 20, 32]; // index, middle, ring, little finger
  return (
    <g>
      {raisedTop.map((top, i) => {
        const up = i < fingers;
        const y = up ? top : 58;
        return <rect key={i} x={22 + i * 16} y={y} width="14" height={up ? 72 - top : 24} rx="7" fill={skin} stroke={edge} strokeWidth="2" />;
      })}
      <rect x="22" y="66" width="62" height="62" rx="18" fill={skin} stroke={edge} strokeWidth="2" />
      {fingers >= 5 ? (
        <rect x="2" y="74" width="14" height="46" rx="7" fill={skin} stroke={edge} strokeWidth="2" transform="rotate(-30 9 97)" />
      ) : (
        <ellipse cx="38" cy="100" rx="12" ry="8" fill={skin} stroke={edge} strokeWidth="2" />
      )}
    </g>
  );
}

function HandPic({ p, scale }: { p: Extract<Picture, { kind: "hand" }>; scale: number }) {
  return (
    <Frame w={p.hands === 2 ? 226 : 106} h={134} scale={scale} label={`${p.fingers} fingers raised`}>
      <Hand fingers={p.fingers} />
      {p.hands === 2 && (
        <g transform="translate(226 0) scale(-1 1)">
          <Hand fingers={p.fingers} />
        </g>
      )}
    </Frame>
  );
}

function FacePic({ p, scale }: { p: Extract<Picture, { kind: "face" }>; scale: number }) {
  const show = p.show ?? [];
  const ring = { fill: "none", stroke: "#43a047", strokeWidth: 4, strokeDasharray: "7 4" };
  const H = show.length ? 196 : 172;
  return (
    <Frame w={180} h={H} scale={scale} label="A face">
      <circle cx="26" cy="88" r="13" fill="#ffe0b2" stroke="#8d6e63" strokeWidth="3" />
      <circle cx="154" cy="88" r="13" fill="#ffe0b2" stroke="#8d6e63" strokeWidth="3" />
      <circle cx="90" cy="85" r="62" fill="#ffe0b2" stroke="#8d6e63" strokeWidth="3" />
      {[66, 114].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="74" rx="10" ry="12" fill="#fff" stroke="#333" strokeWidth="2" />
          <circle cx={x} cy="76" r="5" fill="#333" />
        </g>
      ))}
      <ellipse cx="90" cy="97" rx="7" ry="9" fill="#f4b183" stroke="#8d6e63" strokeWidth="2" />
      <path d="M66 119Q90 139 114 119" fill="none" stroke="#c62828" strokeWidth="4" strokeLinecap="round" />
      {show.includes("eyes") && (
        <>
          <ellipse cx="66" cy="74" rx="17" ry="19" {...ring} />
          <ellipse cx="114" cy="74" rx="17" ry="19" {...ring} />
        </>
      )}
      {show.includes("nose") && <ellipse cx="90" cy="97" rx="15" ry="17" {...ring} />}
      {show.includes("mouth") && <rect x="56" y="108" width="68" height="34" rx="16" {...ring} />}
      {show.includes("ears") && (
        <>
          <circle cx="26" cy="88" r="20" {...ring} />
          <circle cx="154" cy="88" r="20" {...ring} />
        </>
      )}
      {show.length > 0 && (
        <text x="90" y="178" fontSize="15" fontWeight="700" textAnchor="middle" fill={GREEN}>
          {show.join(" · ")}
        </text>
      )}
    </Frame>
  );
}

// ---------- cards, letters, scene ----------

function CardsPic({ p, scale }: { p: Extract<Picture, { kind: "cards" }>; scale: number }) {
  const step = 94;
  return (
    <Frame w={p.items.length * step - 10} h={100} scale={scale} label="Pictures to choose from">
      {p.items.map((it, i) => {
        const x = i * step;
        const right = p.ring === i;
        return (
          <g key={i}>
            <Card w={84} h={100} x={x} stroke={right ? GREEN : "#90a4ae"} fill={right ? "#e8f5e9" : "#fff"} />
            <Icon e={it.icon} x={x + 16} y={10} size={52} />
            {it.letter && (
              <g>
                <circle cx={x + 42} cy={82} r="11" fill="#fff" stroke="#546e7a" strokeWidth="2" />
                <text x={x + 42} y={87} fontSize="13" fontWeight="700" textAnchor="middle" fill={INK}>
                  {it.letter}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

function LetterPic({ p, scale }: { p: Extract<Picture, { kind: "letter" }>; scale: number }) {
  return (
    <Frame w={170} h={152} scale={scale} label={`The letter ${p.letter}`}>
      {[22, 75, 128].map((y) => (
        <line key={y} x1="6" x2="164" y1={y} y2={y} stroke="#cfd8dc" strokeWidth="2" strokeDasharray={y === 75 ? "5 5" : undefined} />
      ))}
      <text
        x="85"
        y="128"
        fontSize="150"
        textAnchor="middle"
        fill={p.dotted ? "none" : "#1565c0"}
        stroke={p.dotted ? "#78909c" : "none"}
        strokeWidth="2.5"
        strokeDasharray={p.dotted ? "5 5" : undefined}
      >
        {p.letter}
      </text>
    </Frame>
  );
}

function ScenePic({ p, scale }: { p: Extract<Picture, { kind: "scene" }>; scale: number }) {
  const step = 62;
  return (
    <Frame w={p.icons.length * step + 14} h={78} scale={scale} label="Picture">
      <Card w={p.icons.length * step + 14} h={78} stroke="#cfd8dc" fill="#fafafa" />
      {p.icons.map((e, i) => (
        <Icon key={i} e={e} x={12 + i * step} y={11} size={52} />
      ))}
    </Frame>
  );
}

function TexturePic({ p, scale }: { p: Extract<Picture, { kind: "textures" }>; scale: number }) {
  const step = 76;
  return (
    <Frame w={p.items.length * step + 12} h={92} scale={scale} label="Smooth and ridged counters">
      <Card w={p.items.length * step + 12} h={92} />
      {p.items.map((item, i) => {
        const cx = 18 + i * step + 28;
        return (
          <g key={i}>
            <circle cx={cx} cy={44} r={25} fill={item.texture === "smooth" ? "#dbeafe" : "#d7ccc8"} stroke="#455a64" strokeWidth="2.5" />
            {item.texture === "ridged" && Array.from({ length: 8 }, (_, j) => {
              const angle = (Math.PI * 2 * j) / 8;
              return <line key={j} x1={cx + Math.cos(angle) * 7} y1={44 + Math.sin(angle) * 7} x2={cx + Math.cos(angle) * 21} y2={44 + Math.sin(angle) * 21} stroke="#795548" strokeWidth="2" />;
            })}
          </g>
        );
      })}
    </Frame>
  );
}

function RelationPic({ scale }: { p: Extract<Picture, { kind: "relation" }>; scale: number }) {
  return (
    <Frame w={430} h={142} scale={scale} label="A spoon beside a cup and a spoon inside a cup">
      <Card w={205} h={140} />
      <Card w={205} h={140} x={220} />
      <text x={102} y={24} fontSize="15" fontWeight="700" textAnchor="middle" fill={INK}>BESIDE</text>
      <Icon e="🥄" x={24} y={54} size={54} />
      <Icon e="🥤" x={116} y={54} size={54} />
      <text x={322} y={24} fontSize="15" fontWeight="700" textAnchor="middle" fill={INK}>INSIDE</text>
      <Icon e="🥤" x={290} y={54} size={60} />
      <Icon e="🥄" x={302} y={39} size={36} />
    </Frame>
  );
}

function MeasurePic({ p, scale }: { p: Extract<Picture, { kind: "measure" }>; scale: number }) {
  const max = Math.max(...p.items.map((item) => item.length));
  const width = 40 + max * 30 + 70;
  return (
    <Frame w={width} h={p.items.length * 42 + 12} scale={scale} label="Measuring strips of different lengths">
      <Card w={width} h={p.items.length * 42 + 12} />
      {p.items.map((item, i) => {
        const y = 10 + i * 42;
        return (
          <g key={item.label}>
            <rect x={12} y={y} width={item.length * 30} height={22} rx="3" fill={["#90caf9", "#a5d6a7", "#ffcc80"][i % 3]} stroke="#455a64" strokeWidth="1.5" />
            <text x={20 + item.length * 30} y={y + 16} fontSize="14" fontWeight="700" fill={INK}>{item.label}</text>
          </g>
        );
      })}
    </Frame>
  );
}

export function QuestionPicture({ picture, scale = 1 }: { picture: Picture; scale?: number }) {
  switch (picture.kind) {
    case "count":
      return <CountPic p={picture} scale={scale} />;
    case "compare":
      return <ComparePic p={picture} scale={scale} />;
    case "sum":
      return <SumPic p={picture} scale={scale} />;
    case "groups":
      return <GroupsPic p={picture} scale={scale} />;
    case "sequence":
      return <SequencePic p={picture} scale={scale} />;
    case "shape":
      return <ShapePic p={picture} scale={scale} />;
    case "shapes":
      return <ShapesPic p={picture} scale={scale} />;
    case "mix":
      return <MixPic p={picture} scale={scale} />;
    case "swatches":
      return <SwatchesPic p={picture} scale={scale} />;
    case "rainbow":
      return <RainbowPic p={picture} scale={scale} />;
    case "flag":
      return <FlagPic p={picture} scale={scale} />;
    case "hand":
      return <HandPic p={picture} scale={scale} />;
    case "face":
      return <FacePic p={picture} scale={scale} />;
    case "cards":
      return <CardsPic p={picture} scale={scale} />;
    case "letter":
      return <LetterPic p={picture} scale={scale} />;
    case "scene":
      return <ScenePic p={picture} scale={scale} />;
    case "textures":
      return <TexturePic p={picture} scale={scale} />;
    case "relation":
      return <RelationPic p={picture} scale={scale} />;
    case "measure":
      return <MeasurePic p={picture} scale={scale} />;
  }
}

// An option that is only emoji (colours, shapes, animals) is drawn as a picture instead of tiny text.
export function OptionLabel({ text, lower }: { text: string; lower: boolean }) {
  if (!lower || !emojiOnly(text)) return <>{text}</>;
  const icons = graphemes(text).filter(isEmoji);
  const size = 34;
  return (
    <svg
      role="img"
      aria-label={text}
      viewBox={`0 0 ${icons.length * size} ${size}`}
      width={icons.length * size}
      height={size}
      style={{ display: "inline-block", verticalAlign: "middle" }}
    >
      {icons.map((e, i) => (
        <Icon key={i} e={e} x={i * size + 1} y={1} size={size - 2} />
      ))}
    </svg>
  );
}

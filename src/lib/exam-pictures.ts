// Picture engine for the lower-class exam papers (Creche, KG, Nursery).
//
// The pictures are worked out from the question's own text and options each time they are shown,
// so a picture can never disagree with the question, and nothing extra is stored in the database.
// Question pictures are meant for the pupils and are what gets printed. Answer pictures are only
// built when the caller sets `withAnswers`, which only the admin, manager and assigned-teacher
// screens do (the same people who already see the correct answers). Printing never sets it.

export type Group = { icon: string; n: number };
export type ShapeName = "triangle" | "square" | "rectangle" | "circle";

export type Picture =
  | { kind: "count"; groups: Group[]; numbered?: boolean }
  | { kind: "compare"; a: Group; b: Group; winner?: "A" | "B" | "same" }
  | { kind: "sum"; op: "+" | "-"; a: Group; b: Group; result?: number }
  | { kind: "groups"; icon: string; per: number; times: number; total?: boolean }
  | { kind: "sequence"; cells: { text: string; blank: boolean }[]; filled?: boolean }
  | { kind: "shape"; shape: ShapeName; mark?: "sides" | "corners" }
  | { kind: "shapes"; items: { shape: ShapeName; letter: string }[] }
  | { kind: "mix"; a: string; b: string; result?: string }
  | { kind: "swatches"; items: string[]; blankLast?: boolean }
  | { kind: "rainbow"; labelled?: boolean }
  | { kind: "flag"; labelled?: boolean }
  | { kind: "hand"; fingers: number; hands: number }
  | { kind: "face"; show?: string[] }
  | { kind: "cards"; items: { icon: string; letter?: string }[]; ring?: number }
  | { kind: "letter"; letter: string; dotted: boolean }
  | { kind: "scene"; icons: string[] }
  | { kind: "textures"; items: { texture: "smooth" | "ridged" }[] }
  | { kind: "relation"; relation: "spoon-beside-and-inside-cup" }
  | { kind: "measure"; items: { length: number; label: string }[] };

export type QuestionInput = {
  className: string | null | undefined;
  text: string;
  options?: (string | null | undefined)[]; // A to D
  correct?: string | null; // "A" to "D" (teacher and admin views only)
  guide?: string | null; // marking guide, e.g. "Answer: 3, 5" (teacher and admin views only)
  withAnswers?: boolean; // true only on screens that already show the answers; printing never sets it
};

export type QuestionView = {
  text: string; // the question wording to show (picture emoji removed)
  picture: Picture | null;
  answerPicture: Picture | null; // only filled when answers were passed in
  lower: boolean; // true for Creche, KG and Nursery classes
};

export const COLOUR_HEX: Record<string, string> = {
  red: "#e53935",
  yellow: "#fdd835",
  blue: "#1e88e5",
  green: "#43a047",
  orange: "#fb8c00",
  purple: "#8e24aa",
  pink: "#ec407a",
  brown: "#795548",
  black: "#212121",
  white: "#ffffff",
};

const EMOJI_NAME: Record<string, string> = {
  "🍎": "apple",
  "🍌": "banana",
  "🥭": "mango",
  "🍊": "orange",
  "🐶": "dog",
  "🐱": "cat",
  "🐔": "hen",
  "🐄": "cow",
  "🐦": "bird",
  "🐟": "fish",
  "🚗": "car",
  "🐘": "elephant",
  "🐜": "ant",
};

const NOUN_ICON: Record<string, string> = {
  apple: "🍎", apples: "🍎",
  star: "⭐", stars: "⭐",
  heart: "❤", hearts: "❤",
  orange: "🍊", oranges: "🍊",
  banana: "🍌", bananas: "🍌",
  mango: "🥭", mangoes: "🥭",
  fish: "🐟",
  ball: "⚽", balls: "⚽",
  cup: "🥤", cups: "🥤",
  finger: "✋", fingers: "✋",
  stone: "🪨", stones: "🪨",
  block: "🧱", blocks: "🧱",
  car: "🚗", cars: "🚗",
  bus: "🚌", buses: "🚌",
  book: "📘", books: "📘",
  shoe: "👞", shoes: "👞",
  sandal: "🩴", sandals: "🩴",
  hat: "🎩", shirt: "👕",
  head: "👤", foot: "🦶", feet: "🦶", hand: "✋", ear: "👂", ears: "👂",
  cow: "🐄", hen: "🐔", dog: "🐶", cat: "🐱",
  bell: "🔔", blanket: "🛏️",
  sun: "☀️", baby: "👶",
  angry: "😠", sleepy: "😴", happy: "😊", hungry: "😋",
  red: "🔴", blue: "🔵", green: "🟢", yellow: "🟡",
  circle: "⭕", triangle: "🔺", square: "⬛", rectangle: "▭",
  dot: "⚫", button: "🔘", shell: "🐚", spoon: "🥄",
  bird: "🐦", goat: "🐐", ant: "🐜", fly: "🪰", lizard: "🦎", elephant: "🐘",
  table: "🪑", chair: "🪑", bag: "🎒", market: "🛒", school: "🏫", yam: "🍠", rain: "🌧️",
  fan: "🪭", sock: "🧦", cap: "🧢", tap: "🚰", map: "🗺️", pen: "🖊️",
  sponge: "🧽", pillow: "🛏️", drum: "🥁", mouse: "🐭", sheep: "🐑", duck: "🦆", horse: "🐴",
  eye: "👁️", sad: "😢", tired: "🥱", run: "🏃", jump: "🦘",
  bean: "🫘", beans: "🫘", crayon: "🖍️", crayons: "🖍️", bead: "📿", beads: "📿",
  marble: "🔵", marbles: "🔵", guava: "🍐", guavas: "🍐", date: "🌴", dates: "🌴",
  ribbon: "🎀", string: "🧵", straw: "🥤", bottle: "🍼", bowl: "🥣", bowls: "🥣",
  balloon: "🎈", balloons: "🎈", plate: "🍽️", plates: "🍽️", key: "🔑", keys: "🔑",
  teddy: "🧸", ice: "🧊", cold: "❄️", hot: "🔥", night: "🌙", morning: "🌅",
  afternoon: "☀️", parents: "👨‍👩‍👧‍👦", toys: "🧸", teacher: "🧑‍🏫",
  friend: "🤝", pawpaw: "🍈", leaf: "🍃", tree: "🌳", mop: "🧹", bed: "🛏️",
  mat: "🧘", calf: "🐄", puppy: "🐶", chick: "🐥", knee: "🦵", pond: "🪷",
  kennel: "🐕", nest: "🪺", stable: "🐴", umbrella: "☂️", sunshine: "☀️",
  snow: "❄️", lunch: "🍱", lunchtime: "🍱", soup: "🥣", clothes: "👕",
  lock: "🔒", farm: "🚜", rope: "🪢", pencil: "✏️", counter: "🔵", counters: "🔵",
};

const SHAPE_WORDS: ShapeName[] = ["triangle", "square", "rectangle", "circle"];
const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};

const LOWER_CLASS = /^(creche|kg\s*\d|nursery\s*\d)/i;

export function isLowerClass(name: string | null | undefined): boolean {
  return !!name && LOWER_CLASS.test(name.trim());
}

// ---------- emoji helpers ----------

let segmenter: Intl.Segmenter | null = null;
export function graphemes(s: string): string[] {
  segmenter ??= new Intl.Segmenter("en", { granularity: "grapheme" });
  return Array.from(segmenter.segment(s), (x) => x.segment);
}

// Built from a string so older compile targets do not reject the Unicode property escape.
const PICTO = new RegExp("\\p{Extended_Pictographic}", "u");
export function isEmoji(g: string): boolean {
  return PICTO.test(g);
}

export function normEmoji(g: string): string {
  return g.replace(/\uFE0F/g, "");
}

function emojiIn(s: string): string[] {
  return graphemes(s).filter(isEmoji).map(normEmoji);
}

export function stripEmoji(s: string): string {
  return graphemes(s)
    .filter((g) => !isEmoji(g))
    .join("")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,?!)])/g, "$1")
    .trim();
}

export function emojiOnly(s: string): boolean {
  return s.trim() !== "" && stripEmoji(s) === "" && emojiIn(s).length > 0;
}

function groupsFrom(s: string): Group[] {
  const out: Group[] = [];
  for (const e of emojiIn(s)) {
    const last = out[out.length - 1];
    if (last && last.icon === e) last.n += 1;
    else out.push({ icon: e, n: 1 });
  }
  return out;
}

function singleGroup(s: string): Group | null {
  if (!emojiOnly(s)) return null;
  const g = groupsFrom(s);
  return g.length === 1 ? g[0] : null;
}

function parseAnswers(guide: string | null | undefined): string[] {
  if (!guide) return [];
  return guide
    .replace(/^\s*Answer:\s*/i, "")
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

// ---------- rules ----------

type Ctx = {
  text: string;
  opts: string[];
  known: string[]; // the correct answer(s), when the caller supplied them
};
type Out = { text?: string; picture?: Picture | null; answerPicture?: Picture | null };
type Rule = (c: Ctx) => Out | null;

const ruleCount: Rule = (c) => {
  const m = /^(Count (?:the \w+|and write the number)\.)\s*(.+)$/i.exec(c.text);
  if (!m || stripEmoji(m[2]) !== "") return null;
  const groups = groupsFrom(m[2]);
  if (!groups.length) return null;
  return {
    text: m[1],
    picture: { kind: "count", groups },
    answerPicture: { kind: "count", groups, numbered: true },
  };
};

const ruleCompare: Rule = (c) => {
  const m = /^(Which group has (MORE|FEWER)\?)\s+A:\s*(.+?)\s+B:\s*(.+)$/i.exec(c.text);
  if (!m) return null;
  const a = singleGroup(m[3]);
  const b = singleGroup(m[4]);
  if (!a || !b) return null;
  const more = m[2].toUpperCase() === "MORE";
  const winner = a.n === b.n ? "same" : a.n > b.n === more ? "A" : "B";
  return {
    text: m[1],
    picture: { kind: "compare", a, b },
    answerPicture: { kind: "compare", a, b, winner },
  };
};

const ruleSum: Rule = (c) => {
  let op: "+" | "-" = "+";
  let m = /^(.+?)\s*\+\s*(.+?)\s*=\s*(.*)$/.exec(c.text);
  if (!m) {
    op = "-";
    m = /^(.+?)\s+take away\s+(.+?)\s*=\s*(.*)$/i.exec(c.text);
  }
  if (!m) return null;
  const a = singleGroup(m[1]);
  const b = singleGroup(m[2]);
  if (!a || !b || (op === "-" && b.n > a.n)) return null;
  const result = op === "+" ? a.n + b.n : a.n - b.n;
  return {
    text: `${a.n} ${op === "+" ? "+" : "take away"} ${b.n} = ${m[3]}`.trim(),
    picture: { kind: "sum", op, a, b },
    answerPicture: { kind: "sum", op, a, b, result },
  };
};

const ruleWordSum: Rule = (c) => {
  const m = /(\d+)\s+([a-z]+)\s*([+−-])\s*(\d+)\s+\2\b/i.exec(c.text);
  if (!m) return null;
  const icon = NOUN_ICON[m[2].toLowerCase()];
  const x = Number(m[1]);
  const y = Number(m[4]);
  if (!icon || x > 20 || y > 20) return null;
  const op: "+" | "-" = m[3] === "+" ? "+" : "-";
  if (op === "-" && y > x) return null;
  const a = { icon, n: x };
  const b = { icon, n: y };
  return {
    text: stripEmoji(c.text),
    picture: { kind: "sum", op, a, b },
    answerPicture: { kind: "sum", op, a, b, result: op === "+" ? x + y : x - y },
  };
};

const ruleGroups: Rule = (c) => {
  const m = /^(\d+) groups of (\d+):\s*(.+?)\s*=\s*(.*)$/i.exec(c.text);
  if (!m) return null;
  const times = Number(m[1]);
  const per = Number(m[2]);
  const groups = groupsFrom(m[3]);
  if (groups.length !== 1 || groups[0].n !== times * per || times > 6 || per > 10) return null;
  const icon = groups[0].icon;
  return {
    text: `${times} groups of ${per} = ${m[4]}`.trim(),
    picture: { kind: "groups", icon, per, times },
    answerPicture: { kind: "groups", icon, per, times, total: true },
  };
};

const ruleWriteRange: Rule = (c) => {
  const m = /^Write the numbers (?:from )?(\d+) to (\d+)\.?$/i.exec(c.text);
  if (!m) return null;
  const from = Number(m[1]);
  const to = Number(m[2]);
  if (!(to > from) || to - from > 11) return null;
  const nums = Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  return {
    picture: { kind: "sequence", cells: nums.map(() => ({ text: "", blank: true })) },
    answerPicture: {
      kind: "sequence",
      filled: true,
      cells: nums.map((t) => ({ text: t, blank: true })),
    },
  };
};

const isBlank = (t: string) => /^_+$/.test(t);

const ruleSequence: Rule = (c) => {
  const m =
    /^(Missing number:|Next number:|What number is missing\?|What number comes next\?|Write the missing (?:numbers|letters)\.|Count in (?:twos|tens|fives|ones)[:.])\s*(.+)$/i.exec(
      c.text
    );
  if (!m) return null;
  const tokens = m[2]
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length < 3 || tokens.length > 12) return null;
  const blanks = tokens.filter(isBlank).length;
  if (!blanks || tokens.some((t) => !isBlank(t) && t.length > 3)) return null;
  const cells = tokens.map((t) => ({ text: isBlank(t) ? "" : t, blank: isBlank(t) }));
  let answerPicture: Picture | null = null;
  if (c.known.length === blanks) {
    let k = 0;
    answerPicture = {
      kind: "sequence",
      filled: true,
      cells: cells.map((cell) => (cell.blank ? { text: c.known[k++], blank: true } : cell)),
    };
  }
  return { text: m[1], picture: { kind: "sequence", cells }, answerPicture };
};

const ruleBeforeAfter: Rule = (c) => {
  const m = /comes (after|before)\s+([A-Za-z0-9]{1,2})\b/i.exec(c.text);
  if (!m) return null;
  const after = m[1].toLowerCase() === "after";
  const given = { text: m[2], blank: false };
  const gap = { text: "", blank: true };
  const picture: Picture = { kind: "sequence", cells: after ? [given, gap] : [gap, given] };
  let answerPicture: Picture | null = null;
  if (c.known.length === 1) {
    const filled = { text: c.known[0], blank: true };
    answerPicture = { kind: "sequence", filled: true, cells: after ? [given, filled] : [filled, given] };
  }
  return { text: stripEmoji(c.text), picture, answerPicture };
};

const ruleShapeCount: Rule = (c) => {
  const m = /^How many (sides|corners) has an? (triangle|square|rectangle)\b/i.exec(c.text);
  if (!m) return null;
  const shape = m[2].toLowerCase() as ShapeName;
  const mark = m[1].toLowerCase() === "sides" ? "sides" : "corners";
  return {
    text: stripEmoji(c.text),
    picture: { kind: "shape", shape },
    answerPicture: { kind: "shape", shape, mark },
  };
};

const ruleShapeWords: Rule = (c) => {
  if (!/\bshape\b/i.test(c.text)) return null;
  const four = c.opts.slice(0, 4).map((o) => o.toLowerCase());
  const first = four.length === 4 && four.every((o) => (SHAPE_WORDS as string[]).includes(o))
    ? four
    : c.opts.slice(0, 3).map((o) => o.toLowerCase());
  if (first.length < 3 || !first.every((o) => (SHAPE_WORDS as string[]).includes(o))) return null;
  return {
    text: stripEmoji(c.text),
    picture: {
      kind: "shapes",
      items: first.map((o, i) => ({ shape: o as ShapeName, letter: "ABC"[i] })),
    },
  };
};

// Options that are themselves pictures (colours, shapes, animals): draw them in the options and
// remove the duplicate emoji from the wording.
const ruleOptionPictures: Rule = (c) => {
  if (c.opts.length < 3 || !c.opts.slice(0, 3).every(emojiOnly)) return null;
  if (stripEmoji(c.text) === c.text) return null;
  const parts = graphemes(c.text);
  let end = parts.length;
  while (end > 0 && (isEmoji(parts[end - 1]) || /\s/.test(parts[end - 1]))) end -= 1;
  const text = parts.slice(0, end).join("").trim();
  return text ? { text } : null;
};

const ruleMix: Rule = (c) => {
  const m = /^Mix\s+\S+\s+(\w+)\s+and\s+\S+\s+(\w+)\s+to get/i.exec(c.text);
  if (!m) return null;
  const a = m[1].toLowerCase();
  const b = m[2].toLowerCase();
  if (!COLOUR_HEX[a] || !COLOUR_HEX[b]) return null;
  const result = c.known[0]?.toLowerCase();
  return {
    text: stripEmoji(c.text),
    picture: { kind: "mix", a, b },
    answerPicture: result && COLOUR_HEX[result] ? { kind: "mix", a, b, result } : null,
  };
};

const rulePrimary: Rule = (c) => {
  if (!/^The three primary colours are red, blue and/i.test(c.text)) return null;
  const third = c.known[0]?.toLowerCase();
  return {
    text: stripEmoji(c.text),
    picture: { kind: "swatches", items: ["red", "blue"], blankLast: true },
    answerPicture:
      third && COLOUR_HEX[third] ? { kind: "swatches", items: ["red", "blue", third] } : null,
  };
};

const ruleRainbow: Rule = (c) => {
  if (!/rainbow/i.test(c.text)) return null;
  const draws = /^Name (two|three) colours of the rainbow/i.test(c.text);
  return {
    text: stripEmoji(c.text),
    picture: draws ? { kind: "rainbow" } : null,
    answerPicture: { kind: "rainbow", labelled: true },
  };
};

const ruleFlag: Rule = (c) => {
  if (!/flag/i.test(c.text) || !/(colours|stripes)/i.test(c.text)) return null;
  return { text: stripEmoji(c.text), picture: null, answerPicture: { kind: "flag", labelled: true } };
};

const ruleFingers: Rule = (c) => {
  let m = /fingers\b.*\bon (one|two) hands?/i.exec(c.text);
  if (m) {
    return {
      text: stripEmoji(c.text),
      picture: { kind: "hand", fingers: 5, hands: m[1].toLowerCase() === "two" ? 2 : 1 },
    };
  }
  m = /^Show me (\w+) fingers?/i.exec(c.text);
  if (!m) return null;
  const n = NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return {
    text: stripEmoji(c.text),
    picture: null,
    answerPicture: { kind: "hand", fingers: n, hands: 1 },
  };
};

const ruleFace: Rule = (c) => {
  const count = /^How many (eyes|noses) do we have/i.exec(c.text);
  if (count) {
    return {
      text: stripEmoji(c.text),
      picture: { kind: "face" },
      answerPicture: { kind: "face", show: [count[1].toLowerCase() === "eyes" ? "eyes" : "nose"] },
    };
  }
  if (!/^Point to your /i.test(c.text)) return null;
  const parts = Array.from(
    new Set(
      (c.text.match(/\b(eyes?|nose|mouth|ears?)\b/gi) ?? []).map((p) => {
        const w = p.toLowerCase();
        return w.startsWith("eye") ? "eyes" : w.startsWith("ear") ? "ears" : w;
      })
    )
  );
  if (!parts.length) return null;
  return { text: stripEmoji(c.text), picture: null, answerPicture: { kind: "face", show: parts } };
};

const ruleOdd: Rule = (c) => {
  const m = /^(Which one (?:is different|does NOT belong)\?)\s*(.+)$/i.exec(c.text);
  if (!m || !emojiOnly(m[2])) return null;
  const icons = emojiIn(m[2]);
  if (icons.length < 3 || icons.length > 4) return null;
  if (c.opts.slice(0, 3).some(emojiOnly)) return null; // the options already are the pictures
  const lower = c.opts.map((o) => o.toLowerCase());
  const items: { icon: string; letter?: string }[] = [];
  for (const icon of icons) {
    const name = EMOJI_NAME[icon];
    const at = name ? lower.indexOf(name) : -1;
    if (at < 0) return null;
    items.push({ icon, letter: "ABCD"[at] });
  }
  const answerName = c.known[0]?.toLowerCase();
  const answerAt = items.findIndex((it) => EMOJI_NAME[it.icon] === answerName);
  return {
    text: m[1],
    picture: { kind: "cards", items },
    answerPicture: answerAt >= 0 ? { kind: "cards", items, ring: answerAt } : null,
  };
};

const ruleLetter: Rule = (c) => {
  const m = /^Write or trace the letter ([A-Za-z])\./i.exec(c.text);
  if (!m) return null;
  const letter = m[1];
  return {
    picture: { kind: "letter", letter, dotted: true },
    answerPicture: { kind: "letter", letter, dotted: false },
  };
};

// Anything else that ends with emoji: show them as one clear picture instead of tiny text emoji.
const ruleScene: Rule = (c) => {
  const parts = graphemes(c.text);
  let end = parts.length;
  while (end > 0 && (isEmoji(parts[end - 1]) || /\s/.test(parts[end - 1]))) end -= 1;
  if (end === 0 || end === parts.length) return null;
  const text = parts.slice(0, end).join("").trim();
  // Emoji in the middle of the sentence belong to its meaning ("Which is bigger? 🐘 or 🐜"): leave it alone.
  if (emojiIn(text).length > 0) return null;
  const icons = Array.from(new Set(emojiIn(parts.slice(end).join("")))).filter((e) => e !== "⭕");
  return { text, picture: icons.length ? { kind: "scene", icons: icons.slice(0, 4) } : null };
};

// A plain sum with small numbers ("2 + 3 = ___", "8 − 3 = ___"): show it as counters. Two colours
// for adding so the child can tell the groups apart; taking away crosses out the counters.
// The pupil still has to count them, so the picture never gives the answer.
const ruleBareSum: Rule = (c) => {
  const m = /^(\d{1,2})\s*([+−–-])\s*(\d{1,2})\s*=\s*(?:_+|\.{2,}|\?)?\s*$/.exec(c.text);
  if (!m) return null;
  const x = Number(m[1]);
  const y = Number(m[3]);
  const op: "+" | "-" = m[2] === "+" ? "+" : "-";
  if (x < 1 || y < 1 || x > 10 || y > 10) return null;
  if (op === "+" && x + y > 12) return null;
  if (op === "-" && y > x) return null;
  const a = { icon: "🔵", n: x };
  const b = { icon: op === "+" ? "🔴" : "🔵", n: y };
  return {
    picture: { kind: "sum", op, a, b },
    answerPicture: { kind: "sum", op, a, b, result: op === "+" ? x + y : x - y },
  };
};

// "Count from 1 to 10 aloud." shows the numbers in a row for the teacher and pupil to point along.
const ruleCountAloud: Rule = (c) => {
  const m = /^Count from (\d+) to (\d+) aloud\.?$/i.exec(c.text);
  if (!m) return null;
  const from = Number(m[1]);
  const to = Number(m[2]);
  if (!(to > from) || to - from > 11) return null;
  const cells = Array.from({ length: to - from + 1 }, (_, i) => ({ text: String(from + i), blank: false }));
  return { picture: { kind: "sequence", cells } };
};

// "We see with our ___": a plain face for the question; the part is ringed only on the answer picture.
const SENSE_PART: Record<string, string> = { see: "eyes", hear: "ears", smell: "nose" };
const ruleSenses: Rule = (c) => {
  const m =
    /^We (see|hear|smell) with our\b/i.exec(c.text) ??
    /^We use our\s*_+\s*to (see|hear|smell)\b/i.exec(c.text) ??
    /^What do we use to (see|hear|smell)\?/i.exec(c.text);
  if (!m) return null;
  const part = SENSE_PART[m[1].toLowerCase()];
  return {
    text: stripEmoji(c.text),
    picture: { kind: "face" },
    answerPicture: { kind: "face", show: [part] },
  };
};

// "Which one is bigger? 🐘 or 🐜": two large picture cards instead of tiny inline emoji.
const ruleBigger: Rule = (c) => {
  const m = /^(Which one is (?:bigger|smaller)\?)\s*(\S+)\s+or\s+(\S+)\s*$/i.exec(c.text);
  if (!m || !emojiOnly(m[2]) || !emojiOnly(m[3])) return null;
  const items = [{ icon: emojiIn(m[2])[0] }, { icon: emojiIn(m[3])[0] }];
  const name = c.known[0]?.toLowerCase();
  const at = items.findIndex((it) => EMOJI_NAME[it.icon] === name);
  return {
    text: m[1],
    picture: { kind: "cards", items },
    answerPicture: at >= 0 ? { kind: "cards", items, ring: at } : null,
  };
};

// Text-first lower-class questions are common in the database. Convert their described
// objects into clear drawings instead of requiring emoji to be embedded in the question text.
function singularNoun(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.endsWith("ies") && NOUN_ICON[w.slice(0, -3) + "y"]) return w.slice(0, -3) + "y";
  if (w.endsWith("es") && NOUN_ICON[w.slice(0, -2)]) return w.slice(0, -2);
  if (w.endsWith("s") && NOUN_ICON[w.slice(0, -1)]) return w.slice(0, -1);
  return w;
}

function smallNumber(value: string): number {
  const n = Number(value);
  if (Number.isInteger(n)) return n;
  return NUMBER_WORDS[value.toLowerCase()] ?? NaN;
}

const ruleTextCount: Rule = (c) => {
  const m = /^Count (?:the|these) ([a-z]+)(?: in (?:this|the) group)?\s*:\s*(.+?)(?:\s+How many\b.*)?$/i.exec(c.text.trim());
  if (!m) return null;
  const noun = singularNoun(m[1]);
  const icon = NOUN_ICON[noun];
  if (!icon) return null;
  const count = (m[2].match(new RegExp(`\\b${noun}s?\\b`, "gi")) ?? []).length;
  if (count < 1 || count > 20) return null;
  const groups = [{ icon, n: count }];
  return {
    text: m[0].slice(0, m[0].indexOf(":")).trim(),
    picture: { kind: "count", groups },
    answerPicture: { kind: "count", groups, numbered: true },
  };
};

const ruleTextCompare: Rule = (c) => {
  const m = /(?:Group|Tower) (?:A|1) has (\d+) ([a-z]+)[,.]\s*(?:Group|Tower) (?:B|2) has (\d+) ([a-z]+)[,.]?/i.exec(c.text);
  if (!m) return null;
  const nounA = singularNoun(m[2]);
  const nounB = singularNoun(m[4]);
  if (nounA !== nounB || !NOUN_ICON[nounA]) return null;
  const aN = Number(m[1]);
  const bN = Number(m[3]);
  if (aN < 1 || bN < 1 || aN > 20 || bN > 20) return null;
  const a = { icon: NOUN_ICON[nounA], n: aN };
  const b = { icon: NOUN_ICON[nounA], n: bN };
  const more = /more|taller|larger|bigger/i.test(c.text);
  const fewer = /fewer|less|shorter|smaller/i.test(c.text);
  const winner = more ? (aN === bN ? "same" : aN > bN ? "A" : "B") :
    fewer ? (aN === bN ? "same" : aN < bN ? "A" : "B") : undefined;
  return {
    picture: { kind: "compare", a, b },
    answerPicture: winner ? { kind: "compare", a, b, winner } : null,
  };
};

const ruleStorySum: Rule = (c) => {
  const m = /There (?:are|is) (\d+|one|two|three|four|five|six|seven|eight|nine|ten) ([a-z]+)\.\s*(Add|take away|remove) (\d+|one|two|three|four|five|six|seven|eight|nine|ten) (?:more )?([a-z]+)\.?/i.exec(c.text);
  if (!m) return null;
  const nounA = singularNoun(m[2]);
  const nounB = singularNoun(m[5]);
  const icon = NOUN_ICON[nounA];
  const x = smallNumber(m[1]);
  const y = smallNumber(m[4]);
  if (!icon || nounA !== nounB || !Number.isInteger(x) || !Number.isInteger(y) || x < 1 || y < 1 || x > 10 || y > 10) return null;
  const op: "+" | "-" = /^add$/i.test(m[3]) ? "+" : "-";
  if ((op === "-" && y > x) || (op === "+" && x + y > 12)) return null;
  const a = { icon, n: x };
  const b = { icon, n: y };
  const result = op === "+" ? x + y : x - y;
  return {
    text: stripEmoji(c.text),
    picture: { kind: "sum", op, a, b },
    answerPicture: { kind: "sum", op, a, b, result },
  };
};

const ruleWordOptionPictures: Rule = (c) => {
  if (!/\b(which word|which animal|which object|which colour|which color|which vehicle|which body part|which one is not an animal|which one can fly)\b/i.test(c.text)) return null;
  const options = c.opts.slice(0, 4);
  if (options.length < 3) return null;
  const items = options.map((option, index) => {
    const word = singularNoun(option);
    const icon = NOUN_ICON[word];
    return icon ? { icon, letter: "ABCD"[index] } : null;
  });
  if (items.some((item) => !item)) return null;
  const answerIndex = c.known.length ? options.findIndex((option) => option.toLowerCase() === c.known[0].toLowerCase()) : -1;
  return {
    picture: { kind: "cards", items: items as { icon: string; letter: string }[] },
    answerPicture: answerIndex >= 0
      ? { kind: "cards", items: items as { icon: string; letter: string }[], ring: answerIndex }
      : null,
  };
};

const ruleCountFromPrompt: Rule = (c) => {
  if (!/count|how many|which number matches/i.test(c.text) || /not red|not (?:a )?red/i.test(c.text)) return null;
  const matches = c.text.matchAll(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\s+(?:(red|blue|green|yellow|orange|purple|pink)\s+)?(?:real\s+)?([a-z]+)\b/gi);
  for (const match of matches) {
    const noun = singularNoun(match[3]);
    const colour = match[2]?.toLowerCase();
    const icon = colour && noun === "ball" ? NOUN_ICON[colour] : NOUN_ICON[noun];
    const n = smallNumber(match[1]);
    if (!icon || !Number.isInteger(n) || n < 1 || n > 20) continue;
    return { picture: { kind: "count", groups: [{ icon, n }] } };
  }
  return null;
};

const ruleColourBallRow: Rule = (c) => {
  if (!/how many (?:real )?balls? (?:are|is) in the row/i.test(c.text)) return null;
  const colours = [...c.text.matchAll(/(?:one|1) (red|blue|green|yellow) balls?/gi)].map((m) => m[1].toLowerCase());
  if (colours.length < 2) return null;
  return { picture: { kind: "count", groups: colours.map((colour) => ({ icon: NOUN_ICON[colour], n: 1 })) } };
};

const ruleDotRows: Rule = (c) => {
  const m = /first row has (\d+) dots? and the second row has (\d+) dots?/i.exec(c.text);
  if (!m || !/altogether|in all/i.test(c.text)) return null;
  const x = Number(m[1]), y = Number(m[2]);
  if (x < 1 || y < 1 || x > 12 || y > 12 || x + y > 20) return null;
  const a = { icon: "⚫", n: x }, b = { icon: "⚫", n: y };
  return { picture: { kind: "sum", op: "+", a, b }, answerPicture: { kind: "sum", op: "+", a, b, result: x + y } };
};

const ruleNaturalMath: Rule = (c) => {
  const m = /(?:What is|What is the answer to)\s*(\d+)\s*(\+|−|-|take away)\s*(\d+)\??/i.exec(c.text);
  if (!m) return null;
  const x = Number(m[1]), y = Number(m[3]);
  const op: "+" | "-" = m[2] === "+" ? "+" : "-";
  if (x < 1 || y < 1 || x > 20 || y > 20 || (op === "-" && y > x) || (op === "+" && x + y > 20)) return null;
  const a = { icon: "🔵", n: x }, b = { icon: "🔴", n: y };
  return { picture: { kind: "sum", op, a, b }, answerPicture: { kind: "sum", op, a, b, result: op === "+" ? x + y : x - y } };
};

const ruleNumberWord: Rule = (c) => {
  const m = /Which word names (?:the numeral|the number)?\s*(\d+)\?/i.exec(c.text);
  if (!m) return null;
  return { picture: { kind: "sequence", cells: [{ text: m[1], blank: false }] } };
};

const ruleNaturalStory: Rule = (c) => {
  let m = /(?:A child|[A-Z][a-z]+) has (\d+) ([a-z]+) and gets (\d+) more/i.exec(c.text);
  if (m) {
    const icon = NOUN_ICON[singularNoun(m[2])], x = Number(m[1]), y = Number(m[3]);
    if (icon && x > 0 && y > 0 && x <= 20 && y <= 20 && x + y <= 20) {
      const a = { icon, n: x }, b = { icon, n: y };
      return { picture: { kind: "sum", op: "+", a, b }, answerPicture: { kind: "sum", op: "+", a, b, result: x + y } };
    }
  }

  m = /There are (\d+) ([a-z]+)(?: on [^.]+)?\.\s*(\w+) are given away/i.exec(c.text);
  if (!m) m = /There are (\d+) ([a-z]+)(?: on [^.]+)?\.\s*(\w+) fly away/i.exec(c.text);
  if (m) {
    const icon = NOUN_ICON[singularNoun(m[2])], x = Number(m[1]), y = smallNumber(m[3]);
    if (icon && x > 0 && y > 0 && x <= 20 && y <= 20 && y <= x) {
      const a = { icon, n: x }, b = { icon, n: y };
      return { picture: { kind: "sum", op: "-", a, b }, answerPicture: { kind: "sum", op: "-", a, b, result: x - y } };
    }
  }

  m = /([A-Z][a-z]+) has (\d+) ([a-z]+)\.\s*[A-Z][a-z]+ has (\d+) ([a-z]+)\.\s*How many more/i.exec(c.text);
  if (m && singularNoun(m[3]) === singularNoun(m[5])) {
    const icon = NOUN_ICON[singularNoun(m[3])], x = Number(m[2]), y = Number(m[4]);
    if (icon && x > y && x <= 20 && y > 0) {
      const a = { icon, n: x }, b = { icon, n: y };
      return { picture: { kind: "sum", op: "-", a, b }, answerPicture: { kind: "sum", op: "-", a, b, result: x - y } };
    }
  }
  return null;
};

const ruleMixedAddition: Rule = (c) => {
  const m = /There are (\d+) ([a-z]+) and (\d+) ([a-z]+).*altogether/i.exec(c.text);
  if (!m) return null;
  const iconA = NOUN_ICON[singularNoun(m[2])], iconB = NOUN_ICON[singularNoun(m[4])];
  const x = Number(m[1]), y = Number(m[3]);
  if (!iconA || !iconB || x < 1 || y < 1 || x > 10 || y > 10 || x + y > 20) return null;
  const a = { icon: iconA, n: x }, b = { icon: iconB, n: y };
  return { picture: { kind: "sum", op: "+", a, b }, answerPicture: { kind: "sum", op: "+", a, b, result: x + y } };
};

const ruleRepeatedGroups: Rule = (c) => {
  const m = /(\d+|one|two|three|four|five|six|seven|eight|nine|ten) bowls? have (\d+|one|two|three|four|five|six|seven|eight|nine|ten) ([a-z]+) in each bowl/i.exec(c.text);
  if (!m) return null;
  const times = smallNumber(m[1]), per = smallNumber(m[2]), icon = NOUN_ICON[singularNoun(m[3])];
  if (!icon || times < 2 || times > 6 || per < 1 || per > 10) return null;
  return { picture: { kind: "groups", icon, per, times }, answerPicture: { kind: "groups", icon, per, times, total: true } };
};

const ruleBowlCompare: Rule = (c) => {
  const m = /One bowl has (\d+) ([a-z]+)\.\s*Another bowl has (\d+) ([a-z]+)/i.exec(c.text);
  if (!m) return null;
  const noun = singularNoun(m[2]);
  if (noun !== singularNoun(m[4]) || !NOUN_ICON[noun]) return null;
  const a = { icon: NOUN_ICON[noun], n: Number(m[1]) }, b = { icon: NOUN_ICON[noun], n: Number(m[3]) };
  if (a.n < 1 || b.n < 1 || a.n > 20 || b.n > 20) return null;
  const winner = /more/i.test(c.text) ? (a.n === b.n ? "same" : a.n > b.n ? "A" : "B") : undefined;
  return { picture: { kind: "compare", a, b }, answerPicture: winner ? { kind: "compare", a, b, winner } : null };
};

const ruleColorPattern: Rule = (c) => {
  const m = /(?:Complete the pattern:|colour pattern goes)\s*((?:(?:red|blue|green|yellow|orange|purple|pink),?\s*){3,8})(?:__|_+|\.\.\.)/i.exec(c.text);
  if (!m) return null;
  const items = m[1].match(/red|blue|green|yellow|orange|purple|pink/gi) ?? [];
  if (items.length < 3) return null;
  return { picture: { kind: "swatches", items, blankLast: true } };
};

const RULES: Rule[] = [
  ruleTextCompare,
  ruleBowlCompare,
  ruleStorySum,
  ruleNaturalStory,
  ruleMixedAddition,
  ruleRepeatedGroups,
  ruleColorPattern,
  ruleDotRows,
  ruleColourBallRow,
  ruleNaturalMath,
  ruleWordSum,
  ruleTextCount,
  ruleNumberWord,
  ruleWordOptionPictures,
  ruleCount,
  ruleCompare,
  ruleSum,
  ruleBareSum,
  ruleCountAloud,
  ruleGroups,
  ruleWriteRange,
  ruleSequence,
  ruleBeforeAfter,
  ruleShapeCount,
  ruleShapeWords,
  ruleOptionPictures,
  ruleMix,
  rulePrimary,
  ruleRainbow,
  ruleFlag,
  ruleFingers,
  ruleFace,
  ruleSenses,
  ruleOdd,
  ruleBigger,
  ruleLetter,
  ruleCountFromPrompt,
  ruleScene,
];

// Theory papers use the printed page as the source of materials. Convert common practical
// instructions into self-contained picture prompts; never ask the pupil to wait for props.
function cleanTheoryText(value: string): string {
  return value
    .replace(/\bMaterials:\s*[^.]*\.\s*/gi, "")
    .replace(/\b(?:Practical task|Oral task):\s*/gi, "")
    .replace(/\bInstructions?:\s*/gi, "")
    .replace(/\b(?:with adult help|with adult guidance|with adult supervision|with the teacher's help|teacher-provided|set out by the teacher|provided by the teacher)\b[:,]?\s*/gi, "")
    .replace(/the teacher places? (?:in front of you|on the table)/gi, "shown below")
    .replace(/the teacher provides?/gi, "shown below")
    .replace(/An adult places three large blocks on the table: two red and one blue\.\s*/gi, "Look at the three blocks shown. ")
    .replace(/put the two blocks with the same colour together/gi, "circle the two blocks with the same colour")
    .replace(/An adult gives you a clean cotton ball and a large plastic spoon\.\s*/gi, "Look at the pictures. ")
    .replace(/point to the soft object/gi, "circle the soft object")
    .replace(/An adult provides a basin with clean water, soap and a towel\.\s*/gi, "Study the handwashing pictures. ")
    .replace(/show how to wash and dry your hands/gi, "number the steps in the correct order")
    .replace(/put the two blocks with the same colour together/gi, "Look at the pictured blocks. Circle the two blocks with the same colour.")
    .replace(/put all the red tops together and all the blue tops together/gi, "Look at the pictured tops. Circle the red tops and underline the blue tops.")
    .replace(/put the smooth counters together and the ridged counters together/gi, "Study the counters shown. Circle each smooth counter and underline each ridged counter.")
    .replace(/Make one group of red circles and one group of blue circles\. Then write how many red circles there are/gi, "Study the pictured red and blue circles. Count the red circles and write the number.")
    .replace(/Put the spoon beside the cup, then put it inside the cup/gi, "Study the two pictures. Circle the spoon beside the cup and tick the spoon inside the cup.")
    .replace(/stack the blocks to make a tower/gi, "Count the blocks shown below.")
    .replace(/put one spoon in each cup/gi, "Draw a line from each spoon to one cup.")
    .replace(/share the counters equally between the plates/gi, "Count the counters shown and write how many each plate receives.")
    .replace(/put all the counters equally into the cups/gi, "Count the counters shown in the cups. Write how many are in each cup.")
    .replace(/arrange the cards in counting order, starting with 1/gi, "Study the number cards shown. Write them in counting order, starting with 1.")
    .replace(/arrange the cards from smallest to biggest/gi, "Study the number cards shown. Write them from smallest to biggest.")
    .replace(/arrange the strips from shortest to longest/gi, "Study the measuring strips shown. Write 1, 2 and 3 from shortest to longest.")
    .replace(/arrange the cards in order: first, next, last/gi, "Study the pictures. Write 1, 2 and 3 to show what happens first, next and last.")
    .replace(/Make one group of bottle tops and one group of blocks/gi, "Study the objects shown. Circle the bottle tops and underline the square blocks.")
    .replace(/count the counters and place the matching number card beside them/gi, "Count the counters shown and write the matching number.")
    .replace(/draw 7 short lines on the paper/gi, "Count the seven lines shown and write the number.")
    .replace(/draw 12 short sticks in one row, then count them/gi, "Count the twelve sticks shown and write the number.")
    .replace(/draw 12 circles\. Colour exactly 4 of them/gi, "Count the twelve circles shown. Colour exactly four circles.")
    .replace(/put all the red tops together and all the blue tops together/gi, "Study the tops shown. Circle the red tops and underline the blue tops.")
    .replace(/put the book inside the bag/gi, "Look at the pictures. Draw a line from the book to the bag.")
    .replace(/point to the one that is not a fruit/gi, "circle the object that is not a fruit")
    .replace(/Name two animals you can see/gi, "Look at the animal pictures. Name two animals.")
    .replace(/Adult holds the toy and says, “Ask me for this toy politely\.”/gi, "Look at the picture of a toy. Say a polite word before asking for it.")
    .replace(/Ask me for this toy politely/gi, "Look at the toy. Say a polite word before asking for it.")
    .replace(/Ask the teacher politely to borrow the crayon, then return it after using it/gi, "Look at the picture. Say a polite word to borrow the crayon and return it gently after use.")
    .replace(/Copy this sentence: “I can hop\.”/gi, "Copy the sentence shown below.")
    .replace(/Draw a safe play item you know and write its name under your drawing/gi, "Look at the play pictures. Draw one safe play item and write its name.")
    .replace(/Put both items into the basket to help tidy up/gi, "Look at the classroom objects. Draw a line from each object to the basket.")
    .replace(/Show how you would welcome the new pupil and help them feel included/gi, "Look at the picture. Say one kind thing you can do to welcome the new pupil.")
    .replace(/Tell the teacher what Tola does first and what Tola does last/gi, "Study the pictures. Say what Tola does first and what Tola does last.")
    .replace(/Trace both words on the worksheet/gi, "Trace the printed words MAP and BOX.")
    .replace(/Draw one thing whose name begins with the \/p\/ sound, then tell the teacher its name/gi, "Look at the pictures. Choose one that begins with the /p/ sound and write its name.")
    .replace(/With the teacher acting as another child, show how you wait for your turn to play/gi, "Study the playground picture. Say what you should do while waiting for your turn.")
    .replace(/Ask the teacher politely for the toy\. After the teacher gives it to you, say thank you/gi, "Look at the picture. Say “please” when asking for the toy and “thank you” after receiving it.")
    .replace(/The teacher places a school item on the floor\. Show what you would do if you found it/gi, "Look at the school item. Tell or draw what you should do when you find it.")
    .replace(/Draw exactly 8 short sticks on your paper/gi, "Count the eight sticks shown and write the number.")
    .replace(/With adult guidance, colour the flower using any two colours/gi, "Colour the flower shown using any two colours.")
    .replace(/dip the sponge in paint and make two prints on the paper/gi, "Study the sponge-print pictures. Draw two similar prints.")
    .replace(/make one ball and one snake-shaped roll/gi, "Study the pictures. Draw one ball and one long snake-shaped roll.")
    .replace(/Name each item the teacher places in front of you/gi, "Look at the pictures. Name the plate and the spoon.")
    .replace(/The teacher says “mama” and then “water,” one word at a time\. Repeat each word clearly/gi, "Look at the mother and water pictures. Say each word after your teacher.")
    .replace(/With the real crayon, draw 3 round circles on the paper \(like three real balls\)\./gi, "Draw three circles in the spaces shown below.")
    .replace(/Colour the circle red with the real crayon/gi, "Colour the circle red.")
    .replace(/Colour 4 of the balloons with the crayon/gi, "Colour four of the five balloons shown.")
    .replace(/Trace the number 2 carefully with the real pencil/gi, "Trace the large number 2 shown below.")
    .replace(/Place the real cards in front of the learner\./gi, "Study the shapes shown.")
    .replace(/Match each card to another card with the same shape/gi, "Study the shapes shown. Draw a line between the two circles and between the two squares.")
    .replace(/Show how you wash your hands before eating/gi, "Study the handwashing pictures. Number the steps in the correct order.")
    .replace(/arrange and paste the shapes to make a picture/gi, "Study the shapes shown. Draw a picture using the circle, square and triangle.")
    .replace(/Take turns passing the ball with the teacher\. Show how you wait, then pass the ball when it is your turn/gi, "Study the pictures. Circle the child who is waiting, then tick the child whose turn it is.")
    .replace(/Show how you would help keep the classroom tidy by moving the book/gi, "Look at the picture. Draw a line from the book to the shelf.")
    .replace(/Smell each gently from a safe distance, point to the item with a smell, and name the body part you use to smell\. Use a safe alternative if needed/gi, "Look at the pictures. Circle the nose, the body part we use to smell.")
    .replace(/Mix the red and yellow paint, then paint one orange patch on the paper/gi, "Study the red and yellow colour swatches. What colour do they make when mixed?")
    .replace(/Place the leaf under the paper and rub the side of the crayon over the paper to make a leaf rubbing/gi, "Study the leaf picture. Draw its outline and two visible veins.")
    .replace(/Listen as your teacher says “cup” and “fish\.” Write the first letter you hear in each word/gi, "Look at the cup and fish pictures. Write the first letter of each word.")
    .replace(/Put 7 counters in one bowl and all the counters left over in the second bowl/gi, "Study the ten counters shown. Circle seven. Count how many are left.")
    .replace(/Colour exactly 6 stars and leave the other 2 uncoloured/gi, "Study the eight stars shown. Colour six and leave two uncoloured.")
    .replace(/The teacher places both sponges on the tray and asks the child to point to the wet sponge and say whether it is wet or dry/gi, "Study the sponge pictures. Circle the wet sponge and write WET beneath it. Write DRY beneath the other.")
    .replace(/Listen as the teacher slowly says \/p\/ \/e\/ \/n\/, then \/c\/ \/a\/ \/p\/\. Say each word made by the sounds/gi, "Look at the letter and picture clues. Read the words PEN and CAP.")
    .replace(/Put 6 counters on the mat/gi, "Study the ten counters shown. Circle six.")
    .replace(/Sort the counters into groups by colour\. Point to the groups and say whether they have the same number/gi, "Study the red and blue counters shown. Count each colour group and write whether the groups are equal.")
    .replace(/With a partner and four large blocks, take turns adding blocks to make a tower/gi, "Study the picture of two children building a tower. What should each child do while taking turns?")
    .replace(/Pretend you feel unwell at school\. Show and tell what you would do/gi, "Look at the picture of a child who feels unwell. What should the child do?")
    .replace(/Put the cards in order and say the word/gi, "Study the letters P, E and N. Write the word they make.")
    .replace(/The teacher rings the bell once\./gi, "Look at the bell picture.")
    .replace(/The teacher rings the bell once\. Point to the picture that made the sound and say what it does/gi, "Look at the pictures. Circle the bell and write what sound it makes.")
    .replace(/Point to the picture that made the sound and say what it does/gi, "Circle the bell and write what sound it makes.")
    .replace(/Arrange and glue the rectangle as a boat and the triangle above it as a sail/gi, "Study the boat picture. Draw a boat using a rectangle and a triangle for its sail.")
    .replace(/Make a collage of a tree by arranging and sticking the paper pieces onto the page/gi, "Study the tree picture. Draw a tree with a trunk, branches and leaves.")
    .replace(/Put one bag on each pan and point to the heavier bag/gi, "Study the balance picture. Circle the bag that is heavier.")
    .replace(/Use one as a new classmate\. Show or say one kind way to welcome them/gi, "Study the picture. Write or say one kind way to welcome a new classmate.")
    .replace(/Pretend you and your partner want to build different things\. Show how you can choose a plan together/gi, "Study the picture of two children planning together. What can they do to agree on a plan?")
    .replace(/Pretend to eat a snack with classmates\. Show one good table habit and tell why it is helpful/gi, "Study the table picture. Circle one good table habit and say why it is helpful.")
    .replace(/Adult instruction: “Play is finished\. Put the toy away\.”/gi, "Look at the picture. Draw a line from the toy to the basket.")
    .replace(/Adult says, “The doll feels sad\. Show one kind thing you can do\.”/gi, "Look at the picture of a sad doll. Circle or say one kind action you can take.")
    .replace(/Build the tower together, taking turns/gi, "Say what each child should do to take turns.")
    .replace(/Act out what you would do with the item/gi, "")
    .replace(/Act out what you would do and say/gi, "Say what the child should do to get help.")
    .replace(/Show one good table habit and tell why it is helpful/gi, "Say why the good table habit is helpful.")
    .replace(/Give the learner the mixed-up cards and ask them to arrange the steps in the order for washing hands/gi, "Study the handwashing pictures. Write 1, 2 and 3 beside the steps in the correct order.")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const THEORY_ICON: Record<string, string> = {
  sun: "☀️", flower: "🌸", tree: "🌳", plant: "🌱", house: "🏠",
  stick: "🪵", sticks: "🪵", line: "➖", lines: "➖",
  boat: "⛵", ark: "🚢", soap: "🧼", water: "💧", towel: "🧻",
  sponge: "🧽", spoon: "🥄", plate: "🍽️", cup: "🥤", book: "📘",
  bag: "🎒", bell: "🔔", pencil: "✏️", crayon: "🖍️", star: "⭐",
  balloon: "🎈", block: "🧱", blocks: "🧱", toy: "🧸", doll: "🪆",
  leaf: "🍃", hand: "✋", eye: "👁️", eyes: "👀", nose: "👃",
  ear: "👂", ears: "👂", mouth: "👄", tooth: "🦷", teeth: "🦷",
  apple: "🍎", banana: "🍌", orange: "🍊", mango: "🥭", ball: "⚽",
  cat: "🐱", dog: "🐶", hen: "🐔", cow: "🐄", fish: "🐟",
  pen: "🖊️", cap: "🧢", mat: "🧘", car: "🚗", bus: "🚌",
  basket: "🧺", counter: "🔵", counters: "🔵",
};

function theoryPicture(text: string): Picture | null {
  const t = text.toLowerCase();

  // Exact, data-led pictures for the current six-class theory bank.
  if (/smooth counters.*ridged counters|ridged counters.*smooth counters/.test(t)) {
    return { kind: "textures", items: [{ texture: "smooth" }, { texture: "ridged" }, { texture: "smooth" }, { texture: "ridged" }] };
  }
  if (/spoon beside.*cup|spoon.*inside.*cup/.test(t)) {
    return { kind: "relation", relation: "spoon-beside-and-inside-cup" };
  }
  if (/4 red paper circles.*3 blue paper circles/.test(t)) {
    return { kind: "count", groups: [{ icon: "🔴", n: 4 }, { icon: "🔵", n: 3 }] };
  }
  if (/4 round bottle tops.*4 square blocks/.test(t)) {
    return { kind: "count", groups: [{ icon: "🔵", n: 4 }, { icon: "⬛", n: 4 }] };
  }
  if (/three paper strips.*3 cm.*5 cm.*8 cm/.test(t)) {
    return { kind: "measure", items: [{ length: 3, label: "3 cm" }, { length: 5, label: "5 cm" }, { length: 8, label: "8 cm" }] };
  }
  if (/5 counters.*number cards showing 0 to 10|number cards showing 0 to 10.*5 counters/.test(t)) {
    return { kind: "count", groups: [{ icon: "🔵", n: 5 }] };
  }
  if (/picture cards showing washing hands, eating a meal, and wiping the mouth/.test(t)) {
    return { kind: "scene", icons: ["🧼", "🍽️", "🧻"] };
  }
  if (/number cards showing 1, 2, 3 and 4|number cards marked 1, 2, 3, 4 and 5/.test(t)) {
    const nums = [...text.matchAll(/\b[1-5]\b/g)].map((m) => m[0]);
    return { kind: "sequence", cells: nums.map((n) => ({ text: n, blank: false })) };
  }
  if (/10 large.*counters.*2 bowls|put 7 counters in one bowl/.test(t)) {
    return { kind: "count", groups: [{ icon: "🔵", n: 7 }, { icon: "🟠", n: 3 }] };
  }
  if (/dry sponge.*damp|wet sponge/.test(t)) {
    return { kind: "scene", icons: ["🧽", "💧", "🧽"] };
  }
  if (/walking near a road|safe actions.*road|pedestrian crossing/.test(t)) {
    return { kind: "scene", icons: ["🚶", "🤝", "🚦", "🚸"] };
  }
  if (/two things used to clean a home|things used to clean a home/.test(t)) {
    return { kind: "scene", icons: ["🧹", "🪣", "🧽"] };
  }
  if (/child opening a book|opening a book, reading the book and closing/.test(t)) {
    return { kind: "scene", icons: ["📖", "👀", "📕"] };
  }
  if (/clap your hands twice.*tap your knees once|sound pattern/.test(t)) {
    return { kind: "scene", icons: ["👏", "👏", "🦵"] };
  }
  if (/wet hands.*rub with soap.*rinse and dry/.test(t)) {
    return { kind: "scene", icons: ["💧", "🧼", "🧻"] };
  }
  if (/one toy and a basket|put the toy away/.test(t)) {
    return { kind: "scene", icons: ["🧸", "➡️", "🧺"] };
  }
  if (/doll feels sad|new classmate|welcome them/.test(t)) {
    return { kind: "scene", icons: ["😢", "👋", "🤝", "😊"] };
  }
  if (/feel unwell at school|feel sick in class|cannot find the adult/.test(t)) {
    return { kind: "scene", icons: ["🤒", "🧒", "🧑‍🏫"] };
  }
  if (/different things.*choose a plan together|build different things/.test(t)) {
    return { kind: "scene", icons: ["🧒", "🧒", "🧱", "🤝"] };
  }
  if (/good table habit|eat a snack with classmates/.test(t)) {
    return { kind: "scene", icons: ["🍽️", "🥄", "🧼"] };
  }
  if (/school garden|watered the plant/.test(t)) {
    return { kind: "scene", icons: ["🏫", "🌱", "💧"] };
  }
  if (/two things that can fly/.test(t)) {
    return { kind: "scene", icons: ["🐦", "🦋", "✈️"] };
  }
  if (/not a fruit|apple.*banana.*ball.*orange/.test(t)) {
    return { kind: "scene", icons: ["🍎", "🍌", "⚽", "🍊"] };
  }
  if (/night sky/.test(t)) {
    return { kind: "scene", icons: ["🌙", "⭐"] };
  }
  if (/mild-scented item|use to smell/.test(t)) {
    return { kind: "scene", icons: ["👃", "🌸"] };
  }
  if (/make one ball and one snake-shaped roll|play dough/.test(t)) {
    return { kind: "scene", icons: ["⚪", "〰️"] };
  }
  if (/make two prints|paint.*prints/.test(t)) {
    return { kind: "scene", icons: ["🧽", "🟠", "🟠"] };
  }
  if (/straight line and one closed round shape/.test(t)) {
    return { kind: "scene", icons: ["➖", "⭕"] };
  }
  if (/trace.*number 2|dotted number 2/.test(t)) {
    return { kind: "sequence", cells: [{ text: "2", blank: false }] };
  }
  if (/fruit.*write.*name|draw one fruit/.test(t)) {
    return { kind: "scene", icons: ["🍎", "🍌", "🍊"] };
  }

  if (/if you.?re happy and you know it/.test(t)) return { kind: "scene", icons: ["😊", "👏", "🦶"] };
  if (/who made everything/.test(t)) return { kind: "scene", icons: ["🌍", "📖"] };
  if (/first man/.test(t)) return { kind: "scene", icons: ["👨", "🌳"] };
  if (/first woman/.test(t)) return { kind: "scene", icons: ["👩", "🌿"] };
  if (/killed goliath/.test(t)) return { kind: "scene", icons: ["🧑", "🪨", "🛡️"] };
  if (/where was jesus born/.test(t)) return { kind: "scene", icons: ["👶", "⭐", "🐑", "🏠"] };
  if (/mother of jesus/.test(t)) return { kind: "scene", icons: ["👩", "👶", "⭐"] };
  if (/how many disciples/.test(t)) return { kind: "count", groups: [{ icon: "🧑", n: 12 }] };
  if (/ask me for this toy politely|ask.*toy politely|borrow the crayon|ask the teacher politely/.test(t)) {
    return { kind: "scene", icons: ["🧸", "🖍️", "🙏", "😊"] };
  }
  if (/colour the circle red|color the circle red/.test(t)) return { kind: "scene", icons: ["⭕", "🔴"] };
  if (/name two animals you can see|animals on the table/.test(t)) return { kind: "scene", icons: ["🐶", "🐱", "🐔", "🐐"] };
  if (/pre-cut coloured paper shapes|arrange and paste the shapes/.test(t)) {
    return { kind: "shapes", items: [{ shape: "circle", letter: "A" }, { shape: "square", letter: "B" }, { shape: "triangle", letter: "C" }] };
  }
  if (/draw one square and one triangle/.test(t)) {
    return { kind: "shapes", items: [{ shape: "square", letter: "A" }, { shape: "triangle", letter: "B" }] };
  }
  if (/copy this sentence.*i can hop/.test(t)) return { kind: "scene", icons: ["🧒", "🦘"] };
  if (/safe play item/.test(t)) return { kind: "scene", icons: ["⚽", "🪁", "🛝"] };
  if (/two clean classroom items|help tidy up|put both items into the basket/.test(t)) return { kind: "scene", icons: ["🧱", "🧱", "🧺"] };
  if (/welcome the new pupil|welcome.*new classmate/.test(t)) return { kind: "scene", icons: ["👋", "😊", "🧒"] };
  if (/tola puts on shoes|walks to school.*sits in class/.test(t)) return { kind: "scene", icons: ["👟", "🚶", "🏫", "🪑"] };
  if (/write the first two letters of your name/.test(t)) {
    return { kind: "sequence", cells: [{ text: "", blank: true }, { text: "", blank: true }] };
  }
  if (/trace both words.*map.*box|dotted words map and box/.test(t)) {
    return { kind: "sequence", cells: [{ text: "MAP", blank: true }, { text: "BOX", blank: true }] };
  }
  if (/begins with the \/p\/ sound/.test(t)) return { kind: "scene", icons: ["🐷", "🖊️", "🍐", "🪴"] };
  if (/wait for your turn to play/.test(t)) return { kind: "scene", icons: ["🧒", "🧸", "🪑", "🪑"] };
  if (/draw one thing that is red/.test(t)) return { kind: "scene", icons: ["🍎", "🌹", "🔴"] };
  if (/ask the teacher politely for the toy|say thank you/.test(t)) return { kind: "scene", icons: ["🧸", "🙏", "😊"] };
  if (/school item on the floor|if you found it/.test(t)) return { kind: "scene", icons: ["📘", "🧑‍🏫", "🤲"] };
  if (/parts of your body/.test(t)) return { kind: "scene", icons: ["👁️", "👂", "👃", "✋"] };
  if (/one word that begins with the \/s\/ sound.*one word that begins with the \/m\/ sound/.test(t)) {
    return { kind: "scene", icons: ["☀️", "🧘"] };
  }
  if (/draw one object and colour it blue|draw one object and color it blue/.test(t)) return { kind: "scene", icons: ["🔵", "🎒", "🚗"] };

  const balloonCount = /\b(\d+)\s+(?:real\s+)?balloon outlines\b/i.exec(text);
  if (balloonCount) return { kind: "count", groups: [{ icon: "🎈", n: Number(balloonCount[1]) }] };
  const outlinedStars = /\b(\d+)\s+outlined stars?\b/i.exec(text);
  if (outlinedStars) return { kind: "count", groups: [{ icon: "⭐", n: Number(outlinedStars[1]) }] };
  if (/draw (?:one|a) (?:big|large) circle and (?:one|a) (?:small|little) circle/i.test(text)) {
    return { kind: "scene", icons: ["🔵", "⚪"] };
  }
  if (/draw (?:one|a) circle and (?:one|a) triangle/i.test(text)) {
    return { kind: "shapes", items: [{ shape: "circle", letter: "A" }, { shape: "triangle", letter: "B" }] };
  }
  const countMatch = /\b(?:draw|colour|color|make|show)\s+(?:exactly\s+)?(one|two|three|four|five|six|seven|eight|nine|ten|twelve|1\d|20|\d)\s+(?:(?:round|short|large|small|real|outlined|printed)\s+)?(circles?|stars?|sticks?|lines?|balls?|apples?|flowers?|balloons?|blocks?|counters?|dots?|leaves?)\b/i.exec(text);
  if (countMatch) {
    const n = smallNumber(countMatch[1]);
    const noun = singularNoun(countMatch[2]);
    const icon = THEORY_ICON[noun] ?? NOUN_ICON[noun];
    if (icon && n >= 1 && n <= 20) return { kind: "count", groups: [{ icon, n }] };
  }

  if (/show\s+6\s+fingers|six fingers|show me six fingers/i.test(t)) return { kind: "hand", fingers: 5, hands: 2 };
  if (/\b(body parts|sense organs|eyes|nose|ears|mouth|teeth)\b/.test(t)) return { kind: "face" };
  if (/rainbow/.test(t)) return { kind: "rainbow" };
  if (/nigerian flag|colours? of the flag/.test(t)) return { kind: "flag" };
  if (/wash.*hands|hand washing/.test(t)) return { kind: "scene", icons: ["🚰", "🧼", "👐", "🧻"] };
  if (/plant needs|parts of a plant|plant to grow/.test(t)) return { kind: "scene", icons: ["🌱", "☀️", "💧", "🌿"] };
  if (/prayer|pray|amen/.test(t)) return { kind: "scene", icons: ["🙏", "🕊️", "❤️"] };
  if (/ark|noah/.test(t)) return { kind: "scene", icons: ["🚢", "🐘", "🦒", "🌧️"] };
  if (/rhym|row, row|hickory|pat-a-cake|hey diddle|bo-peep|ding dong/.test(t)) return { kind: "scene", icons: ["🎵", "👏", "🐭", "🐄"] };
  if (/house|home/.test(t)) return { kind: "scene", icons: ["🏠", "🚪", "🪟", "🔺"] };
  if (/flower/.test(t)) return { kind: "scene", icons: ["🌸", "🌼", "🍃"] };
  if (/draw one fruit|draw a fruit|fruit you know/.test(t)) return { kind: "scene", icons: ["🍎", "🍌", "🍊"] };
  if (/sun/.test(t)) return { kind: "scene", icons: ["☀️", "🌤️"] };
  if (/boat|sail/.test(t)) return { kind: "scene", icons: ["⛵", "🌊", "🔺"] };
  if (/toothbrush|brush your teeth|teeth clean/.test(t)) return { kind: "scene", icons: ["🪥", "🦷", "🧼"] };
  if (/wet.*dry|dry.*wet/.test(t)) return { kind: "scene", icons: ["💧", "🧽", "☀️"] };
  if (/first.*next.*last|arrange.*order|sequence|happens first/.test(t)) return { kind: "scene", icons: ["1️⃣", "2️⃣", "3️⃣"] };
  if (/share.*equally|equally.*plates|equally.*cups/.test(t)) {
    const total = /\b(\d+)\s+counters?\b/i.exec(text)?.[1];
    const per = total ? Math.max(1, Math.floor(Number(total) / 2)) : 4;
    return { kind: "groups", icon: "🔵", per, times: 2 };
  }
  if (/circle.*triangle|triangle.*circle/.test(t)) return { kind: "shapes", items: [{ shape: "circle", letter: "A" }, { shape: "triangle", letter: "B" }] };
  if (/shape pattern|triangle, square|square, square/.test(t)) return { kind: "sequence", cells: [{text:"△",blank:false},{text:"□",blank:false},{text:"□",blank:false},{text:"△",blank:false},{text:"□",blank:false},{text:"□",blank:false},{text:"",blank:true},{text:"",blank:true}] };
  if (/write the numerals|numeral cards|number cards|continues? the pattern|arrange.*cards|counting order|smallest to biggest/.test(t)) {
    const nums = [...text.matchAll(/\b(?:0|[1-9]\d?)\b/g)].map(m => m[0]).slice(0, 8);
    if (nums.length >= 2) return { kind: "sequence", cells: nums.map(n => ({ text: n, blank: false })) };
    return { kind: "sequence", cells: Array.from({length:5},()=>({text:"",blank:true})) };
  }
  if (/arrange the letters|letters?\s+[a-z],\s*[a-z]/.test(t)) {
    const letters = [...text.matchAll(/\b[a-z]\b/gi)].map(m=>m[0]).slice(0,4);
    if (letters.length) return { kind: "sequence", cells: letters.map(x=>({text:x,blank:false})) };
  }


  if (/same colour|same color|sort.*colour|sort.*color|put.*together/.test(t) && /block|top|counter|circle/.test(t)) {
    return { kind: "scene", icons: ["🟥", "🟥", "🟦", "🟦"] };
  }
  if (/soft object|cotton ball|spoon/.test(t) && /soft|point/.test(t)) return { kind: "scene", icons: ["☁️", "🥄"] };
  if (/stack.*blocks|building blocks|tower/.test(t)) return { kind: "count", groups: [{ icon: "🧱", n: 3 }] };
  if (/spoon.*cup|cup.*spoon/.test(t)) return { kind: "scene", icons: ["🥤", "🥤", "🥄", "🥄"] };
  if (/balloons/.test(t)) return { kind: "count", groups: [{ icon: "🎈", n: 5 }] };
  if (/trace.*number\s+(\d+)/.test(t)) {
    const n = /\b(\d+)\b/.exec(t)?.[1] ?? "2";
    return { kind: "sequence", cells: [{ text: n, blank: false }] };
  }
  if (/match.*same shape|cards.*circles?.*squares?|circles?.*squares?/.test(t)) {
    return { kind: "shapes", items: [{ shape: "circle", letter: "A" }, { shape: "circle", letter: "B" }, { shape: "square", letter: "C" }, { shape: "square", letter: "D" }] };
  }
  if (/counter.*bowl|counter.*plate|counter.*cup|share.*counter/.test(t)) {
    return { kind: "groups", icon: "🔵", per: 4, times: 2 };
  }
  if (/letter cards|arrange.*letters|word made by.*sounds/.test(t)) {
    return { kind: "cards", items: [{ icon: "🅿️", letter: "P" }, { icon: "🅴", letter: "E" }, { icon: "🅽", letter: "N" }] };
  }
  if (/picture cards|arrange.*cards|first.*next.*last/.test(t)) {
    return { kind: "scene", icons: ["1️⃣", "2️⃣", "3️⃣"] };
  }
  if (/book.*bag|inside.*bag/.test(t)) return { kind: "scene", icons: ["📘", "🎒"] };
  if (/doorbell|ding-dong|ding dong/.test(t)) return { kind: "scene", icons: ["🔔", "🚪"] };
  if (/leaf rubbing|leaf/.test(t)) return { kind: "scene", icons: ["🍃", "🖍️", "📄"] };
  if (/paint|mix.*red.*yellow|orange patch/.test(t)) return { kind: "swatches", items: ["red", "yellow", "orange"] };
  if (/pan balance|heavier|heaviest/.test(t)) return { kind: "scene", icons: ["⚖️", "🟠", "🔵"] };
  const fruitOrObject = [...t.matchAll(/\b(apple|banana|orange|mango|ball|book|cup|spoon|bell|cat|dog|hen|cow|fish|bird|car|bus|flower|sun|tree|leaf|house|boat)\b/g)]
    .map(m => THEORY_ICON[m[1]] ?? NOUN_ICON[m[1]])
    .filter(Boolean);
  if (fruitOrObject.length) return { kind: "scene", icons: [...new Set(fruitOrObject)].slice(0, 4) };
  return null;
}

// Question-specific fixes, matched on the original wording. They run first, so a generic rule can never put
// a wrong picture on a question, and they restore content the child needs on the page (a sentence to copy,
// a row of words, the items to name) that the generic cleaning used to drop.
type TheoryFix = { match: RegExp; text?: string; picture?: Picture };

const THEORY_FIXES: TheoryFix[] = [
  // Content the child must see on the paper
  { match: /copy this sentence: .{0,3}i can hop/i, text: "Copy this sentence on the lines below: “I can hop.”", picture: { kind: "scene", icons: ["🧒", "🦘"] } },
  {
    match: /word row printed: mango, banana, ball, orange/i,
    text: "Look at these words: mango, banana, ball, orange. Circle the word that does not belong.",
    picture: { kind: "scene", icons: ["🥭", "🍌", "⚽", "🍊"] },
  },
  {
    match: /printed sentence: .{0,3}the hen is in the pen/i,
    text: "Read this sentence: “The hen is in the pen.” Underline the word “pen” and circle the word “hen”.",
    picture: { kind: "scene", icons: ["🐔", "🏠"] },
  },
  {
    match: /real clean plate and a real spoon/i,
    text: "Look at the pictures. Say the name of each item.",
    picture: { kind: "scene", icons: ["🍽️", "🥄"] },
  },
  {
    match: /one book and one school bag/i,
    text: "Look at the pictures. Draw a line from the book to the bag. Then say what went inside the bag.",
    picture: { kind: "scene", icons: ["📘", "➡️", "🎒"] },
  },
  // Wrong or unrelated pictures
  {
    match: /small hand bell and picture cards showing a bell, spoon, book and ball/i,
    text: "Look at the four pictures. Circle the bell and write what sound it makes.",
    picture: { kind: "scene", icons: ["🔔", "🥄", "📘", "⚽"] },
  },
  {
    match: /soft ball and the teacher.*passing the ball/i,
    text: "Study the picture. Two children are taking turns with a ball. Circle the child who is waiting and tick the child whose turn it is.",
    picture: { kind: "scene", icons: ["🧒", "⚽", "🧒"] },
  },
  {
    match: /classroom book placed on the floor/i,
    text: "Look at the picture. Draw a line from the book on the floor to the shelf to keep the classroom tidy.",
    picture: { kind: "scene", icons: ["📘", "➡️", "📚"] },
  },
  {
    match: /draw yourself doing one safe helpful job at home/i,
    text: "Draw yourself doing one safe, helpful job at home, such as putting toys away.",
    picture: { kind: "scene", icons: ["🧒", "🧸", "➡️", "🧺"] },
  },
  {
    match: /cannot find the adult who brought you to school/i,
    text: "Look at the picture. A child cannot find the adult who brought them to school. What should the child do?",
    picture: { kind: "scene", icons: ["🧒", "❓", "🧑‍🏫"] },
  },
  {
    match: /school item on the floor/i,
    text: "Look at the picture. A child finds a school item on the floor. What should the child do?",
    picture: { kind: "scene", icons: ["📘", "🧑‍🏫", "🤲"] },
  },
  {
    match: /begins with the \/s\/ sound.*begins with the \/m\/ sound/i,
    text: "Look at the pictures. Write one word that begins with the /s/ sound and one word that begins with the /m/ sound.",
    picture: { kind: "scene", icons: ["☀️", "🧦", "🥭", "🐭"] },
  },
  {
    match: /big circle and one small circle|large circle and one small circle/i,
    picture: { kind: "scene", icons: ["🟡", "🔴"] },
  },
  // Each nursery rhyme gets its own picture instead of one shared strip
  { match: /row, row, row your boat/i, picture: { kind: "scene", icons: ["⛵", "🌊", "🎵"] } },
  { match: /hickory,? dickory/i, picture: { kind: "scene", icons: ["🐭", "⏰", "🎵"] } },
  { match: /rain, rain, go away/i, picture: { kind: "scene", icons: ["☔", "🌧️", "☀️"] } },
  { match: /motor car, motor car|mutoka/i, picture: { kind: "scene", icons: ["🚗", "🏫"] } },
  { match: /brush our teeth/i, picture: { kind: "scene", icons: ["🪥", "🦷", "🌅"] } },
  { match: /i see the moon/i, picture: { kind: "scene", icons: ["🌙", "👀", "🙏"] } },
  { match: /pat-a-cake/i, picture: { kind: "scene", icons: ["👏", "🥣", "🍰"] } },
  { match: /hey diddle diddle/i, picture: { kind: "scene", icons: ["🐱", "🎻", "🐄", "🌙"] } },
  { match: /bo-?peep/i, picture: { kind: "scene", icons: ["🐑", "🐑", "🌿"] } },
  { match: /ding,? dong,? bell/i, picture: { kind: "scene", icons: ["🔔", "🐱"] } },
  { match: /animals from nursery rhymes/i, picture: { kind: "scene", icons: ["🐑", "🐭", "🐄", "🐱"] } },
  { match: /(?:one|a) (?:familiar )?nursery rhyme/i, picture: { kind: "scene", icons: ["🎵", "🎤", "👏"] } },
];

function tidyPrompt(text: string): string {
  return text.replace(/\.{2,}/g, ".").replace(/\.\s+\./g, ".").replace(/^[”"]\s*/, "").replace(/\s{2,}/g, " ").trim();
}

/** Theory-specific renderer: strips teacher-material instructions and supplies pupil-facing visuals. */
export function illustrateTheory(q: QuestionInput): QuestionView {
  const base = illustrate(q);
  if (!base.lower) return base;
  const fix = THEORY_FIXES.find((f) => f.match.test(q.text));
  const cleaned = tidyPrompt(fix?.text ?? cleanTheoryText(base.text || q.text));
  const specificTheoryPicture = /8 counters and 2 cups|equally into the cups/i.test(q.text) ? theoryPicture(q.text) : null;
  const picture = fix?.picture ?? specificTheoryPicture ?? base.picture ?? theoryPicture(q.text);
  return { ...base, text: cleaned, picture };
}

export function illustrate(q: QuestionInput): QuestionView {
  const lower = isLowerClass(q.className);
  const view: QuestionView = { text: q.text, picture: null, answerPicture: null, lower };
  if (!lower) return view;

  const opts = (q.options ?? []).map((o) => (o ?? "").trim());
  const letter = q.correct ? "ABCD".indexOf(q.correct.trim().toUpperCase()) : -1;
  const correctText = letter >= 0 ? opts[letter] ?? "" : "";
  const known = correctText ? [correctText] : parseAnswers(q.guide);
  const ctx: Ctx = { text: q.text, opts, known };

  for (const rule of RULES) {
    const out = rule(ctx);
    if (!out) continue;
    return {
      lower,
      text: out.text ?? q.text,
      picture: out.picture ?? null,
      // Answer pictures only exist when the caller says the answers may be shown.
      answerPicture: q.withAnswers ? out.answerPicture ?? null : null,
    };
  }
  return view;
}

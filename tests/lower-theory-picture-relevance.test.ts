import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { illustrateTheory } from "../src/lib/exam-pictures";

type BankQuestion = { class: string; subject: string; number: number; text: string };
const bank = JSON.parse(readFileSync("tests/fixtures/lower-theory-questions.json", "utf8")) as BankQuestion[];
const find = (cls: string, subject: string, n: number) => {
  const q = bank.find((x) => x.class === cls && x.subject === subject && x.number === n);
  assert.ok(q, `${cls} ${subject} #${n} missing from the fixture`);
  return illustrateTheory({ className: q.class, text: q.text });
};
const icons = (v: ReturnType<typeof illustrateTheory>) => (v.picture?.kind === "scene" ? v.picture.icons.join("") : "");

test("questions that ask the child to copy or read something print it on the page", () => {
  assert.match(find("KG 2", "Letter Work", 2).text, /I can hop/);
  assert.match(find("KG 2", "Verbal Reasoning", 1).text, /mango, banana, ball, orange/);
  assert.match(find("Nursery 3", "Letter Work", 1).text, /The hen is in the pen/);
});

test("pictures match what the question is about", () => {
  assert.equal(icons(find("Nursery 2", "Verbal Reasoning", 3)), "🔔🥄📘⚽");
  assert.equal(icons(find("Nursery 3", "Letter Work", 2)), "☀️🧦🥭🐭");
  assert.equal(icons(find("Nursery 1", "Social Habits", 3)), "🧒❓🧑‍🏫");
  assert.equal(icons(find("Creche", "Letter Work", 1)), "🍽️🥄");
});

test("the five school rhymes are used, each with its own picture, and no class repeats a rhyme", () => {
  const rhymes = bank.filter((q) => q.subject === "Rhymes");
  assert.equal(rhymes.length, 18);
  const keys: [RegExp, string][] = [
    [/Row, Row, Row Your Boat/i, "⛵🌊🎵"],
    [/Motor Car, Motor Car/i, "🚗🏫"],
    [/Rain, Rain, Go Away/i, "☔🌧️☀️"],
    [/brush our teeth/i, "🪥🦷🌅"],
    [/I See the Moon/i, "🌙👀🙏"],
  ];
  for (const q of rhymes) {
    const hit = keys.find(([re]) => re.test(q.text));
    assert.ok(hit, `${q.class} #${q.number} is not one of the five rhymes: ${q.text}`);
    assert.equal(icons(illustrateTheory({ className: q.class, text: q.text })), hit[1], `${q.class} #${q.number}`);
  }
  for (const cls of new Set(rhymes.map((q) => q.class))) {
    const used = rhymes.filter((q) => q.class === cls).map((q) => keys.findIndex(([re]) => re.test(q.text)));
    assert.equal(new Set(used).size, used.length, `${cls} repeats a rhyme`);
  }
});

test("no pupil-facing prompt has stray punctuation", () => {
  const bad = bank.filter((q) => {
    const t = illustrateTheory({ className: q.class, text: q.text }).text;
    return /\.\s*\./.test(t) || /^[”"]/.test(t);
  });
  assert.deepEqual(bad.map((q) => `${q.class} / ${q.subject} #${q.number}`), []);
});

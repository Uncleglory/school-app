import test from "node:test";
import assert from "node:assert/strict";
import { illustrate, illustrateTheory, isLowerClass, stripEmoji, type Picture } from "../src/lib/exam-pictures";

const NONE = "None of the above";

function view(
  className: string,
  text: string,
  options: string[] = [],
  correct?: string,
  guide?: string,
  withAnswers = true
) {
  return illustrate({ className, text, options, correct, guide, withAnswers });
}

function must<K extends Picture["kind"]>(p: Picture | null, kind: K): Extract<Picture, { kind: K }> {
  assert.ok(p, `expected a ${kind} picture`);
  assert.equal(p.kind, kind);
  return p as Extract<Picture, { kind: K }>;
}

test("only Creche, KG and Nursery classes get pictures", () => {
  for (const name of ["Creche", "KG 1", "KG 2", "Nursery 1", "Nursery 3", "nursery 2"]) {
    assert.equal(isLowerClass(name), true, name);
  }
  for (const name of ["Primary 1", "JSS 1", "SSS 3", "", null, undefined]) {
    assert.equal(isLowerClass(name as string), false, String(name));
  }
  const v = view("Primary 1", "Count the stars. ⭐⭐⭐", ["2", "3", "4", NONE], "B");
  assert.equal(v.picture, null);
  assert.equal(v.text, "Count the stars. ⭐⭐⭐");
});

// [class, icon, how many, options, correct letter]
const COUNTING: [string, string, number, string[], string][] = [
  ["Creche", "⭐", 2, ["2", "3", "1"], "A"],
  ["Creche", "🍎", 3, ["2", "3", "4"], "B"],
  ["KG 1", "🍎", 4, ["3", "4", "5"], "B"],
  ["KG 1", "⭐", 5, ["5", "4", "6"], "A"],
  ["KG 2", "🍊", 7, ["6", "8", "7"], "C"],
  ["KG 2", "⭐", 9, ["9", "8", "10"], "A"],
  ["Nursery 1", "⭐", 3, ["2", "3", "4"], "B"],
  ["Nursery 1", "🍎", 4, ["4", "3", "5"], "A"],
  ["Nursery 2", "🍎", 6, ["5", "6", "7"], "B"],
  ["Nursery 2", "⭐", 8, ["8", "7", "9"], "A"],
  ["Nursery 3", "🍊", 9, ["8", "9", "10"], "B"],
];

test("counting pictures show exactly as many objects as the answer key says", () => {
  for (const [cls, icon, n, options, correct] of COUNTING) {
    const v = view(cls, `Count the things. ${icon.repeat(n)}`, [...options, NONE], correct);
    const pic = must(v.picture, "count");
    assert.equal(v.text, "Count the things.");
    assert.equal(pic.groups.reduce((s, g) => s + g.n, 0), n);
    assert.equal(Number(options["ABC".indexOf(correct)]), n, `${cls} key`);
    assert.equal(must(v.answerPicture, "count").numbered, true);
  }
});

test("theory counting uses the marking guide figure", () => {
  const v = view("Nursery 1", `Count and write the number. ${"🍌".repeat(6)}`, [], undefined, "Answer: 6");
  assert.equal(must(v.picture, "count").groups[0].n, 6);
  assert.equal(v.text, "Count and write the number.");
});

test("MORE and FEWER pictures pick the right group", () => {
  const more = view(
    "Nursery 2",
    `Which group has MORE?   A: ${"🔵".repeat(3)}   B: ${"🔵".repeat(5)}`,
    ["A", "B", "Same", NONE],
    "B"
  );
  assert.equal(more.text, "Which group has MORE?");
  assert.equal(must(more.answerPicture, "compare").winner, "B");
  const fewer = view(
    "Nursery 3",
    `Which group has FEWER?   A: ${"⭐".repeat(6)}   B: ${"⭐".repeat(4)}`,
    ["A", "B", "Same", NONE],
    "B"
  );
  assert.equal(must(fewer.answerPicture, "compare").winner, "B");
  const creche = view("Creche", `Which group has MORE?   A: 🔵   B: ${"🔵".repeat(3)}`, ["A", "Same", "B", NONE], "C");
  assert.equal(must(creche.answerPicture, "compare").winner, "B");
});

test("adding and taking away pictures match the answer key", () => {
  const add = view("KG 1", "🟡 + 🟡🟡 = ______ circles", ["2", "4", "3", NONE], "C");
  assert.equal(add.text, "1 + 2 = ______ circles");
  assert.equal(must(add.answerPicture, "sum").result, 3);

  const add2 = view("Nursery 2", `${"🟡".repeat(3)} + ${"🟡".repeat(2)} = ______ circles`, ["4", "6", "5", NONE], "C");
  assert.equal(must(add2.answerPicture, "sum").result, 5);

  const take = view("KG 2", `${"🐟".repeat(6)} take away ${"🐟".repeat(2)} = ______`, ["3", "5", "4", NONE], "C");
  assert.equal(take.text, "6 take away 2 = ______");
  const sum = must(take.answerPicture, "sum");
  assert.equal(sum.op, "-");
  assert.equal(sum.result, 4);

  const theory = view("Nursery 1", `${"🔴".repeat(2)} + ${"🔴".repeat(3)} = ______`, [], undefined, "Answer: 5");
  assert.equal(must(theory.answerPicture, "sum").result, 5);

  const big = view("Nursery 3", `${"🔺".repeat(4)} + ${"🔺".repeat(5)} = ______ triangles`, ["8", "10", "9", NONE], "C");
  assert.equal(must(big.answerPicture, "sum").result, 9);
});

test("word sums with numbers are drawn too", () => {
  const add = view("KG 2", "Count and add:   3 apples + 2 apples = ___ apples 🍎", [], undefined, "Answer: 5");
  assert.equal(add.text, "Count and add: 3 apples + 2 apples = ___ apples");
  assert.equal(must(add.answerPicture, "sum").result, 5);
  const take = view("KG 2", "Take away:   6 hearts − 2 hearts = ___ hearts", [], undefined, "Answer: 4");
  const sum = must(take.answerPicture, "sum");
  assert.equal(sum.op, "-");
  assert.equal(sum.result, 4);
});

test("groups of: 3 groups of 2 makes 6", () => {
  const v = view(
    "Nursery 3",
    "3 groups of 2:  🟢🟢  🟢🟢  🟢🟢  =  ______ circles",
    ["5", "6", "7", NONE],
    "B"
  );
  assert.equal(v.text, "3 groups of 2 = ______ circles");
  const pic = must(v.picture, "groups");
  assert.equal(pic.times * pic.per, 6);
});

test("missing-number rows leave blanks and fill them for the teacher", () => {
  const obj = view("KG 1", "Missing number:  1,  2,  __,  4", ["3", "5", "6", NONE], "A");
  assert.equal(obj.text, "Missing number:");
  const pic = must(obj.picture, "sequence");
  assert.deepEqual(pic.cells.map((c) => c.blank), [false, false, true, false]);
  const filled = must(obj.answerPicture, "sequence");
  assert.equal(filled.cells[2].text, "3");

  const theory = view("KG 1", "Write the missing numbers.   1,  2,  ___,  4,  ___,  6", [], undefined, "Answer: 3, 5");
  const t = must(theory.answerPicture, "sequence");
  assert.deepEqual(t.cells.map((c) => c.text), ["1", "2", "3", "4", "5", "6"]);

  const letters = view("Nursery 2", "Write the missing letters.   a,  b,  ___,  d,  ___,  f,  g,  ___", [], undefined, "Answer: c, e, h");
  assert.deepEqual(
    must(letters.answerPicture, "sequence").cells.map((c) => c.text),
    ["a", "b", "c", "d", "e", "f", "g", "h"]
  );

  const tens = view("Nursery 1", "Count in tens:  10,  20,  ___,  40,  ___", [], undefined, "Answer: 30, 50");
  assert.equal(must(tens.answerPicture, "sequence").cells[4].text, "50");

  const twos = view("Nursery 2", "Count in twos:  2,  4,  6,  ___", ["7", "9", "8", NONE], "C");
  assert.equal(must(twos.answerPicture, "sequence").cells[3].text, "8");
});

test("writing a run of numbers gives empty boxes", () => {
  const v = view("Nursery 3", "Write the numbers from 15 to 20.", [], undefined, "Answer: 15, 16, 17, 18, 19, 20");
  assert.equal(must(v.picture, "sequence").cells.length, 6);
  assert.equal(must(v.answerPicture, "sequence").cells[5].text, "20");
  assert.equal(must(view("KG 1", "Write the numbers 1 to 5.").picture, "sequence").cells.length, 5);
});

test("before and after questions", () => {
  const after = view("KG 1", "Which number comes after 4?", ["3", "5", "6", NONE], "B");
  assert.deepEqual(must(after.picture, "sequence").cells.map((c) => c.text), ["4", ""]);
  assert.equal(must(after.answerPicture, "sequence").cells[1].text, "5");
  const before = view("KG 2", "Which number comes before 20?", ["18", "21", "19", NONE], "C");
  assert.equal(must(before.answerPicture, "sequence").cells[0].text, "19");
  const letter = view("KG 1", "Circle the letter that comes after D. ⭕", ["C", "F", "E", NONE], "C");
  assert.equal(letter.text, "Circle the letter that comes after D.");
  assert.equal(must(letter.answerPicture, "sequence").cells[1].text, "E");
});

test("shape questions", () => {
  const sides = view("Nursery 1", "How many sides has a triangle? 🔺", ["4", "3", "5", NONE], "B");
  assert.equal(sides.text, "How many sides has a triangle?");
  assert.equal(must(sides.picture, "shape").shape, "triangle");
  assert.equal(must(sides.answerPicture, "shape").mark, "sides");
  const corners = view("Nursery 2", "How many corners has a square? ⬛", ["3", "4", "5", NONE], "B");
  assert.equal(must(corners.answerPicture, "shape").mark, "corners");
  const rect = view("Nursery 3", "How many sides has a rectangle?", ["3", "5", "4", NONE], "C");
  assert.equal(must(rect.picture, "shape").shape, "rectangle");

  const words = view("Nursery 1", "Which shape is round?", ["square", "circle", "triangle", NONE], "B");
  assert.deepEqual(
    must(words.picture, "shapes").items.map((i) => i.shape),
    ["square", "circle", "triangle"]
  );
  const notShapes = view("KG 2", "Which one is a shape?", ["bag", "table", "circle", "chair"], "C");
  assert.equal(notShapes.picture, null);
});

test("emoji options are left for the option pictures and the duplicate hint is removed", () => {
  const colour = view("Creche", "Circle the RED colour. ⭕🔴", ["🔴", "🟢", "🔵", NONE], "A");
  assert.equal(colour.text, "Circle the RED colour.");
  assert.equal(colour.picture, null);
  const shape = view("KG 1", "Which shape is a triangle? 🔺", ["⬛", "🔺", "⭕", NONE], "B");
  assert.equal(shape.text, "Which shape is a triangle?");
  const odd = view("Nursery 2", "Which one does NOT belong? 🔴 🔵 🟢 🐶", ["🔴", "🔵", "🟢", "🐶"], "D");
  assert.equal(odd.text, "Which one does NOT belong?");
});

test("colour mixing and primary colours", () => {
  const mix = view("Nursery 2", "Mix 🔴 red and 🟡 yellow to get ______", ["orange", "green", "blue", NONE], "A");
  assert.equal(mix.text, "Mix red and yellow to get ______");
  const pic = must(mix.picture, "mix");
  assert.deepEqual([pic.a, pic.b], ["red", "yellow"]);
  assert.equal(must(mix.answerPicture, "mix").result, "orange");
  const purple = view("Nursery 3", "Mix 🔵 blue and 🔴 red to get ______", ["orange", "green", "purple", NONE], "C");
  assert.equal(must(purple.answerPicture, "mix").result, "purple");
  const primary = view("Nursery 2", "The three primary colours are red, blue and ______ 🔴🔵", ["green", "black", "yellow", NONE], "C");
  assert.equal(primary.text, "The three primary colours are red, blue and ______");
  assert.deepEqual(must(primary.answerPicture, "swatches").items, ["red", "blue", "yellow"]);
});

test("odd one out lines the pictures up with the option letters", () => {
  const v = view("KG 1", "Which one is different? 🐶 🐱 🍎 🐔", ["dog", "cat", "apple", "hen"], "C");
  const pic = must(v.picture, "cards");
  assert.deepEqual(pic.items.map((i) => i.letter), ["A", "B", "C", "D"]);
  assert.equal(must(v.answerPicture, "cards").ring, 2);

  // The options are in a different order from the pictures here, so letters must follow the options.
  const mixed = view("Nursery 1", "Which one does NOT belong? 🍌 🍊 🥭 🚗", ["banana", "orange", "car", "mango"], "C");
  const cards = must(mixed.picture, "cards");
  assert.deepEqual(cards.items.map((i) => i.letter), ["A", "B", "D", "C"]);
  assert.equal(must(mixed.answerPicture, "cards").ring, 3);

  const three = view("Creche", "Which one is different? 🍎 🍌 🐶", ["apple", "banana", "dog", NONE], "C");
  assert.equal(must(three.answerPicture, "cards").ring, 2);
});

test("fingers, face, flag and rainbow", () => {
  const hand = view("KG 1", "How many fingers are on one hand? 🖐️", ["4", "5", "10", NONE], "B");
  assert.equal(hand.text, "How many fingers are on one hand?");
  assert.equal(must(hand.picture, "hand").hands, 1);
  const two = view("Nursery 1", "How many fingers are on two hands? 🖐️", ["5", "10", "20", NONE], "B");
  assert.equal(must(two.picture, "hand").hands, 2);

  const show = view("Creche", "Show me two fingers. 🖐️", [], undefined, "Answer: Shows two fingers");
  assert.equal(show.picture, null);
  assert.equal(must(show.answerPicture, "hand").fingers, 2);

  const eyes = view("Creche", "How many eyes do we have? 👀", ["1", "2", "4", NONE], "B");
  assert.equal(must(eyes.picture, "face").show, undefined);
  assert.deepEqual(must(eyes.answerPicture, "face").show, ["eyes"]);

  const point = view("Creche", "Point to your nose, eyes, mouth and ears. 👀👂", [], undefined, "Answer: Points to all four correctly");
  assert.deepEqual(must(point.answerPicture, "face").show, ["nose", "eyes", "mouth", "ears"]);

  const flag = view("Nursery 2", "Our national flag has ______ stripes. 🟢⚪🟢", ["2", "3", "5", NONE], "B");
  assert.equal(flag.text, "Our national flag has ______ stripes.");
  assert.equal(flag.picture, null);
  assert.equal(must(flag.answerPicture, "flag").labelled, true);

  const draw = view("Nursery 1", "Name two colours of the rainbow. 🌈", [], undefined, "Answer: Any two e.g. red, blue, green");
  assert.equal(must(draw.picture, "rainbow").labelled, undefined);
  assert.equal(must(draw.answerPicture, "rainbow").labelled, true);
  const count = view("Nursery 2", "A rainbow has ______ colours. 🌈", ["3", "7", "10", NONE], "B");
  assert.equal(count.picture, null, "the rainbow must not give away the count");
});

test("tracing a letter gives a dotted guide and a solid answer", () => {
  const v = view("Creche", "Write or trace the letter A.", [], undefined, "Answer: Writes or traces A");
  assert.equal(must(v.picture, "letter").dotted, true);
  assert.equal(must(v.answerPicture, "letter").dotted, false);
});

test("leftover emoji at the end become one picture; emoji in the middle are left alone", () => {
  const scene = view("KG 1", "Who made us? 🙏", ["farmer", "God", "teacher", NONE], "B");
  assert.equal(scene.text, "Who made us?");
  assert.deepEqual(must(scene.picture, "scene").icons, ["🙏"]);

  const circle = view("KG 1", "Circle the CAPITAL letter. ⭕", ["a", "B", "c", NONE], "B");
  assert.equal(circle.text, "Circle the CAPITAL letter.");
  assert.equal(circle.picture, null);

  // ("Which one is bigger? 🐘 or 🐜" now has its own rule that draws both animals as cards.)
  const middle = view("Nursery 1", "Which one can fly? 🐦 or 🐟", ["bird", "fish", "both", NONE], "A");
  assert.equal(middle.text, "Which one can fly? 🐦 or 🐟");
  assert.equal(middle.picture, null);

  const colour = view("KG 1", "Colour the circle red. ⭕ (The teacher checks.)", [], undefined, "Answer: Circle coloured red");
  assert.equal(colour.text, "Colour the circle red. ⭕ (The teacher checks.)");
});

test("printing never gets answer pictures", () => {
  const v = view("KG 1", `Count the apples. ${"🍎".repeat(4)}`, ["3", "4", "5", NONE], "B", undefined, false);
  assert.ok(v.picture);
  assert.equal(v.answerPicture, null);
  const flag = view("Nursery 2", "Our national flag has ______ stripes. 🟢⚪🟢", ["2", "3", "5", NONE], "B", undefined, false);
  assert.equal(flag.answerPicture, null);
});

test("stripEmoji tidies spacing", () => {
  assert.equal(stripEmoji("Count the stars. ⭐⭐"), "Count the stars.");
  assert.equal(stripEmoji("Mix 🔴 red and 🟡 yellow"), "Mix red and yellow");
  assert.equal(stripEmoji("We say ______ when we pray. 🙏"), "We say ______ when we pray.");
  assert.equal(stripEmoji("Jesus loves ______ ❤️"), "Jesus loves ______");
});

// ---------- plain sums, senses, bigger/smaller, count aloud ----------

test("a small plain sum is drawn as counters, with the answer only on the answer picture", () => {
  const v = view("Nursery 1", "2 + 3 = ______", ["4", "5", "6", NONE], "B");
  const q = must(v.picture, "sum");
  assert.equal(q.op, "+");
  assert.equal(q.a.n, 2);
  assert.equal(q.b.n, 3);
  assert.equal(q.result, undefined, "the question picture must not show the result");
  assert.equal(must(v.answerPicture, "sum").result, 5);
  assert.equal(v.text, "2 + 3 = ______");
  assert.equal(view("Nursery 1", "2 + 3 = ______", ["4", "5", "6", NONE], "B", undefined, false).answerPicture, null);
});

test("a small plain take-away uses crossed-out counters", () => {
  const v = view("Nursery 2", "8 − 3 = ______", ["4", "5", "6", NONE], "B");
  const q = must(v.picture, "sum");
  assert.equal(q.op, "-");
  assert.equal(q.a.n, 8);
  assert.equal(q.b.n, 3);
  assert.equal(must(v.answerPicture, "sum").result, 5);
  assert.equal(must(view("KG 2", "10 − 6 = ______").picture, "sum").b.n, 6);
});

test("sums that are too big to draw, or not sums, get no counters", () => {
  assert.equal(view("Nursery 3", "12 + 6 = ___").picture, null);
  assert.equal(view("Nursery 3", "20 − 8 = ___").picture, null);
  assert.equal(view("Nursery 3", "9 + 8 = ___").picture, null);
  assert.equal(view("Nursery 3", "3 − 5 = ___").picture, null);
  assert.equal(view("Nursery 3", "Write in words:  6 = ______    9 = ______").picture, null);
});

test("plain sums are only drawn for the lower classes", () => {
  assert.equal(view("Primary 1", "2 + 3 = ______", ["4", "5", "6", NONE], "B").picture, null);
});

test("'We see with our ___' shows a face and rings the part only on the answer picture", () => {
  for (const [text, part] of [
    ["We see with our ______", "eyes"],
    ["We use our ______ to hear.", "ears"],
    ["We smell with our ______", "nose"],
    ["What do we use to see?", "eyes"],
  ] as const) {
    const v = view("Nursery 1", text, ["a", "b", "c", NONE], "A");
    const q = must(v.picture, "face");
    assert.equal(q.show, undefined, `${text}: the question face must not point at the answer`);
    assert.deepEqual(must(v.answerPicture, "face").show, [part], text);
  }
});

test("'Which one is bigger?' shows both animals as picture cards and rings the right one", () => {
  const v = view("Nursery 1", "Which one is bigger? 🐘 or 🐜", ["elephant", "ant", "same size", NONE], "A");
  assert.equal(v.text, "Which one is bigger?");
  const q = must(v.picture, "cards");
  assert.equal(q.items.length, 2);
  assert.equal(q.ring, undefined);
  assert.equal(must(v.answerPicture, "cards").ring, 0);
});

test("'Count from 1 to 10 aloud.' shows the numbers in a row", () => {
  const q = must(view("KG 1", "Count from 1 to 10 aloud.").picture, "sequence");
  assert.equal(q.cells.length, 10);
  assert.equal(q.cells[0].text, "1");
  assert.equal(q.cells[9].text, "10");
  assert.ok(q.cells.every((c) => !c.blank));
});


test("ordinary text-only lower-class counting questions receive object pictures", () => {
  for (const className of ["Creche", "KG 1", "KG 2", "Nursery 1", "Nursery 2", "Nursery 3"]) {
    const v = view(className, "Count the cups in this group: cup, cup, cup, cup.");
    const picture = must(v.picture, "count");
    assert.equal(picture.groups[0].icon, "🥤");
    assert.equal(picture.groups[0].n, 4);
  }
  const fingers = view("Creche", "Count the fingers in this group: finger, finger, finger, finger, finger.");
  assert.equal(must(fingers.picture, "count").groups[0].n, 5);
  assert.equal(
    view("KG 1", "Count the cups in this group: cup, cup, cup, cup.", [], undefined, undefined, false).answerPicture,
    null
  );
});

test("text-described groups are drawn side by side without giving away the answer", () => {
  const v = view("Nursery 2", "Which group has more? Group A has 2 stones. Group B has 5 stones.", ["A", "B", "Same", NONE], "B");
  const picture = must(v.picture, "compare");
  assert.equal(picture.a.n, 2);
  assert.equal(picture.b.n, 5);
  assert.equal(picture.a.icon, "🪨");
  assert.equal(picture.winner, undefined);
  assert.equal(must(v.answerPicture, "compare").winner, "B");
});

test("story addition and subtraction are illustrated with the named objects", () => {
  const add = view("KG 2", "There are 2 oranges. Add 1 more orange. How many oranges are there now?", [], undefined, "Answer: 3");
  const addPicture = must(add.picture, "sum");
  assert.equal(addPicture.a.icon, "🍊");
  assert.equal(addPicture.a.n, 2);
  assert.equal(addPicture.b.n, 1);
  assert.equal(addPicture.result, undefined);
  assert.equal(must(add.answerPicture, "sum").result, 3);

  const take = view("Nursery 3", "There are 5 blocks. Take away 2 blocks. How many blocks remain?", [], undefined, "Answer: 3");
  const takePicture = must(take.picture, "sum");
  assert.equal(takePicture.op, "-");
  assert.equal(takePicture.a.icon, "🧱");
  assert.equal(must(take.answerPicture, "sum").result, 3);
});

test("word, animal, colour and object choices show four labelled picture options", () => {
  const fruit = view("Creche", "Which word names a fruit?", ["book", "banana", "shoe", "bus"], "B");
  const fruitCards = must(fruit.picture, "cards");
  assert.deepEqual(fruitCards.items.map((item) => item.letter), ["A", "B", "C", "D"]);
  assert.equal(must(fruit.answerPicture, "cards").ring, 1);

  const animal = view("KG 1", "Which animal says meow?", ["cow", "hen", "dog", "cat"], "D");
  assert.equal(must(animal.picture, "cards").items[3].icon, "🐱");
  assert.equal(must(animal.answerPicture, "cards").ring, 3);

  const colour = view("Nursery 1", "Which colour is a leaf often?", ["blue", "red", "green", "yellow"], "C");
  assert.equal(must(colour.picture, "cards").items[2].icon, "🟢");

  const object = view("Nursery 2", "Which object makes a ringing sound when it is rung?", ["bell", "blanket", "cup", "shoe"], "A");
  assert.equal(must(object.picture, "cards").items[0].icon, "🔔");
});


test("production wording variants for dots, stars and numbered groups are illustrated", () => {
  const dots = view("KG 1", "Count the dots: one dot, one dot, one dot, one dot, one dot. How many dots are there?");
  assert.equal(must(dots.picture, "count").groups[0].n, 5);

  const stars = view("Nursery 1", "Count these stars: star, star, star, star, star.");
  assert.equal(must(stars.picture, "count").groups[0].icon, "⭐");
  assert.equal(must(stars.picture, "count").groups[0].n, 5);

  const numbered = view("Creche", "Which group has more cups? Group 1 has 2 cups. Group 2 has 4 cups.", ["Group 1", "Group 2", "Both", NONE], "B");
  const groups = must(numbered.picture, "compare");
  assert.equal(groups.a.n, 2);
  assert.equal(groups.b.n, 4);
  assert.equal(must(numbered.answerPicture, "compare").winner, "B");
});

test("word-choice illustrations include production vocabulary beyond the first pilot", () => {
  const livingWater = view("Creche", "Which animal lives in water?", ["Cat", "Dog", "Fish", "Hen"], "C");
  assert.equal(must(livingWater.picture, "cards").items[2].icon, "🐟");

  const fly = view("KG 1", "Which animal can fly?", ["Fish", "Goat", "Dog", "Bird"], "D");
  assert.equal(must(fly.picture, "cards").items[3].icon, "🐦");

  const colour = view("KG 1", "Which word is a colour?", ["Table", "Spoon", "Bag", "Yellow"], "D");
  assert.equal(must(colour.picture, "cards").items[3].icon, "🟡");
});


test("production lower-class prompts with teacher setup text still get pictures", () => {
  const oranges = view("KG 1", "A tray has 6 oranges. How many oranges are on the tray?");
  assert.equal(must(oranges.picture, "count").groups[0].n, 6);

  const fingers = view("Creche", "The teacher places five real fingers (or a picture of a hand with five fingers) in front of the child. Count the fingers.");
  assert.equal(must(fingers.picture, "count").groups[0].n, 5);

  const apples = view("Creche", "The teacher shows a large number card 4 and four real apples (or a clear picture of four apples). Which number matches the apples?");
  assert.equal(must(apples.picture, "count").groups[0].n, 4);

  const colouredBalls = view("Creche", "The teacher places one red ball, one blue ball and one yellow ball in a row on the table. How many real balls are in the row?");
  assert.deepEqual(must(colouredBalls.picture, "count").groups.map((group) => group.icon), ["🔴", "🔵", "🟡"]);
});

test("natural-language arithmetic and quantity patterns are illustrated", () => {
  const takeAway = view("Nursery 2", "What is 8 take away 3?", ["4", "5", "6", NONE], "B");
  assert.equal(must(takeAway.picture, "sum").op, "-");
  assert.equal(must(takeAway.answerPicture, "sum").result, 5);

  const givenAway = view("Nursery 3", "There are 14 guavas. Five are given away. How many are left?");
  assert.equal(must(givenAway.picture, "sum").op, "-");
  assert.equal(must(givenAway.answerPicture, "sum").result, 9);

  const more = view("Nursery 3", "Amina has 15 crayons. Ben has 12 crayons. How many more crayons does Amina have?");
  assert.equal(must(more.picture, "sum").op, "-");
  assert.equal(must(more.answerPicture, "sum").result, 3);

  const mixed = view("Nursery 3", "There are 4 cups and 3 plates on a table. How many things are there altogether?");
  assert.equal(must(mixed.picture, "sum").a.n, 4);
  assert.equal(must(mixed.answerPicture, "sum").result, 7);

  const groups = view("Nursery 3", "Three bowls have 4 dates in each bowl. How many dates are there altogether?");
  assert.equal(must(groups.picture, "groups").times, 3);
  assert.equal(must(groups.picture, "groups").per, 4);
});

test("number words, missing-number prompts and four shape choices receive visuals", () => {
  const word = view("KG 1", "Which word names the numeral 7?", ["Seven", "Six", "Nine", "Two"], "A");
  assert.equal(must(word.picture, "sequence").cells[0].text, "7");

  const missing = view("Nursery 3", "What number is missing? 32, 33, __, 35", ["34", "36", "31", "33"], "A");
  assert.equal(must(missing.picture, "sequence").cells.length, 4);

  const next = view("Nursery 3", "What number comes next? 2, 4, 6, __", ["7", "8", "9", "10"], "B");
  assert.equal(must(next.picture, "sequence").cells[3].blank, true);

  const shapes = view("Nursery 3", "Which shape has four equal sides?", ["rectangle", "square", "triangle", "circle"], "B");
  assert.equal(must(shapes.picture, "shapes").items.length, 4);

  const pattern = view("KG 1", "Complete the pattern: red, blue, red, blue, __.", ["Blue", "Green", "Yellow", "Red"], "A");
  assert.deepEqual(must(pattern.picture, "swatches").items, ["red", "blue", "red", "blue"]);
});


test("group comparisons and bowl quantities use the real question wording", () => {
  const groups = view("Creche", "The teacher places two groups of real cups: Group 1 has 2 cups, Group 2 has 4 cups. Which group has more cups?", ["Group 1", "Group 2", "Both groups", NONE], "B");
  assert.equal(must(groups.picture, "compare").a.n, 2);
  assert.equal(must(groups.picture, "compare").b.n, 4);
  assert.equal(must(groups.answerPicture, "compare").winner, "B");

  const bowls = view("KG 1", "One bowl has 3 beans. Another bowl has 5 beans. Which bowl has more beans?", ["The first bowl", "The second bowl", "Both", NONE], "B");
  assert.equal(must(bowls.picture, "compare").a.n, 3);
  assert.equal(must(bowls.picture, "compare").b.n, 5);
  assert.equal(must(bowls.answerPicture, "compare").winner, "B");
});

test("dot rows and colour patterns are drawn as pupil-facing visuals", () => {
  const dots = view("Nursery 3", "A card shows 2 rows of dots. The first row has 6 dots and the second row has 3 dots. How many dots are there altogether?");
  const dotSum = must(dots.picture, "sum");
  assert.equal(dotSum.a.n, 6);
  assert.equal(dotSum.b.n, 3);
  assert.equal(dotSum.result, undefined);

  const pattern = view("Nursery 3", "A colour pattern goes red, blue, blue, red, blue, __. Which colour comes next?");
  assert.deepEqual(must(pattern.picture, "swatches").items, ["red", "blue", "blue", "red", "blue"]);
});

test("lower-class theory papers replace teacher-provided materials with printed pictures", () => {
  const creche = illustrateTheory({
    className: "Creche",
    text: "Materials: chunky crayon and plain paper. With the real crayon, draw 3 round circles on the paper (like three real balls).",
  });
  assert.equal(creche.text, "With the real crayon, draw 3 round circles on the paper (like three real balls).");
  assert.equal(must(creche.picture, "count").groups[0].n, 3);

  const balloons = illustrateTheory({
    className: "Creche",
    text: "Materials: crayon and paper with 5 real balloon outlines drawn by the teacher. Colour 4 of the balloons.",
  });
  assert.equal(must(balloons.picture, "count").groups[0].n, 5);

  const shapes = illustrateTheory({
    className: "KG 1",
    text: "Materials: pencil and paper. Draw one circle and one triangle.",
  });
  assert.equal(must(shapes.picture, "shapes").items.length, 2);

  const kg2 = illustrateTheory({
    className: "KG 2",
    text: "Materials: a teacher-prepared worksheet with 8 outlined stars and crayons. Colour exactly 6 stars and leave the other 2 uncoloured.",
  });
  assert.equal(must(kg2.picture, "count").groups[0].n, 8);

  const wash = illustrateTheory({
    className: "Nursery 1",
    text: "Materials: basin, clean water, soap and towel (set out by the teacher). Show how you wash your hands before eating.",
  });
  assert.deepEqual(must(wash.picture, "scene").icons, ["🚰", "🧼", "👐", "🧻"]);
  assert.ok(!wash.text.startsWith("Materials:"));

  const letters = illustrateTheory({
    className: "Nursery 2",
    text: "Materials: letter cards p, e and n. The teacher says the sounds slowly. Put the cards in order and say the word.",
  });
  assert.equal(must(letters.picture, "cards").items.length, 3);
  assert.ok(!letters.text.startsWith("Materials:"));

  const sequence = illustrateTheory({
    className: "Nursery 3",
    text: "Materials: numeral cards 3, 6, 9, 12, 14, 15 and 16. Choose the card that continues the pattern.",
  });
  assert.equal(must(sequence.picture, "sequence").cells.length >= 4, true);

  const upper = illustrateTheory({ className: "Primary 1", text: "Materials: counters. Draw 3 circles." });
  assert.equal(upper.picture, null);
  assert.ok(upper.text.startsWith("Materials:"));
});

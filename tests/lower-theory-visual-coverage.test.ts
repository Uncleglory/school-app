import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { illustrateTheory, type Picture } from "../src/lib/exam-pictures";

const quantitative: [string, string, Picture["kind"]][] = [
  ["Creche", "Materials: 4 large cards — 2 with clear pictures of circles and 2 with clear pictures of squares. Place the real cards in front of the learner. Match each card to another card with the same shape.", "shapes"],
  ["Creche", "Materials: 3 large real building blocks. Stack the blocks to make a tower using both hands.", "count"],
  ["Creche", "Materials: 2 real toy cups and 2 real toy spoons on the table. Put one spoon in each cup.", "scene"],
  ["KG 1", "Materials: 4 large counters—2 smooth and 2 ridged. Instruction: Put the smooth counters together and the ridged counters together.", "textures"],
  ["KG 1", "Materials: A plastic cup and a large spoon. Instruction: Put the spoon beside the cup, then put it inside the cup.", "relation"],
  ["KG 1", "Materials: 3 large picture cards showing washing hands, eating a meal, and wiping the mouth with a napkin. Instruction: Arrange the cards in order: first, next, last.", "scene"],
  ["KG 2", "Materials: pencil and paper. Instruction: Draw exactly 8 short sticks on your paper.", "count"],
  ["KG 2", "Materials: 4 red paper circles and 3 blue paper circles. Instruction: Make one group of red circles and one group of blue circles. Then write how many red circles there are.", "count"],
  ["KG 2", "Materials: your hands. Instruction: Show 6 fingers. You may use both hands.", "hand"],
  ["Nursery 1", "Materials: paper and crayon. Instruction: Draw 7 short lines on the paper.", "count"],
  ["Nursery 1", "Materials: 5 counters and number cards showing 0 to 10. Instruction: Count the counters and place the matching number card beside them.", "count"],
  ["Nursery 1", "Materials: number cards showing 1, 2, 3 and 4. Arrange the cards from smallest to biggest.", "sequence"],
  ["Nursery 2", "Materials: paper and pencil. Draw 12 short sticks in one row, then count them.", "count"],
  ["Nursery 2", "Materials: 8 counters and 2 cups. Put all the counters equally into the cups. How many counters are in each cup?", "groups"],
  ["Nursery 2", "Materials: 4 round bottle tops and 4 square blocks. Make one group of bottle tops and one group of blocks.", "count"],
  ["Nursery 3", "Materials: paper and crayons. Draw 12 circles. Colour exactly 4 of them.", "count"],
  ["Nursery 3", "Materials: pencil and paper. Continue the shape pattern by drawing the next two shapes: triangle, square, square, triangle, square, square, __, __.", "sequence"],
  ["Nursery 3", "Materials: three paper strips labelled 3 cm, 5 cm, and 8 cm. Arrange the strips from shortest to longest.", "measure"],
];

test("all 18 live lower-class quantitative theory questions have a matching picture", () => {
  for (const [className, text, kind] of quantitative) {
    const view = illustrateTheory({ className, text });
    assert.ok(view.picture, `${className}: ${text}`);
    assert.equal(view.picture.kind, kind, `${className}: ${text}`);
    assert.ok(!/^Materials:/i.test(view.text), `${className}: teacher materials leaked into pupil prompt`);
  }
});

const practical: [string, string][] = [
  ["Creche", "An adult provides a basin with clean water, soap and a towel. With adult help, show how to wash and dry your hands."],
  ["KG 1", "Materials: paper, pencil and crayons. Draw a simple house with walls and a roof. Colour the roof red."],
  ["KG 2", "Materials: a clean leaf provided by the teacher, paper and a large crayon. Place the leaf under the paper and rub the side of the crayon over the paper to make a leaf rubbing."],
  ["Nursery 1", "Materials: one dry sponge, one sponge made damp with clean water, and a tray. The teacher places both sponges on the tray and asks the child to point to the wet sponge and say whether it is wet or dry."],
  ["Nursery 2", "Name two safe actions a child should take when walking near a road."],
  ["Nursery 2", "Name two things used to clean a home."],
  ["Nursery 3", "Materials: none. Make this sound pattern two times: clap your hands twice, then tap your knees once."],
  ["Nursery 3", "Materials: three cards labelled “wet hands,” “rub with soap,” and “rinse and dry.” Give the learner the mixed-up cards and ask them to arrange the steps in the order for washing hands."],
];

test("common practical theory tasks are illustrated as self-contained paper prompts", () => {
  for (const [className, text] of practical) {
    const view = illustrateTheory({ className, text });
    assert.ok(view.picture, `${className}: ${text}`);
    assert.ok(!/^Materials:/i.test(view.text), `${className}: Materials prefix remains`);
  }
});

type BankQuestion = { class: string; subject: string; number: number; text: string };
const fullBank = JSON.parse(readFileSync("tests/fixtures/lower-theory-questions.json", "utf8")) as BankQuestion[];

test("all 180 published lower-class theory questions have a relevant printed illustration", () => {
  const uncovered = fullBank.filter((q) => !illustrateTheory({ className: q.class, text: q.text }).picture);
  assert.deepEqual(
    uncovered.map((q) => `${q.class} / ${q.subject} #${q.number}: ${q.text}`),
    []
  );
});

test("all 180 pupil-facing prompts remove teacher material and setup labels", () => {
  const unresolved = fullBank.filter((q) => {
    const text = illustrateTheory({ className: q.class, text: q.text }).text;
    return /Materials:|Practical task:|Oral task:|\\bInstructions?:|teacher-provided|set out by the teacher|provided by the teacher|with adult help|with adult guidance|with adult supervision/i.test(text);
  });
  assert.deepEqual(
    unresolved.map((q) => `${q.class} / ${q.subject} #${q.number}: ${q.text}`),
    []
  );
});

test("paper exams do not depend on teacher-supplied props or role-play materials", () => {
  const remainingHandsOn = fullBank.filter((q) => {
    const text = illustrateTheory({ className: q.class, text: q.text }).text;
    return /with a partner|adult instruction:|act out what you would do|teacher-provided|teacher-approved|set out by the teacher|real cards|real toy|real spoon|real crayon|put 6 counters|put 7 counters|share the counters equally|put all the counters equally|mix the red and yellow paint|paint one orange patch|dip the sponge|leaf under the paper|rub the side of the crayon|child-safe glue|pre-cut coloured paper shapes|pan balance|opaque bags|put one bag on each pan|make one ball and one snake-shaped roll|arrange and paste the shapes|stack the blocks|build the tower together|teacher places a school item|teacher provides a basin|with adult help|with adult guidance/i.test(text);
  });
  assert.deepEqual(
    remainingHandsOn.map((q) => `${q.class} / ${q.subject} #${q.number}: ${q.text}`),
    []
  );
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./learning-tools.mjs";

const { validateLesson, publicLesson, shuffle } = loadTs("src/lib/learning.ts");
const { hashStaffPassword, verifyStaffPassword, strongPassword } = loadTs("src/lib/server/staff-password.ts");
const material = { title: "Lesson", description: "Description", goal: "Goal", sections: [{ title: "Section", paragraphs: ["Text"] }], example: "Example", exercise: ["Exercise"] };
const question = { id: "question", prompt: { ru: "Вопрос", en: "Question" }, options: ["a", "b", "c", "d"].map(id => ({ id, text: { ru: id, en: id } })), correct_option_id: "c", explanation: { ru: "Объяснение", en: "Explanation" } };
const lesson = { id: "lesson", version: 1, slug: "lesson", position: 0, duration_minutes: 10, published: false, content: { ru: material, en: material }, quiz: [question] };

test("lesson validation requires four unique choices and a valid correct answer", () => {
  assert.equal(validateLesson(lesson).quiz.length, 1);
  for (const change of [{ options: question.options.slice(0, 3) }, { options: [...question.options.slice(0, 3), question.options[0]] }, { correct_option_id: "unknown" }, { prompt: { ru: "Вопрос", en: "" } }]) {
    assert.throws(() => validateLesson({ ...lesson, quiz: [{ ...question, ...change }] }));
  }
  assert.throws(() => validateLesson({ ...lesson, content: { ru: material } }));
  assert.throws(() => validateLesson({ ...lesson, quiz: [question, question] }));
});

test("public lessons never expose grading keys or explanations", () => {
  const serialized = JSON.stringify(publicLesson(lesson));
  assert.equal(serialized.includes("correct_option_id"), false);
  assert.equal(serialized.includes("explanation"), false);
  assert.equal(publicLesson(lesson).quiz[0].options.length, 4);
});

test("shuffling preserves answer identifiers and does not mutate stored questions", () => {
  const before = JSON.stringify(question.options);
  const shuffled = shuffle(question.options, () => 0);
  assert.equal(JSON.stringify(question.options), before);
  assert.notEqual(JSON.stringify(shuffled), before);
  assert.deepEqual([...shuffled.map(o => o.id)].sort(), ["a", "b", "c", "d"]);
  assert.equal(shuffled.find(o => o.id === question.correct_option_id).text.en, "c");
});

test("staff credentials reject weak passwords and verify salted scrypt hashes", async () => {
  assert.equal(strongPassword("123"), false);
  assert.equal(strongPassword("a".repeat(32)), false);
  const password = "Reliable-Example-2026!";
  assert.equal(strongPassword(password), true);
  const first = await hashStaffPassword(password);
  const second = await hashStaffPassword(password);
  assert.notEqual(first, second);
  assert.equal(first.includes(password), false);
  assert.equal(await verifyStaffPassword(password, first), true);
  assert.equal(await verifyStaffPassword("incorrect", first), false);
  assert.equal(await verifyStaffPassword(password), false);
});

{
  const { validateLesson: validate } = loadTs("src/lib/learning.ts");
  const m = lang => ({ title: `T ${lang}`, description: "D", goal: "G", sections: [{ title: "S", paragraphs: ["P"] }], example: "E", exercise: ["X"] });
  const q = kk => ({ id: "q", prompt: { ru: "В", en: "Q", ...kk }, explanation: { ru: "О", en: "E", ...kk }, correct_option_id: "a", options: ["a", "b", "c", "d"].map(id => ({ id, text: { ru: id + "р", en: id + "e", ...(kk ? { kk: id + "k" } : {}) } })) });
  const base = { slug: "kk-test", position: 1, duration_minutes: 5, published: false, version: 1 };
  validate({ ...base, content: { ru: m("ru"), en: m("en") }, quiz: [q()] });
  validate({ ...base, content: { ru: m("ru"), en: m("en"), kk: m("kk") }, quiz: [q({ kk: "қ" })] });
  let failed = false; try { validate({ ...base, content: { ru: m("ru"), en: m("en"), kk: m("kk") }, quiz: [q()] }); } catch { failed = true; }
  if (!failed) throw new Error("Kazakh lesson without Kazakh quiz must be rejected");
  console.log("PASS: optional but complete Kazakh lesson version.");
}

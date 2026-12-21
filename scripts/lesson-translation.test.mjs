import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { loadTs } from "./learning-tools.mjs";

const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/lib/lesson-translation.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText, { exports, require: () => loadTs("src/lib/learning.ts"), structuredClone, Set, Map, TextEncoder });
const { translateLesson, splitTranslationText } = exports;
const material = { title: "Риск", description: "Описание", goal: "Цель", sections: [{ title: "Раздел", paragraphs: ["Первый абзац", "Второй абзац"], points: ["Пункт"] }], example: "Пример $250", exercise: ["Шаг"], sources: [{ title: "Источник", href: "https://example.com/ru" }] };
const lesson = { id: "lesson", version: 3, slug: "translation-test", position: 0, duration_minutes: 5, published: false, content: { ru: material, en: {} }, quiz: [{ id: "q1", prompt: { ru: "Вопрос", en: "" }, explanation: { ru: "Объяснение", en: "" }, correct_option_id: "c", options: ["a", "b", "c", "d"].map(id => ({ id, text: { ru: `Ответ ${id}`, en: "" } })) }] };

test("translation covers the complete lesson and quiz without changing IDs, answer keys, links or the original", async () => {
  const before = JSON.stringify(lesson);
  const translated = await translateLesson(lesson, "ru", async (texts, source, target) => {
    assert.equal(source, "ru"); assert.equal(target, "en");
    assert.equal(texts.length, new Set(texts).size);
    return texts.map(text => `EN ${text}`);
  });
  assert.equal(JSON.stringify(lesson), before);
  assert.equal(JSON.stringify(translated.content.ru), JSON.stringify(material));
  assert.equal(translated.content.en.sections[0].points[0], "EN Пункт");
  assert.equal(translated.content.en.sources[0].href, material.sources[0].href);
  assert.equal(translated.content.en.sources[0].title, "EN Источник");
  assert.equal(translated.quiz[0].prompt.en, "EN Вопрос");
  assert.equal(translated.quiz[0].explanation.en, "EN Объяснение");
  assert.equal(translated.quiz[0].options[2].id, "c");
  assert.equal(translated.quiz[0].options[2].text.en, "EN Ответ c");
  assert.equal(translated.quiz[0].correct_option_id, "c");
  assert.equal(translated.version, 3);
});

test("reverse translation uses English as the original and replaces the Russian version", async () => {
  const draft = structuredClone(lesson);
  draft.content.en = material;
  draft.quiz.forEach(q => { q.prompt.en = "Question"; q.explanation.en = "Reason"; q.options.forEach(o => { o.text.en = `Choice ${o.id}`; }); });
  const translated = await translateLesson(draft, "en", async (texts, source, target) => {
    assert.equal(source, "en"); assert.equal(target, "ru");
    return texts.map(text => `RU ${text}`);
  });
  assert.equal(translated.quiz[0].prompt.ru, "RU Question");
  assert.equal(translated.quiz[0].prompt.en, "Question");
});

test("invalid originals are rejected before contacting a service; partial responses and provider failures cannot mutate a draft", async () => {
  let called = false;
  await assert.rejects(translateLesson({ ...lesson, quiz: [] }, "ru", async () => { called = true; return []; }));
  assert.equal(called, false);
  const before = JSON.stringify(lesson);
  await assert.rejects(translateLesson(lesson, "ru", async () => []));
  await assert.rejects(translateLesson(lesson, "ru", async () => { throw Error("quota"); }));
  assert.equal(JSON.stringify(lesson), before);
});

test("long Cyrillic and emoji segments respect the provider byte limit and preserve all text", () => {
  const text = "Длинный учебный абзац 📝 о риске и стопе. ".repeat(40).trim();
  const parts = splitTranslationText(text);
  assert.ok(parts.length > 1);
  assert.ok(parts.every(part => Buffer.byteLength(part, "utf8") <= 480));
  assert.equal(parts.join(" "), text);
  const noSpaces = "📝".repeat(500);
  assert.equal(splitTranslationText(noSpaces).join(""), noSpaces);
});

test("Kazakh translation is built from the chosen original and keeps ru/en intact", async () => {
  const ready = await translateLesson(lesson, "ru", async texts => texts.map(text => `EN ${text}`));
  const withKazakh = await translateLesson(ready, "ru", async (texts, source, target) => {
    assert.equal(source, "ru"); assert.equal(target, "kk");
    return texts.map(text => `KK ${text}`);
  }, "kk");
  assert.equal(JSON.stringify(withKazakh.content.en), JSON.stringify(ready.content.en));
  assert.equal(withKazakh.content.kk.title, "KK Риск");
  assert.equal(withKazakh.quiz[0].options[1].text.kk, "KK Ответ b");
  const rebuilt = await translateLesson(withKazakh, "ru", async texts => texts.map(text => `EN2 ${text}`));
  assert.equal(rebuilt.content.kk.title, "KK Риск");
  assert.equal(rebuilt.quiz[0].prompt.kk, "KK Вопрос");
  assert.equal(rebuilt.content.en.title, "EN2 Риск");
});

test("Kazakh translation requires ready Russian and English versions", async () => {
  await assert.rejects(translateLesson(lesson, "ru", async texts => texts, "kk"));
});

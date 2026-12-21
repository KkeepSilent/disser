import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./learning-tools.mjs";

const { english, translate, initialLanguage, localeOf, pick, isLanguage, languages } = loadTs("src/lib/translations.ts");
const { kazakh } = loadTs("src/lib/translations-kk.ts");
const { privacySections, termsSections, cookieSections } = loadTs("src/lib/legal-content.ts");

test("every interface string has a non-empty Kazakh translation", () => {
  const missing = Object.keys(english).filter(key => typeof kazakh[key] !== "string" || !kazakh[key].trim());
  assert.deepEqual(missing, []);
  const extra = Object.keys(kazakh).filter(key => !(key in english));
  assert.deepEqual(extra, []);
});

test("placeholders and numbers survive translation", () => {
  for (const [key, value] of Object.entries(kazakh)) {
    for (const token of key.match(/\{[a-z]+\}|\$\d[\d\s,.]*|\d+%/g) ?? []) assert.ok(value.includes(token.trim()), `${key} → ${value} lost ${token}`);
  }
});

test("translate uses Kazakh, falls back to Russian for unknown text and keeps dynamic templates", () => {
  assert.equal(translate("Обучение", "kk"), kazakh["Обучение"]);
  assert.equal(translate("Строка, которой нет в словаре", "kk"), "Строка, которой нет в словаре");
  assert.equal(translate("Обучение", "ru"), "Обучение");
  assert.equal(translate("Обучение", "en"), english["Обучение"]);
});

test("language detection, locale and content fallback", () => {
  assert.deepEqual([...languages], ["ru", "kk", "en"]);
  assert.equal(initialLanguage("kk-KZ", null), "kk");
  assert.equal(initialLanguage("en-US", null), "en");
  assert.equal(initialLanguage("ru-RU", null), "ru");
  assert.equal(initialLanguage("en-US", "kk"), "kk");
  assert.equal(initialLanguage("kk-KZ", "broken"), "kk");
  assert.equal(isLanguage("de"), false);
  assert.equal(localeOf("kk"), "kk-KZ");
  assert.equal(pick({ ru: "Урок", en: "Lesson" }, "kk"), "Урок");
  assert.equal(pick({ ru: "Урок", en: "Lesson", kk: "" }, "kk"), "Урок");
  assert.equal(pick({ ru: "Урок", en: "Lesson", kk: "Сабақ" }, "kk"), "Сабақ");
  assert.equal(pick({ ru: "Урок", en: "Lesson" }, "en"), "Lesson");
});

test("all legal texts have a Kazakh version", () => {
  const texts = [];
  const walk = value => {
    if (!value || typeof value !== "object") return;
    if (typeof value.ru === "string" && typeof value.en === "string") { texts.push(value); return; }
    Object.values(value).forEach(walk);
  };
  [privacySections, termsSections, cookieSections].forEach(walk);
  assert.ok(texts.length > 50);
  const missing = texts.filter(text => !text.kk && /[а-яё]{3}/i.test(text.ru)).map(text => text.ru);
  assert.deepEqual(missing, []);
});

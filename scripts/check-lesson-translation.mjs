import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { loadTs } from "./learning-tools.mjs";
import { standalone } from "./http-harness.mjs";

export default async function check({ db, base, fetch }) {
  const { hashStaffPassword } = loadTs("src/lib/server/staff-password.ts");
  const suffix = randomBytes(5).toString("hex");
  const username = `test_translate_${suffix}`;
  const slug = `test-translate-${suffix}`;
  const password = randomBytes(24).toString("base64url");
  let cookie = "";
  async function call(path, method = "GET", body, authenticated = true, origin = base) {
    const response = await fetch(base + path, { method, headers: { Origin: origin, "Content-Type": "application/json", Cookie: authenticated ? cookie : "" }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    if (authenticated) for (const value of response.headers.getSetCookie()) if (value.startsWith("trademind_staff=")) cookie = value.split(";")[0];
    return { status: response.status, data: await response.json() };
  }
  const created = await db.from("staff_accounts").insert({ username, password_hash: await hashStaffPassword(password), role: "moderator" }).select("id").single();
  if (created.error) throw Error(created.error.message);
  const staffId = created.data.id;
  assert.equal((await call("/api/staff/login", "POST", { username, password })).status, 200);
  assert.equal((await call("/api/staff/accounts")).status, 403);
  assert.equal((await call("/api/staff/lessons/translate", "POST", {}, false)).status, 401);
  assert.equal((await call("/api/staff/lessons/translate", "POST", {}, true, "https://example.invalid")).status, 403);
  assert.equal((await call("/api/staff/lessons/translate", "POST", { source: "de" })).status, 400);
  const material = { title: "Стоп и риск", description: "Учебный пример управления риском.", goal: "Ограничить возможный убыток.", sections: [{ title: "Правило риска", paragraphs: ["Стоп ограничивает возможный убыток."], points: ["Сначала план, потом сделка."] }], example: "Вход $100, стоп $95, количество 2. Риск $10.", exercise: ["Запишите стоп до входа."], sources: [{ title: "Учебный источник", href: "https://example.com/risk" }] };
  const draft = { id: "", version: 1, slug, position: 9999, duration_minutes: 2, published: false, content: { ru: material, en: {} }, quiz: [{ id: "risk-q", prompt: { ru: "Зачем нужен стоп?", en: "" }, options: ["Ограничить убыток", "Гарантировать прибыль", "Увеличить количество", "Предсказать рынок"].map((text, i) => ({ id: `answer-${i}`, text: { ru: text, en: "" } })), correct_option_id: "answer-0", explanation: { ru: "Стоп ограничивает возможный убыток.", en: "" } }] };
  const response = await call("/api/staff/lessons/translate", "POST", { source: "ru", lesson: draft });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  const translated = response.data.lesson;
  assert.deepEqual(translated.content.ru, material);
  assert.equal(translated.content.en.title, "Stop and risk");
  assert.equal(translated.quiz[0].prompt.en, "Why use a stop?");
  assert.equal(translated.quiz[0].options[0].text.en, "Limit the loss");
  assert.equal(translated.quiz[0].correct_option_id, "answer-0");
  assert.deepEqual(translated.quiz[0].options.map(o => o.id), draft.quiz[0].options.map(o => o.id));
  assert.equal(translated.content.en.sources[0].href, material.sources[0].href);
  const saved = await call("/api/staff/lessons", "POST", translated);
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  const lessonId = saved.data.lesson.id;
  const stored = await db.from("course_lessons").select("content,quiz,updated_by").eq("id", lessonId).single();
  assert.equal(stored.error, null);
  assert.equal(stored.data.updated_by, staffId);
  assert.deepEqual(stored.data.content, translated.content);
  assert.deepEqual(stored.data.quiz, translated.quiz);
  const editable = (await call("/api/staff/lessons")).data.lessons.find(l => l.id === lessonId);
  assert.equal(editable.content.en.title, translated.content.en.title);
  assert.equal(editable.quiz[0].prompt.en, translated.quiz[0].prompt.en);
  assert.equal((await call("/api/lessons", "GET", undefined, false)).status, 401);
  console.log(JSON.stringify({ result: "PASS", title: translated.content.en.title, checks: "moderator login, protected translation, local translation fixture, persisted bilingual lesson/quiz, stable answer IDs, anonymous full-course access denied" }));
  assert.equal((await call("/api/staff/logout", "POST")).status, 200);
}

// Provider responses for the exact source segments in this draft.
check.translations = {
  "Стоп и риск": "Stop and risk",
  "Учебный пример управления риском.": "A risk management example.",
  "Ограничить возможный убыток.": "Limit potential losses.",
  "Правило риска": "Risk rule",
  "Стоп ограничивает возможный убыток.": "A stop limits potential losses.",
  "Сначала план, потом сделка.": "Plan before trading.",
  "Вход $100, стоп $95, количество 2. Риск $10.": "Entry $100, stop $95, quantity 2. Risk $10.",
  "Запишите стоп до входа.": "Write down the stop before entry.",
  "Учебный источник": "Learning resource",
  "Зачем нужен стоп?": "Why use a stop?",
  "Ограничить убыток": "Limit the loss",
  "Гарантировать прибыль": "Guarantee a profit",
  "Увеличить количество": "Increase the quantity",
  "Предсказать рынок": "Predict the market"
};

await standalone(import.meta.url, check);

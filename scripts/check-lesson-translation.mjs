import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { database, loadTs } from "./learning-tools.mjs";

const db = database();
const { hashStaffPassword } = loadTs("src/lib/server/staff-password.ts");
const suffix = randomBytes(5).toString("hex");
const username = `test_translate_${suffix}`;
const slug = `test-translate-${suffix}`;
const password = randomBytes(24).toString("base64url");
const base = "http://127.0.0.1:3000";
let staffId, lessonId, cookie = "";
async function call(path, method = "GET", body, authenticated = true, origin = base) {
  const response = await fetch(base + path, { method, headers: { Origin: origin, "Content-Type": "application/json", Cookie: authenticated ? cookie : "" }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  if (authenticated) for (const value of response.headers.getSetCookie()) if (value.startsWith("trademind_staff=")) cookie = value.split(";")[0];
  return { status: response.status, data: await response.json() };
}
try {
  const created = await db.from("staff_accounts").insert({ username, password_hash: await hashStaffPassword(password), role: "moderator" }).select("id").single();
  if (created.error) throw Error(created.error.message);
  staffId = created.data.id;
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
  assert.ok(translated.content.en.title && !/[А-Яа-я]/.test(translated.content.en.title));
  assert.ok(translated.quiz[0].prompt.en && !/[А-Яа-я]/.test(translated.quiz[0].prompt.en));
  assert.equal(translated.quiz[0].correct_option_id, "answer-0");
  assert.deepEqual(translated.quiz[0].options.map(o => o.id), draft.quiz[0].options.map(o => o.id));
  assert.equal(translated.content.en.sources[0].href, material.sources[0].href);
  const saved = await call("/api/staff/lessons", "POST", translated);
  assert.equal(saved.status, 201, JSON.stringify(saved.data)); lessonId = saved.data.lesson.id;
  const stored = await db.from("course_lessons").select("content,quiz,updated_by").eq("id", lessonId).single();
  assert.equal(stored.error, null);
  assert.equal(stored.data.updated_by, staffId);
  assert.deepEqual(stored.data.content, translated.content);
  assert.deepEqual(stored.data.quiz, translated.quiz);
  assert.equal((await call(`/api/staff/lessons/${lessonId}`, "PUT", { ...translated, published: true })).status, 200);
  const publicData = (await call("/api/lessons", "GET", undefined, false)).data.lessons.find(l => l.id === lessonId);
  assert.equal(publicData.content.en.title, translated.content.en.title);
  assert.equal(publicData.quiz[0].prompt.en, translated.quiz[0].prompt.en);
  assert.equal(JSON.stringify(publicData).includes("correct_option_id"), false);
  console.log(JSON.stringify({ result: "PASS", moderator: username, title: translated.content.en.title, question: translated.quiz[0].prompt.en, choices: translated.quiz[0].options.map(o => o.text.en), checks: "real moderator login, denied account management, protected translation endpoint, real machine translation, saved bilingual lesson/quiz, published public data, stable answer IDs" }));
} finally {
  if (cookie) await call("/api/staff/logout", "POST");
  if (lessonId) { const result = await db.from("course_lessons").delete().eq("id", lessonId).eq("slug", slug); if (result.error) throw Error(result.error.message); }
  if (staffId) { const result = await db.from("staff_accounts").delete().eq("id", staffId).eq("username", username).eq("role", "moderator"); if (result.error) throw Error(result.error.message); }
  console.log("Test lesson and temporary moderator removed; existing accounts and lessons unchanged.");
}

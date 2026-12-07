import assert from "node:assert/strict";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { database } from "./learning-tools.mjs";

const base = "http://127.0.0.1:3000";
const db = database();
const credentials = JSON.parse(fs.readFileSync(".local/admin-credentials.json", "utf8"));
const suffix = randomBytes(6).toString("hex");
let moderatorId, lessonId;
const owner = { cookie: "" }, moderator = { cookie: "" }, learner = { cookie: "" };
async function call(path, method = "GET", body, jar = { cookie: "" }) {
  const response = await fetch(base + path, { method, headers: { Origin: base, "Content-Type": "application/json", Cookie: jar.cookie }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  for (const cookie of response.headers.getSetCookie()) jar.cookie = cookie.split(";")[0];
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie") };
}
try {
  assert.equal((await call("/api/staff/lessons")).status, 401);
  const login = await call("/api/staff/login", "POST", credentials, owner);
  assert.equal(login.status, 200);
  assert.ok(login.cookie.includes("HttpOnly") && login.cookie.includes("SameSite=strict"));
  const password = randomBytes(24).toString("base64url");
  const username = `test_mod_${suffix}`;
  let response = await call("/api/staff/accounts", "POST", { username, password, role: "moderator" }, owner);
  assert.equal(response.status, 201); moderatorId = response.data.account.id;
  assert.equal((await call("/api/staff/login", "POST", { username, password }, moderator)).status, 200);
  assert.equal((await call("/api/staff/accounts", "GET", undefined, moderator)).status, 403);
  assert.equal((await call("/api/staff/accounts", "POST", { username: "forbidden", password }, moderator)).status, 403);
  assert.equal((await call("/api/users", "GET", undefined, moderator)).status, 403);
  const raw = (await call("/api/staff/lessons", "GET", undefined, moderator)).data.lessons[0];
  const draft = { ...raw, slug: `test-${suffix}`, published: false };
  response = await call("/api/staff/lessons", "POST", draft, moderator);
  assert.equal(response.status, 201); lessonId = response.data.lesson.id;
  assert.equal((await call("/api/lessons")).data.lessons.some(l => l.id === lessonId), false);
  response = await call(`/api/staff/lessons/${lessonId}`, "PUT", { ...draft, published: true, version: 1 }, moderator);
  assert.equal(response.status, 200);
  assert.equal((await call(`/api/staff/lessons/${lessonId}`, "PUT", { ...draft, version: 1 }, moderator)).status, 409);
  const published = (await call("/api/lessons")).data.lessons.find(l => l.id === lessonId);
  assert.ok(published);
  assert.equal(JSON.stringify(published).includes("correct_option_id"), false);
  assert.equal(JSON.stringify(published).includes("explanation"), false);
  assert.equal((await call(`/api/lessons/${lessonId}/progress`, "POST", undefined, learner)).status, 200);
  const answers = draft.quiz.map(q => ({ question_id: q.id, option_id: q.correct_option_id }));
  response = await call(`/api/lessons/${lessonId}/attempts`, "POST", { version: 2, answers, score: 999 }, learner);
  assert.equal(response.status, 200); assert.equal(response.data.score, answers.length);
  const saved = (await call("/api/lessons", "GET", undefined, learner)).data.progress.find(p => p.lesson_id === lessonId);
  assert.equal(saved.score, answers.length); assert.equal(saved.passed, true);
  assert.equal((await call("/api/lessons")).data.progress.length, 0);
  assert.equal((await call(`/api/lessons/${lessonId}/attempts`, "POST", { version: 1, answers }, learner)).status, 409);
  const invalid = answers.map(a => ({ ...a, option_id: "forged" }));
  assert.equal((await call(`/api/lessons/${lessonId}/attempts`, "POST", { version: 2, answers: invalid }, learner)).status, 400);
  assert.equal((await call(`/api/staff/accounts/${moderatorId}`, "PATCH", { disabled: true }, owner)).status, 200);
  assert.equal((await call("/api/staff/lessons", "GET", undefined, moderator)).status, 401);
  const crossOrigin = await fetch(base + "/api/staff/lessons", { method: "POST", headers: { Origin: "https://example.invalid", Cookie: owner.cookie, "Content-Type": "application/json" }, body: JSON.stringify(draft) });
  assert.equal(crossOrigin.status, 403);
  console.log("PASS: owner login, httpOnly cookie, moderator permissions, lesson editing/publishing, stale-version guard, private answers, server grading, saved progress, learner isolation, staff revocation and CSRF.");
} finally {
  await call("/api/staff/logout", "POST", undefined, owner);
  if (lessonId) { const result = await db.from("course_lessons").delete().eq("id", lessonId).eq("slug", `test-${suffix}`); if (result.error) throw Error(result.error.message); }
  if (moderatorId) { const result = await db.from("staff_accounts").delete().eq("id", moderatorId).eq("role", "moderator"); if (result.error) throw Error(result.error.message); }
}

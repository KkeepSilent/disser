import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { database } from "./learning-tools.mjs";
const db = database(), base = "http://127.0.0.1:3000";
const username = `qa_path_${randomBytes(5).toString("hex")}`, password = randomBytes(24).toString("base64url");
let userId, cookie = "";
async function call(path, body) {
  const response = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { Origin: base, "Content-Type": "application/json", Cookie: cookie, "x-forwarded-for": username }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  for (const value of response.headers.getSetCookie()) if (value.startsWith("trademind_user=")) cookie = value.split(";")[0];
  return { status: response.status, data: await response.json() };
}
try {
  const created = await db.rpc("create_app_user", { p_username: username, p_password: password, p_balance: 25000, p_role: "user" });
  if (created.error) throw created.error;
  userId = created.data.id;
  assert.equal((await call("/api/auth/login", { username, password })).status, 200);
  assert.equal((await call("/api/learning/assessment?kind=post")).status, 403);
  let initial = (await call("/api/lessons")).data;
  assert.equal(initial.lessons[0].locked, true);
  const baseline = await call("/api/learning/assessment?kind=pre");
  assert.equal(baseline.status, 200);
  assert.equal(baseline.data.questions.length, 6);
  assert.equal(JSON.stringify(baseline.data).includes("correct_option_id"), false);
  const preSnapshot = await db.from("learning_assessments").select("questions").eq("user_id", userId).eq("kind", "pre").single();
  const preAnswers = preSnapshot.data.questions.map((q, index) => ({ question_id: q.id, option_id: index < 3 ? q.correct_option_id : q.options.find(o => o.id !== q.correct_option_id).id }));
  const preResult = await call("/api/learning/assessment", { kind: "pre", answers: preAnswers, score: 999 });
  assert.equal(preResult.status, 200); assert.equal(preResult.data.score, 3);
  let course = (await call("/api/lessons")).data;
  assert.equal(course.lessons[0].locked, false);
  assert.equal(course.lessons[1].locked, true);
  assert.equal(course.lessons[1].quiz.length, 0);
  assert.equal(course.lessons[1].content.ru.sections.length, 0);
  const first = course.lessons[0], second = course.lessons[1];
  assert.equal((await call(`/api/lessons/${second.id}/attempts`, { version: second.version, answers: [] })).status, 403);
  const market = (await call("/api/market/live?scenario_id=uptrend-basics")).data;
  const common = { scenario_id: "uptrend-basics", session_id: market.session_id, lesson_id: first.id };
  assert.equal((await call("/api/trades", { ...common, side: "buy", quantity: .01, expected_price: market.current_price, stop_loss: market.current_price * .99, entry_reason: "Учебный план: стоп ниже входа, риск ограничен." })).status, 403);
  const stored = await db.from("course_lessons").select("quiz").eq("id", first.id).single();
  const answers = stored.data.quiz.map(q => ({ question_id: q.id, option_id: q.correct_option_id }));
  const wrong = stored.data.quiz.map(q => ({ question_id: q.id, option_id: q.options.find(option => option.id !== q.correct_option_id).id }));
  for (let round = 1; round <= 2; round++) {
    const failed = await call(`/api/lessons/${first.id}/attempts`, { version: first.version, answers: wrong });
    assert.equal(failed.status, 200);
    assert.equal(failed.data.remediation.tasks.length, round);
    assert.equal(JSON.stringify(failed.data.remediation).includes("correct_option_id"), false);
    const snapshot = await db.from("course_remediation").select("tasks").eq("id", failed.data.remediation.id).single();
    const adaptiveAnswers = snapshot.data.tasks.map(q => ({ question_id: q.id, option_id: q.correct_option_id }));
    const reviewed = await call("/api/learning/remediation", { id: failed.data.remediation.id, answers: adaptiveAnswers });
    assert.equal(reviewed.status, 200); assert.equal(reviewed.data.score, round);
  }
  assert.equal((await call(`/api/lessons/${first.id}/attempts`, { version: first.version, answers })).status, 200);
  course = (await call("/api/lessons")).data;
  assert.equal(course.lessons[1].locked, true);
  const paused = (await call("/api/market/live", { ...common, action: "pause" })).data;
  const opened = await call("/api/trades", { ...common, side: "buy", quantity: .01, expected_price: paused.current_price, stop_loss: paused.current_price * .99, entry_reason: "Учебный план: стоп ниже входа, риск ограничен." });
  assert.equal(opened.status, 201, JSON.stringify(opened.data));
  const closed = await call(`/api/trades/${opened.data.trade.id}/close`, common);
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  assert.equal(closed.data.practice_completed, true);
  course = (await call("/api/lessons")).data;
  assert.equal(course.lessons[1].locked, false);
  assert.ok(course.progress.find(p => p.lesson_id === first.id).practice_completed_at);
  for (const lesson of course.lessons.slice(1)) {
    const stored = await db.from("course_lessons").select("quiz").eq("id", lesson.id).single();
    const answers = stored.data.quiz.map(q => ({ question_id: q.id, option_id: q.correct_option_id }));
    const graded = await call(`/api/lessons/${lesson.id}/attempts`, { version: lesson.version, answers });
    assert.equal(graded.status, 200, JSON.stringify(graded.data));
    const values = { ...common, lesson_id: lesson.id };
    const opened = await call("/api/trades", { ...values, side: "buy", quantity: .01, expected_price: paused.current_price, stop_loss: paused.current_price * .99, entry_reason: "Учебный план: стоп ниже входа, риск ограничен." });
    assert.equal(opened.status, 201, JSON.stringify(opened.data));
    const closed = await call(`/api/trades/${opened.data.trade.id}/close`, values);
    assert.equal(closed.status, 200); assert.equal(closed.data.practice_completed, true);
  }
  const final = await call("/api/learning/assessment?kind=post");
  assert.equal(final.status, 200, JSON.stringify(final.data));
  const postSnapshot = await db.from("learning_assessments").select("questions").eq("user_id", userId).eq("kind", "post").single();
  const postAnswers = postSnapshot.data.questions.map(q => ({ question_id: q.id, option_id: q.correct_option_id }));
  const postResult = await call("/api/learning/assessment", { kind: "post", answers: postAnswers });
  assert.equal(postResult.status, 200, JSON.stringify(postResult.data)); assert.equal(postResult.data.score, 6);
  course = (await call("/api/lessons")).data;
  assert.equal(course.assessments.find(item => item.kind === "post").metrics.trade_count, 4);
  assert.equal(course.assessments.find(item => item.kind === "post").metrics.stop_usage_percent, 100);
  assert.equal(course.assessments.find(item => item.kind === "pre").score, 3);
  console.log("PASS: initial/final assessments (3/6 → 6/6), protected final test, server course locks, adaptive review grows, DB grading, planned closed trades unlock all stages, persisted trading metrics.");
} finally {
  if (cookie) await call("/api/auth/logout", {});
  if (userId) {
    const hash = createHash("sha256").update(`user:${userId}`).digest("hex");
    for (const table of ["course_attempts", "course_progress"]) { const result = await db.from(table).delete().eq("learner_hash", hash); if (result.error) throw result.error; }
    const result = await db.from("app_users").delete().eq("id", userId).eq("username", username);
    if (result.error) throw result.error;
  }
}

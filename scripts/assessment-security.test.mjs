import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function moduleFrom(file, context = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(source, { exports, crypto: globalThis.crypto, URL, AbortSignal, require: name => {
    assert.equal(name, "./learning");
    return moduleFrom("src/lib/learning.ts");
  }, ...context });
  return exports;
}

test("pre/post banks have six distinct bilingual questions, four distinct options and comparable difficulty", () => {
  const { assessmentQuestions } = moduleFrom("src/lib/assessment.ts");
  const before = assessmentQuestions("pre"), after = assessmentQuestions("post");
  for (const questions of [before, after]) {
    assert.equal(questions.length, 6);
    assert.equal(new Set(questions.map(q => q.id)).size, 6);
    for (const q of questions) {
      assert.equal(q.options.length, 4);
      assert.equal(new Set(q.options.map(o => o.id)).size, 4);
      assert.equal(new Set(q.options.map(o => o.text.ru)).size, 4);
      assert.equal(new Set(q.options.map(o => o.text.en)).size, 4);
      assert.ok(q.prompt.ru && q.prompt.en && q.explanation.ru && q.explanation.en);
      assert.equal(q.options.filter(o => o.id === q.correct_option_id).length, 1);
    }
  }
  assert.notEqual(before[0].prompt.en, after[0].prompt.en);
  assert.equal(before[0].options.find(o => o.id === before[0].correct_option_id).text.en, "$250");
  assert.equal(after[0].options.find(o => o.id === after[0].correct_option_id).text.en, "$300");
});

test("adaptive tasks grow within bounds and their public projection never exposes answer keys", () => {
  const { remediationQuestions, publicRemediation } = moduleFrom("src/lib/remediation.ts");
  for (const topic of ["risk", "orders", "trend", "discipline"]) {
    for (const round of [1, 2, 20]) {
      const tasks = remediationQuestions(topic, round);
      assert.equal(tasks.length, Math.min(3, round));
      const publicValue = publicRemediation({ id: "test", lesson_id: "lesson", topic, mistake_round: round, review: { ru: "Повторите правило", en: "Review the rule" }, tasks });
      const serialized = JSON.stringify(publicValue);
      assert.equal(serialized.includes("correct_option_id"), false);
      assert.equal(serialized.includes("explanation"), false);
      assert.ok(tasks.every(q => q.options.length === 4 && q.correct_option_id));
    }
  }
});

test("optional error transport is silent without DSN and strips obvious secrets from events", async () => {
  let requests = 0, sent;
  const env = {};
  const { captureServerError } = moduleFrom("src/lib/sentry.ts", { Error, process: { env }, fetch: async (url, options) => { requests++; sent = { url, body: options.body }; return { ok: true }; } });
  assert.equal(await captureServerError(new Error("test")), false);
  assert.equal(requests, 0);
  env.SENTRY_DSN = "https://publickey@example.invalid/123";
  assert.equal(await captureServerError(new Error("person@example.com password=secret123 token=token123")), true);
  assert.equal(requests, 1);
  assert.equal(sent.body.includes("person@example.com"), false);
  assert.equal(sent.body.includes("secret123"), false);
  assert.equal(sent.body.includes("token123"), false);
  assert.ok(sent.url.includes("/api/123/envelope/"));
  env.SENTRY_DSN = "http://publickey@example.invalid/123";
  assert.equal(await captureServerError(new Error("test")), false);
  assert.equal(requests, 1);
});

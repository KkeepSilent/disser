import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exportsObject = {};
const source = fs.readFileSync("src/lib/mentor.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
vm.runInNewContext(compiled, { exports: exportsObject });
const { analyzeTrade } = exportsObject;
const trade = { id: "test", side: "buy", asset: "BTC", entryPrice: 100, quantity: 65, stopLoss: 99, riskPercent: 0.26, createdAt: new Date().toISOString() };
const hasLargePosition = (quantity, balance) => analyzeTrade({ ...trade, quantity }, [], balance)
  .some(item => item.title === "Крупная позиция");

test("large-position threshold includes exactly a quarter of the balance", () => {
  assert.equal(hasLargePosition(62.49, 25000), false);
  assert.equal(hasLargePosition(62.5, 25000), true);
  assert.equal(hasLargePosition(65, 25000), true);
});

test("the same exposure is assessed against available capital for every asset", () => {
  assert.equal(hasLargePosition(65, 200000), false);
  for (const [asset, entryPrice, quantity] of [["BTC", 65000, 0.1], ["ETH", 2000, 3.25], ["SOL", 100, 65]]) {
    assert.equal(analyzeTrade({ ...trade, asset, entryPrice, quantity }, [], 25000)
      .some(item => item.title === "Крупная позиция"), true);
  }
});

test("overtrading starts on the third recent trade and excludes old history", () => {
  const recent = { ...trade, createdAt: new Date(Date.now() - 60000).toISOString() };
  const old = { ...trade, createdAt: new Date(Date.now() - 11 * 60000).toISOString() };
  const warns = previous => analyzeTrade(trade, previous, 25000).some(item => item.title === "Похоже на overtrading");
  assert.equal(warns([recent, old]), false);
  assert.equal(warns([recent, recent, old]), true);
});

test("feedback links to the relevant course topic", () => {
  const results = analyzeTrade({ ...trade, stopLoss: undefined, riskPercent: 4 }, [], 25000);
  assert.equal(results.find(item => item.title === "Нет стоп-лосса").lessonSlug, "orders");
  assert.equal(results.find(item => item.title === "Риск выше учебного лимита").lessonSlug, "risk-basics");
  assert.ok(results.every(item => ["risk-basics", "orders", "discipline"].includes(item.lessonSlug)));
});

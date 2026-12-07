import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const exportsObject = {};
const source = fs.readFileSync("src/lib/server/price-path.ts", "utf8").replace('import "server-only";', "");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
vm.runInNewContext(compiled, { exports: exportsObject, require });
const { generatePricePath, generateMarketPath } = exportsObject;
const options = { seed: "test-seed", startPrice: 100, drift: 0.00001, volatility: 0.002, totalTicks: 1800 };

test("seed reproduces the path and changing the seed changes future prices", () => {
  const first = generatePricePath(options);
  assert.equal(JSON.stringify(first), JSON.stringify(generatePricePath(options)));
  assert.notEqual(JSON.stringify(first), JSON.stringify(generatePricePath({ ...options, seed: "another-seed" })));
  assert.equal(JSON.stringify(first.slice(0, 100)), JSON.stringify(generatePricePath({ ...options, totalTicks: 100 })));
  assert.ok(first.every(value => Number.isFinite(value) && value > 0));
  assert.equal(first.length, 1800);
});

test("separate launches are unique and volume stays positive and bounded", () => {
  const scenario = { ...options, baseVolume: 12, candleTicks: 15 };
  const first = generateMarketPath(scenario);
  const second = generateMarketPath(scenario);
  assert.notEqual(JSON.stringify(first.prices), JSON.stringify(second.prices));
  assert.equal(first.volumes.length, 1800);
  assert.ok(first.volumes.every(value => Number.isFinite(value) && value >= 3 && value <= 21));
  assert.notEqual(JSON.stringify(first.volumes), JSON.stringify(second.volumes));
});

test("invalid or unbounded generation is rejected", () => {
  for (const changes of [{ totalTicks: Infinity }, { totalTicks: 1e9 }, { startPrice: -5 }, { volatility: NaN }]) {
    assert.throws(() => generatePricePath({ ...options, ...changes }));
  }
});

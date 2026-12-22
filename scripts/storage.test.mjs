import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./learning-tools.mjs";

const { storagePreview, spendableBalance, storageOrder } = loadTs("src/lib/storage.ts");
const asset = { symbol: "BTC", price_usd: 42401.45, quoted_at: new Date().toISOString(), available: 2, staked: 1 };

test("buys respect the available balance including reserved cash", () => {
  const cash = spendableBalance({ balance: 42401.55, short_reserve: 0.1 });
  assert.equal(cash, 42401.45);
  assert.equal(storagePreview(asset, "buy", "1", cash).error, "");
  assert.match(storagePreview(asset, "buy", "1", 26509.21).error, /Недостаточно средств/);
  assert.equal(spendableBalance({ balance: 10, short_reserve: 11 }), 0);
});

test("buy rounds up and sell rounds down to USD cents as in storage_order", () => {
  assert.match(storagePreview(asset, "buy", "0.00000001", 1).error, /Минимальная сумма/);
  for (const action of ["buy", "sell"]) {
    const tiny = { ...asset, price_usd: 10000 };
    assert.match(storagePreview(tiny, action, "0.000000999999", 1).error, /Минимальная сумма/);
    assert.equal(storagePreview(tiny, action, "0.000001", 1).total, 0.01);
  }
  assert.ok(storagePreview(asset, "buy", "0.00000001", 0).error);
  assert.match(storagePreview(asset, "sell", "0.00000001", 0).error, /Минимальная сумма/);
  assert.equal(storagePreview(asset, "buy", "0.01", 500).total, 424.02);
  assert.equal(storagePreview(asset, "sell", "0.01", 0).total, 424.01);
  for (const action of ["buy", "sell"]) {
    assert.equal(storagePreview({ ...asset, price_usd: 0.07 }, action, "1", 1).total, 0.07);
  }
  assert.equal(storagePreview({ ...asset, price_usd: 1e-7 }, "buy", "100000", 1).total, 0.01);
});

test("invalid inputs rejected by both preview and API validator", () => {
  for (const quantity of ["-1", "0", "1e2", "0.0000000000001", "1234567890123", "abc"]) {
    assert.ok(storagePreview(asset, "buy", quantity, 100).error);
    assert.throws(() => storageOrder({ symbol: "BTC", action: "buy", quantity, request_id: crypto.randomUUID() }), /количество/);
  }
});

test("holdings and stale quotes limit the relevant actions only", () => {
  const stale = { ...asset, quoted_at: null };
  assert.ok(storagePreview(stale, "buy", "1", 50000).error);
  assert.ok(storagePreview(stale, "sell", "1", 0).error);
  assert.ok(storagePreview(asset, "sell", "3", 0).error);
  assert.equal(storagePreview(stale, "stake", "2", 0).error, "");
  assert.ok(storagePreview(asset, "stake", "3", 0).error);
  assert.ok(storagePreview(asset, "unstake", "2", 0).error);
});

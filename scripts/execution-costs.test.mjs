import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./learning-tools.mjs";

const { executionCosts } = loadTs("src/lib/execution-costs.ts");
const trade = {
  quoted_entry_price: 100, quoted_exit_price: 110, quantity: 10, spread_bps: 4,
  slippage_entry_bps: 1, slippage_exit_bps: 2, fee_entry: 1, fee_exit: 1.10,
  gross_pnl: 100, realized_pnl: 97.16
};

test("costs use half the spread per fill and actual slippage on both sides", () => {
  const { fees, gross, fills } = executionCosts(trade, 1);
  assert.equal(fees, 2.1);
  assert.equal(gross, 100);
  assert.equal(fills.spread, 0.42);
  assert.equal(fills.slippage, 0.32);
  assert.equal(fills.adjustment, 0);
});

test("costs reconcile to booked profit and loss in the displayed currency", () => {
  for (const rate of [1, 0.9346, 6.7121]) {
    const cents = n => Math.sign(n) * Math.round(Math.abs(n * rate) * 100);
    const sample = { ...trade, gross_pnl: -100, realized_pnl: -102.85 };
    const { fees, gross, fills } = executionCosts(sample, rate);
    assert.equal(cents(gross) - cents(fees) - cents(fills.spread) - cents(fills.slippage) + cents(fills.adjustment), cents(sample.realized_pnl));
  }
});

test("no fabricated costs for missing quotes or future fills", () => {
  assert.equal(executionCosts({ ...trade, quoted_entry_price: null }, 1).fills, null);
  const open = executionCosts({ ...trade, fee_exit: 0, gross_pnl: null, realized_pnl: null, quoted_exit_price: null }, 1);
  assert.equal(open.fills.spread, 0.2);
  assert.equal(open.fills.slippage, 0.1);
  assert.equal(open.fills.adjustment, 0);
});

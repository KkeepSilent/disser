import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./learning-tools.mjs";

const { candleViewport, panCandleViewport, zoomCandleViewport, shiftPriceDomain, initialChartViewport } = loadTs("src/lib/chart-viewport.ts");
const candles = Array.from({ length: 120 }, (_, index) => ({ time: `candle-${index}` }));
const width = 688;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} should equal ${b}`);

test("zoom keeps the candle under the cursor in place", () => {
  const state = panCandleViewport(candles, width, initialChartViewport(), 84);
  const before = candleViewport(candles, width, state);
  const next = zoomCandleViewport(candles, width, state, 26, 0.73);
  const after = candleViewport(candles, width, next);
  near(before.from + before.span * 0.73, after.from + after.span * 0.73);
  assert.ok(after.span < before.span);
});

test("panning stops at available history and resumes following at the latest edge", () => {
  let state = panCandleViewport(candles, width, initialChartViewport(), -10000);
  near(candleViewport(candles, width, state).from, -0.5);
  assert.equal(candleViewport(candles, width, state).following, false);
  state = panCandleViewport(candles, width, state, 10000);
  assert.equal(state.anchor, null);
  assert.equal(candleViewport(candles, width, state).following, true);
});

test("a historical window stays on the same candles when new ticks roll the buffer", () => {
  const state = panCandleViewport(candles, width, initialChartViewport(), 84.25);
  const before = candleViewport(candles, width, state);
  const appended = [...candles, { time: "candle-120" }];
  near(candleViewport(appended, width, state).to, before.to);
  near(candleViewport(appended.slice(1), width, state).to, before.to - 1);
});

test("wheel bounds and short histories keep a finite, usable range", () => {
  for (const data of [[], candles.slice(0, 1), candles]) {
    for (const spacing of [0.0001, 100000]) {
      const state = zoomCandleViewport(data, 286, initialChartViewport(), spacing, 0.5);
      const range = candleViewport(data, 286, state);
      assert.ok(state.spacing >= 8 && state.spacing <= 42);
      assert.ok(Number.isFinite(range.from) && Number.isFinite(range.to) && range.span >= 6);
    }
  }
});

test("vertical dragging preserves the price span and never produces negative prices", () => {
  const down = shiftPriceDomain([90, 110], 50, 200);
  near(down[0], 95); near(down[1], 115);
  const up = shiftPriceDomain([90, 110], -100000, 200);
  near(up[0], 0); near(up[1] - up[0], 20);
});

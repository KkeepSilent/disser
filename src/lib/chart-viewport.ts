export const DEFAULT_CANDLE_SPACING = 18;
export const MIN_CANDLE_SPACING = 8;
export const MAX_CANDLE_SPACING = 42;
export const FUTURE_CANDLE_SLOTS = 4;
export const CHART_LEFT_MARGIN = 8;
export const CHART_AXIS_SPACE = 94;

type TimedCandle = { time: string };
export type CandleAnchor = { time: string; offset: number } | null;
export type ChartViewport = { spacing: number; anchor: CandleAnchor; priceDomain: [number, number] | null };
export const initialChartViewport = (): ChartViewport => ({ spacing: DEFAULT_CANDLE_SPACING, anchor: null, priceDomain: null });
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function candleViewport(candles: readonly TimedCandle[], width: number, state: ChartViewport) {
  const plotWidth = Math.max(1, width - CHART_LEFT_MARGIN - CHART_AXIS_SPACE);
  const span = clamp(plotWidth / state.spacing, 6, 124);
  const latest = Math.max(0, candles.length - 1) + FUTURE_CANDLE_SLOTS + 0.5;
  const earliest = Math.min(latest, span - 0.5);
  const index = state.anchor === null ? -1 : candles.findIndex(candle => candle.time === state.anchor!.time);
  // An anchor that has aged out of the retained history stays at the oldest available edge.
  const to = state.anchor === null ? latest : index < 0 ? earliest : clamp(index + state.anchor.offset, earliest, latest);
  return { from: to - span, to, span, latest, earliest, step: plotWidth / span, plotWidth, following: Math.abs(to - latest) < 0.0001 };
}

export function panCandleViewport(candles: readonly TimedCandle[], width: number, state: ChartViewport, requestedEnd: number): ChartViewport {
  if (!candles.length) return { ...state, anchor: null };
  const range = candleViewport(candles, width, state);
  const to = clamp(requestedEnd, range.earliest, range.latest);
  if (Math.abs(to - range.latest) < 0.0001) return { ...state, anchor: null };
  const index = clamp(Math.floor(to - FUTURE_CANDLE_SLOTS - 0.5), 0, candles.length - 1);
  return { ...state, anchor: { time: candles[index].time, offset: to - index } };
}

export function zoomCandleViewport(candles: readonly TimedCandle[], width: number, state: ChartViewport, requestedSpacing: number, cursorFraction = 0.5): ChartViewport {
  const before = candleViewport(candles, width, state);
  const next = { ...state, spacing: clamp(requestedSpacing, MIN_CANDLE_SPACING, MAX_CANDLE_SPACING) };
  const after = candleViewport(candles, width, next);
  const fraction = clamp(cursorFraction, 0, 1);
  const candleAtCursor = before.from + before.span * fraction;
  return panCandleViewport(candles, width, next, candleAtCursor + after.span * (1 - fraction));
}

export function shiftPriceDomain(domain: readonly [number, number], pixels: number, height: number): [number, number] {
  const delta = Math.max(-domain[0], pixels / Math.max(1, height) * (domain[1] - domain[0]));
  return [domain[0] + delta, domain[1] + delta];
}

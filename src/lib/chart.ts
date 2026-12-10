import type { Candle } from "@/lib/types";

export type ChartTrade = { entry_price: number | string; stop_loss: number | string | null };

export function getChartScale(candles: Candle[], currentPrice: number, openTrades: readonly ChartTrade[], overlays: readonly number[] = [], priceDomain?: readonly [number, number]) {
  const candlePrices = [currentPrice, ...candles.flatMap((candle) => [candle.low, candle.high])];
  const candleMin = Math.min(...candlePrices);
  const candleMax = Math.max(...candlePrices);
  const stopTolerance = currentPrice * 0.01;
  const stops = [...new Set(openTrades.map((trade) => Number(trade.stop_loss)))]
    .filter((price) => Number.isFinite(price) && price > 0);
  const nearbyStops = stops.filter((price) =>
    price >= candleMin - stopTolerance && price <= candleMax + stopTolerance
  );
  const entries = openTrades.map((trade) => Number(trade.entry_price))
    .filter((price) => Number.isFinite(price) && price > 0);
  const overlayPrices = overlays.filter((price) => Number.isFinite(price) && price > 0);
  const dataMin = Math.min(candleMin, ...entries, ...nearbyStops, ...overlayPrices);
  const dataMax = Math.max(candleMax, ...entries, ...nearbyStops, ...overlayPrices);
  const padding = Math.max((dataMax - dataMin) * 0.12, currentPrice * 0.004);
  const min = priceDomain?.[0] ?? Math.max(0, dataMin - padding);
  const max = priceDomain?.[1] ?? dataMax + padding;
  const rawStep = (max - min) / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const niceMultiplier = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  const step = niceMultiplier * magnitude;
  const firstTick = Math.ceil(min / step);
  const count = Math.floor(max / step) - firstTick + 1;
  const decimals = Math.min(12, Math.max(0, -Math.floor(Math.log10(step))));
  return {
    domain: [min, max] as [number, number],
    ticks: Array.from({ length: count }, (_, index) => Number(((firstTick + index) * step).toPrecision(12))),
    insideStops: stops.filter((price) => price >= min && price <= max),
    edgeStops: [
      { direction: "↓" as const, boundary: min, prices: stops.filter((price) => price < min).sort((a, b) => b - a) },
      { direction: "↑" as const, boundary: max, prices: stops.filter((price) => price > max).sort((a, b) => a - b) }
    ].filter(({ prices }) => prices.length > 0),
    decimals
  };
}


import "server-only";
import type { Candle } from "@/lib/types";
export function parseCandleSnapshot(value: unknown, fallback: Candle[]): Candle[] {
  if (!Array.isArray(value) || value.length === 0) return fallback;
  const candles = value as Candle[];
  return candles.every((candle) => typeof candle.time === "string"
    && [candle.open, candle.high, candle.low, candle.close, candle.volume].every((price) => Number.isFinite(Number(price))))
    ? candles.map((candle) => ({ ...candle, open: Number(candle.open), high: Number(candle.high), low: Number(candle.low), close: Number(candle.close), volume: Number(candle.volume) }))
    : fallback;
}

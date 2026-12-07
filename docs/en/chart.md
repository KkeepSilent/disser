# Chart

## Recipe

The chart uses **Recharts** with a verified recipe:

- **Candles:** `Bar` with `[low, high]` value + custom `shape`
- **Volume:** Separate hidden X axis (`xAxisId="volumeTime"`)
- **Price axis:** Right side (`orientation="right"`)
- **`barSize`:** Not set — otherwise the candle collapses to 9px instead of 55px

## Chart Features

- Candlesticks with bodies and wicks
- Volume histogram below candles
- Right-side price axis with human-readable ticks
- Crosshair with current price label
- Entry price lines for open trades
- Stop-loss levels (inside and outside chart bounds)

## Volume Geometry

Volume is rendered on a separate hidden X axis so that candles remain 55px wide and volume bars align exactly beneath them.

---

[Русский](../chart.md) — переключиться на русский

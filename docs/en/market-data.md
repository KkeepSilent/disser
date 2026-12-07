# Market Data

## Source

The market uses a **server-side random price path** (not real Binance data):

- **Generator:** HMAC-SHA-256 with random seed (never sent to client)
- **Tick rate:** 1 tick per second
- **Candle size:** 15 ticks by default (15 seconds per candle)
- **Path length:** 1800 ticks (30 minutes per session)

## Scenario Parameters

| Scenario | Start Price | Drift | Volatility | Description |
|---|---|---|---|---|
| Rising market | 67000 | +0.000015 | 0.0007 | Smooth uptrend |
| False breakout | 76 | 0 | 0.0012 | Spikes with reversals |
| Panic sell-off | 1900 | -0.00002 | 0.002 | High volatility decline |

## Candle Formation

Each candle aggregates ticks:
- `open` — first tick of the interval
- `high` — maximum tick price
- `low` — minimum tick price
- `close` — last tick price
- `volume` — sum of tick volumes

## Future Data Protection

The API returns **only past candles and the forming candle**. Future ticks are never sent. The `seed` is never exposed.

---

[Русский](../market-data.md) — переключиться на русский

# Market Data

## Price Generation

Price path is generated server-side using HMAC-SHA-256. New tick every second.

- Seed is not sent to the client — future prices are unpredictable
- Scenario parameters define drift and volatility
- Volume is generated per tick

## Candle Formation

Candles are aggregated from ticks on the server side. Volume is rendered on a separate hidden X axis.

[Русский](../ru/market-data.md) — переключиться на русский


# Simulator

## Trading Model

| Concept | Description |
|---|---|
| Long (Buy) | Profits from price growth after entry |
| Short (Sell) | Profits from price decline after entry |
| Stop-loss | Protective exit level, checked on every tick |
| Balance | Cash amount, changes on open/close only |
| Equity | Balance + unrealized P&L (not stored in DB) |

## Trade Rules

- Minimum position: 0.01
- Maximum position: 1,000,000,000
- Stop-loss must be below entry for Buy, above entry for Sell
- Price freshness guard: expected_price must match server price within 0.5%
- Position size risk limit: 25% of capital (mentor warning)

## Mentor Feedback

After each trade, the mentor evaluates:
- Position size vs capital (≥25% = large position warning)
- Risk percentage (>3% = warning)
- Recent trade frequency (≥2 rapid trades = overtrading warning)

---

[Русский](../simulator.md) — переключиться на русский

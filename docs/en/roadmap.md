# Roadmap

Development plan until May 2027.

## Milestones

| Milestone | Date | Description |
|---|---|---|
| M1 | Nov 2026 | Auth, CRUD, atomic trades, RLS |
| M2 | Nov 2026 | Real Binance prices, candlestick chart |
| M3 | Dec 2026 | Live random market (S12) |
| M4 | Dec 2026 | Authentication return (S13) |
| M5 | Jan 2027 | Performance (S8), documentation (S10) |
| M6 | Feb 2027 | Vercel deployment |
| M7 | Mar–May 2027 | Live mode (2D), mobile, enhancements |

## Risks

- Vercel serverless cannot run long-running processes (no WebSocket singleton)
- Shared demo balance can be manipulated
- Remote Supabase latency (1640–1959 ms per round-trip)

---

[Русский](../roadmap.md) — переключиться на русский

---
title: TradeMind Education Documentation
lang: en
permalink: /docs/en/
---

# TradeMind Education

Educational trading simulator: random live market, Japanese candlesticks, virtual trades, Supabase and rule-based mentor.

Rust · Axum · maud (server-rendered HTML) · SVG chart · Supabase (PostgREST)

---

## About the Project

TradeMind Education is an educational simulator for practising trading decisions without risking real money.

- **Market:** random price path generated on the server (HMAC-SHA-256), new ticks every second
- **Chart:** Japanese candlesticks with volume on a separate axis, price axis on the right
- **Trades:** open/close at current server price, protective stop-loss, atomic saving to Supabase
- **Mentor:** risk, stop and discipline check after each trade
- **Learning:** separate section with modules on risk, orders, trend and discipline
- **Access:** `edu` / `123`, balance and trades in Supabase

---

## Quick Start

1. Install **Rust 1.85+** (`rustup`).
2. Copy `.env.example` to `.env.local`, specify `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
3. Apply schema: `supabase-schema.sql`, then missing migrations from `supabase/migrations/`.
4. `cargo run` → http://127.0.0.1:3000 → access: `edu` / `123`.
5. First administrator: `cargo run -- bootstrap-admin`.

---

## Documentation

| Section | Content |
|---|---|
| [Documentation Index](README.md) | All guides and project map |
| [Quick Start](getting-started.md) | Environment, env, Supabase, launch |
| [Architecture](architecture.md) | Components, layers, request flows |
| [API](api.md) / [Database](database.md) | Routes, RPC, transactions, RLS |
| [Market](market-data.md) / [Chart](chart.md) | Ticks, candles, future protection |
| [Simulator](simulator.md) / [Access](auth.md) | Trades, mentor, sessions, admin |
| [Deployment](deployment.md) | Docker, variables, limitations |
| [Diagnostics](troubleshooting.md) | Errors and fixes |
| [Roadmap](roadmap.md) | Stages until May 2027 |
| [Glossary](glossary.md) | Terms |

Code check: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` (100% line coverage, enforced in CI).

---

## Known Limitations

- Balance, positions, pause and speed are shared only for users logged into one account.
- Stops are processed on requests with checking of skipped ticks.
- No equity, full margin, commissions and mentor feedback saving.
- Prices are demonstrative, not a recommendation for action.

---

© 2026 [KkeepSilent](https://github.com/KkeepSilent). Code is open for review and non-commercial verification. Commercial use requires author's permission. Full terms: [LICENSE.md](../../LICENSE.md).

[Русский](../ru/README.md) — switch to Russian


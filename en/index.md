---
layout: default
title: TradeMind Education Documentation
lang: en
permalink: /en/
---

<!-- Generated from docs/en/README.md; run node scripts/prepare-pages.mjs after updating it. -->

# TradeMind Education

Educational trading simulator: random live market, Japanese candlesticks, virtual trades, Supabase and rule-based mentor.

Next.js 15 · React 19 · TypeScript strict · Tailwind 3 · Recharts · Supabase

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

1. Install **Node 24** and **pnpm 12.18.0** (`corepack enable`).
2. `corepack pnpm install --frozen-lockfile`
3. Copy `.env.example` to `.env.local`, specify `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
4. Apply schema: `supabase-schema.sql`, then missing migrations from `supabase/migrations/`.
5. `corepack pnpm dev` → http://127.0.0.1:3000 → access: `edu` / `123`.

---

## Documentation

| Section | Content |
|---|---|
| [Documentation Index](index.md) | All guides and project map |
| [Quick Start](../docs/en/getting-started.md) | Environment, env, Supabase, launch |
| [Architecture](../docs/en/architecture.md) | Components, layers, request flows |
| [API](../docs/en/api.md) / [Database](../docs/en/database.md) | Routes, RPC, transactions, RLS |
| [Market](../docs/en/market-data.md) / [Chart](../docs/en/chart.md) | Ticks, candles, future protection |
| [Simulator](../docs/en/simulator.md) / [Access](../docs/en/auth.md) | Trades, mentor, sessions, admin |
| [Deployment](../docs/en/deployment.md) | Vercel, variables, limitations |
| [Diagnostics](../docs/en/troubleshooting.md) | Errors and fixes |
| [Roadmap](../docs/en/roadmap.md) | Stages until May 2027 |
| [Glossary](../docs/en/glossary.md) | Terms |

Code check: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`.

---

## Known Limitations

- Balance, positions, pause and speed are shared only for users logged into one account.
- Stops are processed on requests with checking of skipped ticks.
- No equity, full margin, commissions and mentor feedback saving.
- Prices are demonstrative, not a recommendation for action.

---

© 2026 [KkeepSilent](https://github.com/KkeepSilent). Code is open for review and non-commercial verification. Commercial use requires author's permission. Full terms: [LICENSE.md](../LICENSE.md).

[Русский](../index.md) — switch to Russian

---
layout: default
title: TradeMind Education Documentation
lang: en
permalink: /en/
---

<!-- Generated from docs/en/README.md; run node scripts/prepare-pages.mjs after updating it. -->

# TradeMind Education

[Account, achievements, rewards and preferences](../docs/en/account.md) — S35–S39, 16 December 2026.
[Staff roles, support and tournaments](../docs/en/staff-tournaments.md) — S40–S46.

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
4. For a new empty database, run `node scripts/prepare-schema.mjs --output marketlab-install.sql` and execute the generated SQL once in Supabase SQL Editor. For an existing database, apply only confirmed missing migrations in order; never replay the bootstrap. See the [database guide](../docs/en/database.md).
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
| [Kazakh language](../docs/en/kazakh-language.md) | What is translated, what is not, Kazakh lesson versions |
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


## 14 December 2026 update

Contents: [current behavior](#current-behavior), [remaining limits](#remaining-limits). The current detailed reference is [Russian documentation](../index.md).

### Current behavior

TradeMind focuses on risk management for virtual BTC, ETH and SOL positions, using synthetic server-generated prices rather than exchange data. The learning route is initial assessment → lesson → quiz → planned trade → next lesson → final assessment. All gates and grades are checked in Postgres. Progress belongs to the learner account; sharing edu also shares results. Lessons and quizzes remain bilingual in the same DB record; authoring supports automatic translation.

New trades charge 0.1% per side, a 4 bps spread, 0–2 bps adverse slippage and a 250–500 ms artificial delay. Liquidity is capped at 10% of current tick volume and $50,000 notional. Legacy trades retain their previous terms. Cash is not equity; there is no leverage or liquidation.

Public routes: /demo (one lesson, question and local trade), /privacy, /terms, /contact and /data-sources. Full course and trading require an httpOnly learner session; staff management uses a separate session. Guards, DB rate limits, validation, error boundaries, PWA installation/offline page and an optional dark theme are implemented.

### Remaining limits

S20 requires a server SENTRY_DSN and a fresh deployment; delivery has not been verified without a DSN. Monitoring uses a minimal Envelope transport, not the full SDK or source maps. CRON_SECRET protects the existing daily reset/contact cleanup. Production p95 ≤800 ms and Lighthouse 100 are not established. Stops run on requests, mentor feedback is not persisted, and pre/post results alone do not prove effectiveness. [Implementation report](../docs/ru/implementation-2026-12-14.md).

# Quick Start

1. Install **Node 24** and **pnpm 12.18.0** (`corepack enable`).
2. `corepack pnpm install --frozen-lockfile`
3. Copy `.env.example` to `.env.local`, specify `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
4. For a new empty database, run `node scripts/prepare-schema.mjs --output marketlab-install.sql` and execute the generated SQL once in Supabase SQL Editor. For an existing database, apply only confirmed missing migrations in order; never replay the bootstrap. See the [database guide](database.md).
5. `corepack pnpm dev` → http://127.0.0.1:3000 → access: `edu` / `123`.

[Русский](../ru/getting-started.md) — переключиться на русский


## 14 December 2026 update

Contents: [current behavior](#current-behavior), [remaining limits](#remaining-limits). The current detailed reference is [Russian documentation](../ru/getting-started.md).

### Current behavior

TradeMind focuses on risk management for virtual BTC, ETH and SOL positions, using synthetic server-generated prices rather than exchange data. The learning route is initial assessment → lesson → quiz → planned trade → next lesson → final assessment. All gates and grades are checked in Postgres. Progress belongs to the learner account; sharing edu also shares results. Lessons and quizzes remain bilingual in the same DB record; authoring supports automatic translation.

New trades charge 0.1% per side, a 4 bps spread, 0–2 bps adverse slippage and a 250–500 ms artificial delay. Liquidity is capped at 10% of current tick volume and $50,000 notional. Legacy trades retain their previous terms. Cash is not equity; there is no leverage or liquidation.

Public routes: /demo (one lesson, question and local trade), /privacy, /terms, /contact and /data-sources. Full course and trading require an httpOnly learner session; staff management uses a separate session. Guards, DB rate limits, validation, error boundaries, PWA installation/offline page and an optional dark theme are implemented.

### Remaining limits

S20 requires a server SENTRY_DSN and a fresh deployment; delivery has not been verified without a DSN. Monitoring uses a minimal Envelope transport, not the full SDK or source maps. CRON_SECRET protects the existing daily reset/contact cleanup. Production p95 ≤800 ms and Lighthouse 100 are not established. Stops run on requests, mentor feedback is not persisted, and pre/post results alone do not prove effectiveness. [Implementation report](../ru/implementation-2026-12-14.md).

### Slow local development

Use `corepack pnpm dev:fast` to opt in to Turbopack with Next.js 15 on port 3000. Stop it and return to `corepack pnpm dev` if a compatibility issue appears. Compare initial route compilation and repeat requests separately; slow authenticated repeat requests may instead indicate Supabase/network latency. Inter and Playfair Display are bundled locally (Fontsource Variable 6.0.1, SIL OFL, notices in `public/fonts/licenses`), so font compilation no longer requires Google Fonts. Database-backed pages still require a configured test database. Stop dev before running `corepack pnpm build` and `corepack pnpm start` to compare production-mode performance.

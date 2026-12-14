# Architecture

TradeMind Education follows a layered architecture:

- **Frontend:** Next.js 15 App Router, React 19, Tailwind 3, Recharts
- **Backend:** Next.js serverless functions (API Routes)
- **Database:** Supabase (PostgreSQL + PostgREST)
- **Authentication:** HTTP-only cookie sessions via Supabase

Key modules:

- `Simulator` — trading interface, chart, order entry
- `Mentor` — rule-based feedback after each trade
- `UserManagement` — admin panel for users and balance
- `LiveMarket` — server-side random price generation with HMAC-SHA-256

[Русский](../ru/architecture.md) — переключиться на русский


## 14 December 2026 update

Contents: [current behavior](#current-behavior), [remaining limits](#remaining-limits). The current detailed reference is [Russian documentation](../ru/architecture.md).

### Current behavior

TradeMind focuses on risk management for virtual BTC, ETH and SOL positions, using synthetic server-generated prices rather than exchange data. The learning route is initial assessment → lesson → quiz → planned trade → next lesson → final assessment. All gates and grades are checked in Postgres. Progress belongs to the learner account; sharing edu also shares results. Lessons and quizzes remain bilingual in the same DB record; authoring supports automatic translation.

New trades charge 0.1% per side, a 4 bps spread, 0–2 bps adverse slippage and a 250–500 ms artificial delay. Liquidity is capped at 10% of current tick volume and $50,000 notional. Legacy trades retain their previous terms. Cash is not equity; there is no leverage or liquidation.

Public routes: /demo (one lesson, question and local trade), /privacy, /terms, /contact and /data-sources. Full course and trading require an httpOnly learner session; staff management uses a separate session. Guards, DB rate limits, validation, error boundaries, PWA installation/offline page and an optional dark theme are implemented.

### Remaining limits

S20 requires a server SENTRY_DSN and a fresh deployment; delivery has not been verified without a DSN. Monitoring uses a minimal Envelope transport, not the full SDK or source maps. CRON_SECRET protects the existing daily reset/contact cleanup. Production p95 ≤800 ms and Lighthouse 100 are not established. Stops run on requests, mentor feedback is not persisted, and pre/post results alone do not prove effectiveness. [Implementation report](../ru/implementation-2026-12-14.md).

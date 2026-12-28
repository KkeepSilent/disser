# Database

## Schema bootstrap and upgrades

For an empty Supabase project, run `node scripts/prepare-schema.mjs --output marketlab-install.sql` at the root of the deployed checkout. Execute the result once in SQL Editor before seeding. The output filename must be new (the generator does not overwrite existing files). The offline generator uses [the schema snapshot](../../supabase-schema.sql) through `20261222152805`, including Telegram, storage minimum and class practice isolation, and appends newer migrations in timestamp order. Do not replay migrations already included in the generated SQL. The [manifest](../../supabase/schema-snapshot.json) records migration history through the snapshot; do not rewrite or backdate migrations.

For an existing database, never execute the bootstrap. Establish which migrations have actually run, then apply only confirmed missing files in timestamp order on a staging copy first. SQL Editor alone does not maintain CLI migration history. Run `node --test scripts/schema-bootstrap.test.mjs` and the [SQL smoke test](../../supabase/tests/bootstrap-schema.sql) on a disposable database for both fresh and upgrade paths. The smoke test rolls back fixtures; it tests database behavior, not external services. See the [detailed migration guide](../ru/database.md#миграции).

## Tables

- `app_users` — users, balance, role
- `app_sessions` — user sessions
- `tournaments`, `tournament_registrations` — staff-authored calendar events and unique learner registrations, server-only access
- `user_stats`, `user_streak`, `user_achievements`, `user_daily_rewards`, `user_preferences` — server-only account statistics, activity, rewards and settings; see [account guide](account.md)
- `google_signup_requests` — one-use Google registration proof hashes, linked Auth user and 10-minute expiry; service-role access only
- `simulation_sessions` — simulation sessions with price path
- `trades` — trade journal

## RPC Functions

- `place_trade` — atomic trade creation
- `close_trade` — atomic trade close
- `reset_demo_account` — demo balance reset

[Русский](../ru/database.md) — переключиться на русский


## 14 December 2026 update

Contents: [current behavior](#current-behavior), [remaining limits](#remaining-limits). The current detailed reference is [Russian documentation](../ru/database.md).

### Current behavior

TradeMind focuses on risk management for virtual BTC, ETH and SOL positions, using synthetic server-generated prices rather than exchange data. The learning route is initial assessment → lesson → quiz → planned trade → next lesson → final assessment. All gates and grades are checked in Postgres. Progress belongs to the learner account; sharing edu also shares results. Lessons and quizzes remain bilingual in the same DB record; authoring supports automatic translation.

New trades charge 0.1% per side, a 4 bps spread, 0–2 bps adverse slippage and a 250–500 ms artificial delay. Liquidity is capped at 10% of current tick volume and $50,000 notional. Legacy trades retain their previous terms. Cash is not equity; there is no leverage or liquidation.

Public routes: /demo (one lesson, question and local trade), /privacy, /terms, /contact and /data-sources. Full course and trading require an httpOnly learner session; staff management uses a separate session. Guards, DB rate limits, validation, error boundaries, PWA installation/offline page and an optional dark theme are implemented.

### Remaining limits

S20 requires a server SENTRY_DSN and a fresh deployment; delivery has not been verified without a DSN. Monitoring uses a minimal Envelope transport, not the full SDK or source maps. CRON_SECRET protects the existing daily reset/contact cleanup. Production p95 ≤800 ms and Lighthouse 100 are not established. Stops run on requests, mentor feedback is not persisted, and pre/post results alone do not prove effectiveness. [Implementation report](../ru/implementation-2026-12-14.md).

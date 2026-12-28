# Account, rewards and preferences

S35–S39, 16 December 2026. `/account` and `/account/settings` require a learner session. The shared header links to the simulator, learning and account pages.

Account statistics are recalculated from the user's saved trades and course results. Realised P&L includes closed trades and excludes rewards and open-position equity. A passed quiz requires all answers to be correct. The passed-quizzes counter counts each lesson once across its entire history, including different versions; individual attempts remain recorded separately. Lessons read are not completed practice stages. These personal counters exclude classrooms and do not change current-version lesson access. Previously unlocked achievements and cosmetic rewards are retained; new achievements use unique passed lesson quizzes.

S45 adds seven cosmetic rewards for the other achievements, making ten rewards in total; no additional cash bonuses. Theme now comes only from the profile, not browser storage. See [S40–S46](staff-tournaments.md).

Activity uses calendar days in UTC. Successful sign-in or authenticated simulator/course/account access starts an active day. Repeated requests do not extend the streak. Missing a day restarts the current streak; the best streak and previously unlocked achievements remain. Historical visits before this feature cannot be reconstructed.

Ten achievements cover first sign-in, lesson, quiz and profitable trade; 10/50 trades; 7/30 consecutive days; 3 lessons and 5 passed quizzes. Rewards are granted once per account: day 1 adds a chart frame, day 7 credits $100 virtual balance atomically, day 30 unlocks the Trend reversal scenario. Server checks prevent early scenario access and concurrent double-crediting.

Preferences persist in the database: display currency USD/EUR/CNY, light/dark theme, account-chart period and screen refresh interval 1/5/15 seconds. Trading calculations and chart prices remain in USD. Conversion changes display amounts only; unavailable rates fall back to clearly labelled USD. `1D` means today, `7D`/`30D` are trailing calendar days, `1M` means the current calendar month. Changing polling frequency does not change market speed or skip server stop checks.

The authenticated rates endpoint caches one validated USD snapshot for 60 seconds and derives all supported base currencies from it. The [open ExchangeRate-API](https://www.exchangerate-api.com/docs/free) needs no key, updates daily and requires attribution. The widget shows its data date and source link.

Tables and internal RPCs are server-only with RLS and no anon/authenticated grants. Ownership is determined by the app session; submitted user IDs cannot select another account. Preference writes require same-origin and have a 20/minute/IP limit. Apply the new migrations in order and redeploy the app; no new environment keys are required.

Tests cover database rollback fixtures, two isolated HTTP accounts, persisted settings, concurrent rewards, validation and real exchange rates. See [the full Russian implementation guide](../ru/account.md) for commands, scope and proposed next tasks.
## 17 December 2026 update

Account settings now support changing a site password. Email/Google users verify their current Supabase password or a one-time email code; legacy learners verify bcrypt. All application sessions are revoked after a change. The existing SMTP configuration is reused.

The header bell stores per-user notifications for rewards, Earn and tournament prizes. Publishing a unique `policy_versions` row creates a policy-update notification; editing a file alone does not publish one.

`/storage` provides virtual BTC, ETH, SOL, XMR, XRP, LTC, TON, POL, BNB and TRX. Public CoinGecko quotes are batched and refreshed every five minutes. Quotes older than six minutes cannot execute buys or sells. Transactions lock the account and atomically update cash, holdings and an idempotent order ledger. These are virtual assets with no deposits or withdrawals.

Fixed annual APR: BTC 0.1%, ETH 1.5%, SOL 2%, XMR 0.2%, XRP 0.5%, LTC 0.3%, TON 1.8%, POL 2%, BNB 1%, TRX 1.2%. Earn accrues in the same coin for actual placement seconds using a 365-day year. Daily payments go to available coins without compounding, rounded down to 18 decimal places. UTC daily buckets prevent duplicate payments and account for partial days/unstaking. Supabase pg_cron job `trademind-daily-economy` runs at `0 0 * * *` (GMT/UTC), independently of browser activity or Vercel. Inspect `cron.job_run_details` for failures; trusted server retries use `settle_daily_economy()`.

Page bootstrap combines session, preferences and reward flags in one request-scoped server render. Duplicate initial preference/reward fetches and currency fetches are removed; the chart library is loaded separately and navigation no longer prefetches all account routes. Development compilation time is separate from production loading speed.

Validation: `node scripts/check-economy-integration.mjs` and rolled-back `scripts/check-economy-database.sql`.

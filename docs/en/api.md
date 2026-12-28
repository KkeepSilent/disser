# API

## Routes

| Route | Method | Description |
|---|---|---|
| `/api/leaderboard` | GET | Learner-authenticated, estimated equity/P&L ranking; requires `valuation=equity`, paginated by `page`; outdated clients receive 409 |
| `/api/tournaments` | GET | Learner-authenticated UTC date groups, title search and pagination |
| `/api/tournaments/[id]/register` | POST/DELETE | Register/cancel the current learner, same-origin |
| `/api/staff/tournaments` | GET/POST | Admin or organiser; organisers manage their own events |
| `/api/staff/tournaments/[id]` | PATCH/DELETE | Admin or the creating organiser |
| `/api/account/stats` | GET | Own statistics and daily realised P&L |
| `/api/account/achievements` | GET | All 10 achievements and unlock status |
| `/api/account/streak` | GET | Current and best UTC streak |
| `/api/account/daily-rewards` | GET | Granted account rewards |
| `/api/account/preferences` | GET/PUT | Own validated preferences; writes require same-origin |
| `/api/exchange-rates?base=USD` | GET | Authenticated reference rates; USD/EUR/CNY, 60-second cache |
| `/api/trades` | GET/POST | Trades list and creation |
| `/api/trades/[id]/close` | POST | Close trade |
| `/api/market/live` | GET | Live market state |
| `/api/simulations/restart` | POST | Restart simulation session |
| `/api/auth/login` | POST | Login |
| `/api/auth/google/start` | POST | Start Google sign-in with PKCE and browser state |
| `/api/auth/google/callback` | GET | Existing profile: sign in; new Google user: redirect to `/auth/signup/google` |
| `/api/auth/google/signup` | POST | Complete Google registration with a chosen 6–32 character Latin username; requires a temporary httpOnly proof |
| `/api/auth/logout` | POST | Logout |
| `/api/auth/me` | GET | Current user info |
| `/api/users` | GET/POST | Users management (admin) |
| `/api/users/[id]` | PATCH/DELETE | Update/delete user (admin) |

[Русский](../ru/api.md) — переключиться на русский


## 14 December 2026 update

Contents: [current behavior](#current-behavior), [remaining limits](#remaining-limits). The current detailed reference is [Russian documentation](../ru/api.md).

### Current behavior

TradeMind focuses on risk management for virtual BTC, ETH and SOL positions, using synthetic server-generated prices rather than exchange data. The learning route is initial assessment → lesson → quiz → planned trade → next lesson → final assessment. All gates and grades are checked in Postgres. Progress belongs to the learner account; sharing edu also shares results. Lessons and quizzes remain bilingual in the same DB record; authoring supports automatic translation.

New trades charge 0.1% per side, a 4 bps spread, 0–2 bps adverse slippage and a 250–500 ms artificial delay. Liquidity is capped at 10% of current tick volume and $50,000 notional. Legacy trades retain their previous terms. Cash is not equity; there is no leverage or liquidation.

Public routes: /demo (one lesson, question and local trade), /privacy, /terms, /contact and /data-sources. Full course and trading require an httpOnly learner session; staff management uses a separate session. Guards, DB rate limits, validation, error boundaries, PWA installation/offline page and an optional dark theme are implemented.

### Remaining limits

S20 requires a server SENTRY_DSN and a fresh deployment; delivery has not been verified without a DSN. Monitoring uses a minimal Envelope transport, not the full SDK or source maps. CRON_SECRET protects the existing daily reset/contact cleanup. Production p95 ≤800 ms and Lighthouse 100 are not established. Stops run on requests, mentor feedback is not persisted, and pre/post results alone do not prove effectiveness. [Implementation report](../ru/implementation-2026-12-14.md).

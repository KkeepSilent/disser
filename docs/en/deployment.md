# Deployment

## GitHub Pages

Documentation is hosted on GitHub Pages from the root of the repository.

In Settings → Pages, select **Deploy from a branch**, branch `main`, folder `/(root)`. The root `index.md` serves Russian documentation at `/disser/`; `en/index.md` serves English documentation at `/disser/en/`. After editing `docs/ru/README.md` or `docs/en/README.md`, run `node scripts/prepare-pages.mjs` and commit the regenerated pages. Jekyll settings are in `_config.yml`; the repository README stays separate. The Next.js application is deployed to Vercel separately.

## Vercel

Application can be deployed to Vercel. Required environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `ADMIN_API_KEY`
- `CRON_SECRET`
- `DEMO_USERNAME`
- `DEMO_BALANCE`

[Русский](../ru/deployment.md) — переключиться на русский


## 14 December 2026 update

Contents: [current behavior](#current-behavior), [remaining limits](#remaining-limits). The current detailed reference is [Russian documentation](../ru/deployment.md).

### Current behavior

TradeMind focuses on risk management for virtual BTC, ETH and SOL positions, using synthetic server-generated prices rather than exchange data. The learning route is initial assessment → lesson → quiz → planned trade → next lesson → final assessment. All gates and grades are checked in Postgres. Progress belongs to the learner account; sharing edu also shares results. Lessons and quizzes remain bilingual in the same DB record; authoring supports automatic translation.

New trades charge 0.1% per side, a 4 bps spread, 0–2 bps adverse slippage and a 250–500 ms artificial delay. Liquidity is capped at 10% of current tick volume and $50,000 notional. Legacy trades retain their previous terms. Cash is not equity; there is no leverage or liquidation.

Public routes: /demo (one lesson, question and local trade), /privacy, /terms, /contact and /data-sources. Full course and trading require an httpOnly learner session; staff management uses a separate session. Guards, DB rate limits, validation, error boundaries, PWA installation/offline page and an optional dark theme are implemented.

### Remaining limits

Public documents are available in Russian and English at `/terms`, `/privacy` and `/cookies`. `/contact` offers [pmm2002a@gmail.com](mailto:pmm2002a@gmail.com) and a form that saves enquiries in the administrator's dashboard without automatic email delivery. Signup at `/auth/signup` now requires Supabase Auth email confirmation. Apply missing migrations in order, including `20261214225813_verified_email_accounts.sql` (already applied to the connected project). Configure SMTP, email confirmation, templates and redirect URLs using the [setup guide](../ru/email-auth.md). Identity, OTP and session tests pass without sending real emails; production delivery still needs SMTP setup and a real delivery test. Personal learner accounts start with $25,000 and receive no staff permissions. The simulator-limitations block and footer installation control are removed; the data-source page, service worker and manifest remain.

S20 requires a server SENTRY_DSN and a fresh deployment; delivery has not been verified without a DSN. Monitoring uses a minimal Envelope transport, not the full SDK or source maps. CRON_SECRET protects the existing daily reset/contact cleanup. Production p95 ≤800 ms and Lighthouse 100 are not established. Stops run on requests, mentor feedback is not persisted, and pre/post results alone do not prove effectiveness. [Implementation report](../ru/implementation-2026-12-14.md).

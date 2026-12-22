# Telegram integration

## Planned requirements
- Link exactly one Telegram account to one MarketLab account.
- Link through a short-lived, single-use verification code generated/delivered by the bot and entered in the user's personal account.
- Support weekly price-change summaries, alerts on tracked/purchased asset price changes and new tournament announcements.
- Use the unified authorized personal portfolio to obtain asset quantities; avoid an independently editable Telegram balance.

## Security and reliability
Store the verified Telegram user ID, not just mutable username. Enforce unique mappings and code expiration, attempt throttling, single-use verification and authenticated confirmation. Keep bot token server-side. Support unlink/relink safely. Respect opt-in preferences, retry safely, and avoid sending private classroom notes or balances by default.

## Open decisions
Weekly summaries run Monday at 09:00 UTC. Price alerts trigger at an absolute 5% change over 24 hours, once per asset per UTC day. Publishing a new tournament queues its announcement. Each subscription starts disabled.

## Deployment
Apply `supabase/migrations/20261221000100_telegram_link.sql` after the portfolio, spot history and tournament migrations. Set server variables `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (random, at least 32 URL-safe characters) and `CRON_SECRET`. Set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` to the bot username without @ before building.

After deploying to the public HTTPS domain, run `node --env-file=.env.local scripts/setup-telegram.mjs https://YOUR-DOMAIN` with the same Telegram credentials. In Supabase Vault set `marketlab_url` to the production origin and `marketlab_cron_secret` to the server's CRON_SECRET. Run `scripts/schedule-telegram.sql` in Supabase with Cron and Vault enabled.

The worker checks personal holdings and the watchlist every five minutes. Comparisons require historical spot quotes around the reference time. Failed sends can retry after the five-minute lease. If Telegram accepts a message but the response is lost, a retry can deliver it twice.

## Acceptance checks
Expired or reused codes fail; duplicate links cannot be created. Unlinked users receive no private notifications. Updated holdings are reflected in subsequent summaries. Notification retries do not send duplicates unnecessarily.

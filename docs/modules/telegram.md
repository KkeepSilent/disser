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
Apply `supabase/migrations/20261221000100_telegram_link.sql` after the portfolio, spot history and tournament migrations. Set server variables `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (random, at least 32 URL-safe characters) and `CRON_SECRET`. Set server `SITE_URL` to the canonical HTTPS origin of that deployment (no path, credentials or query); the bot refuses to issue a code if this is missing or invalid, rather than falling back to another environment. Set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` to the bot username without @ before building.

After deploying to the public HTTPS domain, run `node --env-file=.env.local scripts/setup-telegram.mjs https://YOUR-DOMAIN` with the same Telegram credentials and the same origin as `SITE_URL`. In Supabase Vault set `marketlab_url` to the production origin and `marketlab_cron_secret` to the server's CRON_SECRET. Run `scripts/schedule-telegram.sql` in Supabase with Cron and Vault enabled.

The worker checks personal holdings and the watchlist every five minutes. Comparisons require fresh current quotes and historical spot quotes around the reference time. Partial provider responses update available assets independently; a weekly summary may omit assets with missing/stale quotes or unavailable history. Failed sends can retry after the five-minute lease. If Telegram accepts a message but the response is lost, a retry can deliver it twice.

## Acceptance checks
Expired or reused codes fail; duplicate links cannot be created. Unlinked users receive no private notifications. Updated holdings are reflected in subsequent summaries. Notification retries do not send duplicates unnecessarily.

The delivery worker checks the exact lease and current opt-in immediately before the outbound request. It verifies Telegram's `ok` response and honors a valid `429` retry delay (at least five minutes); it writes completion only for the same lease, not a reclaimed job. A `400`/`403` is terminal; transport errors and other failures retain the lease. Apply `20261228101504_telegram_delivery_lease.sql` before deploying the worker. Run `supabase/tests/telegram-delivery-lease.sql` locally and `node --test scripts/telegram-dispatch.test.mjs`. The external network request itself cannot be atomic with unlink/opt-out: an already-in-flight notification may still arrive, and an ambiguous response may still produce a duplicate.

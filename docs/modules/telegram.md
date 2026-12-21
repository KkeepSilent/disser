# Telegram integration

## Planned requirements
- Link exactly one Telegram account to one MarketLab account.
- Link through a short-lived, single-use verification code generated/delivered by the bot and entered in the user's personal account.
- Support weekly price-change summaries, alerts on tracked/purchased asset price changes and new tournament announcements.
- Use the unified authorized personal portfolio to obtain asset quantities; avoid an independently editable Telegram balance.

## Security and reliability
Store the verified Telegram user ID, not just mutable username. Enforce unique mappings and code expiration, attempt throttling, single-use verification and authenticated confirmation. Keep bot token server-side. Support unlink/relink safely. Respect opt-in preferences, retry safely, and avoid sending private classroom notes or balances by default.

## Open decisions
Alert thresholds, scheduling timezone, frequency limits, tournament source, exact message text and current bot architecture must be confirmed.

## Acceptance checks
Expired or reused codes fail; duplicate links cannot be created. Unlinked users receive no private notifications. Updated holdings are reflected in subsequent summaries. Notification retries do not send duplicates unnecessarily.

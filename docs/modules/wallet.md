# Wallet / storage

## Purpose
Provide one authoritative virtual balance per canonical asset for personal trading and storage.

## Requirements
- Keep the existing currency registry, including the seven newly reported storage currencies, consistent across interfaces.
- Do not add a separate personal trading balance for an asset already present in storage.
- Verify canonical IDs, symbol aliases, precision and pair mapping before merging duplicated entries.
- All legitimate mutations use shared transactional balance logic; do not trust amounts from the browser.
- Personal wallet and class practice balances are separate by design. No transfers between them unless separately approved.

## Migration caution
Inspect existing records for duplicates and incompatible amounts. Plan reconciliation based on actual transaction history; never blindly sum or delete balances. Preserve auditability and obtain approval for destructive data changes.

## Acceptance checks
1. Storage and trading use the same balance for each personal asset.
2. Precision is preserved and invalid debits are rejected.
3. Simultaneous requests cannot create unintended funds.
4. Unauthorized balance mutations or cross-scope access are denied.

Price refresh accepts valid current quotes per asset and retains last-known values for missing or stale assets. The timestamp guard in `20261227190002_monotonic_asset_quotes.sql` prevents older concurrent refreshes from overwriting newer quotes. The order RPC continues to reject stale prices per asset.

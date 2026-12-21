# Trading

## Purpose
Enable users to practice buying and selling supported assets with virtual funds.

## Requirements
- Expose the currencies supported by storage in the trading asset selection, including the seven recently reported additions.
- Verify their actual symbols in the existing asset registry. Never hardcode an invented list.
- No duplicate entries for the same canonical asset; retain existing supported assets.
- Trading debits/credits the same personal balances used by storage.
- Respect existing education/test access requirements.
- Validate trade parameters and availability server-side. Return clear success, insufficient funds, invalid input and unavailable-price states.
- Maintain trade history; class trades must belong to their class scope, not the personal portfolio.

## Dependencies
Wallet (authoritative balances), portfolio (derived results), current market price provider, education (access), B2B (practice scope). Inspect existing trade types; this file does not mandate new instruments or order types.

## Acceptance checks
1. A newly supported storage currency is selectable exactly once in trading.
2. Buy/sell changes the underlying correct balance; both interfaces reflect it after refresh.
3. Invalid, repeated or concurrent requests cannot incorrectly debit or credit assets.
4. A class trade never mutates personal funds, positions or trade history.
5. Users without required access cannot bypass the restriction via API.

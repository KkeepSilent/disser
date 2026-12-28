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

### Repeated scenario orders and stop-market fills

Each personal scenario Buy/Sell request now requires a client-generated UUID `request_id`. Retrying an uncertain submission uses the original session, quote, side and quantity. The server stores one receipt per account and ID in the same transaction as the execution; replay of the same payload returns a receipt (HTTP 200), not a newly created position. Changing the payload for an already-used ID returns HTTP 409. The browser retains an unresolved order in the current tab's session storage across page reloads and offers an explicit retry. The normal market polling refreshes the account after a replay. Distinct UUIDs still represent distinct orders.

A stop-market order executes against the first available simulated tick at or beyond the stop; it is not guaranteed the exact stop price. Spread, slippage and fees still apply through the existing close routine. For example, on a jump from 100 to 90 with a long stop at 95, the quoted exit is 90 before execution costs. This models gaps; it does not introduce margin-call/liquidation for insolvent positions.

The cash balance is not net equity. The risk denominator, net-equity calculation with cross-scenario and spot valuations, and ranking fairness need separate changes with explicit stale-price and insolvency rules.

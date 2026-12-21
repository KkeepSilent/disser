# Portfolio

## Purpose
Show users their simulated holdings and trading results from authoritative wallet/trade data.

## Requirements
- Display owned assets, quantities, applicable valuation and trade/position history using existing price and cost-basis logic.
- Avoid independent mutable copies of balances. Distinguish holdings from open/closed positions and realized/unrealized results where supported.
- Handle unavailable or stale prices without presenting fabricated valuations.
- Use current personal account scope by default; class portfolio has its own private view and data.
- Any future asset analysis must be educational, bounded by the user's permissions and based on documented data.

## Dependencies
Wallet, trading, price provider; B2B for scoped class practice; AI/Telegram for authorized summaries.

## Acceptance checks
1. Holdings agree with wallet balances after transfers/trades.
2. Empty portfolio and unavailable prices render safely.
3. Class activity is excluded from personal statistics and valuation.
4. Another user cannot retrieve private holdings or trade history.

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

### Personal marked equity

The wallet and general leaderboard distinguish cash, short collateral reserve, spendable cash and marked equity. The authoritative calculation is server-side:
`equity = cash + sum((available + staked) × spot mark) + sum(open long mark × quantity) − sum(open short mark × quantity)`.
Entry fees are already debited from cash; they must not be subtracted again. Unrealized valuation uses the last **processed** simulator tick of each position's session (not the future path, and not a hypothetical exit with fees), and fresh spot quotes only for nonzero holdings. Missing or stale held-asset quotes, or a missing scenario mark, yield unknown equity; such accounts have no rank. Positions and wallets belonging to classes are not included. Numeric settlement, spendable cash, existing risk gate, and tournament realized-P&L scoring remain unchanged. No leverage, liquidation or credit model was added. Scenario marks are snapshots of processed ticks, not real-time exchange prices; valuation is not a forecast of executable settlement.

Rollout: apply the migration first (the separate `get_equity_leaderboard` RPC does not change the previous deployment's leaderboard). Then deploy the app. New builds call `/api/leaderboard?valuation=equity&page=1`; old cached clients receive a refresh-required 409 instead of silently showing an incorrect cash number. The new response returns equity only, not public cash alongside it. Storage continues to return private cash and adds equity. The open-trade index limits per-user mark lookups; leaderboard aggregation across all accounts still needs a staging load benchmark before a large pilot.

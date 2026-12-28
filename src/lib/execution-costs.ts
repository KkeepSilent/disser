type Numeric = number | string;
export type Execution = {
  quantity: Numeric;
  fee_entry?: Numeric;
  fee_exit?: Numeric;
  gross_pnl?: Numeric | null;
  realized_pnl: Numeric | null;
  quoted_entry_price?: Numeric | null;
  quoted_exit_price?: Numeric | null;
  spread_bps?: Numeric;
  slippage_entry_bps?: Numeric;
  slippage_exit_bps?: Numeric;
};

// The simulator crosses half the spread at each fill. Quotes are before execution costs.
// This is a display breakdown only. Settlement and the reported net result belong to the server.
export function executionCosts(trade: Execution, rate: number) {
  const fees = (Math.round(Number(trade.fee_entry ?? 0) * 100) + Math.round(Number(trade.fee_exit ?? 0) * 100)) / 100;
  const gross = trade.gross_pnl == null ? null : Number(trade.gross_pnl);
  if (trade.quoted_entry_price == null || trade.spread_bps == null || trade.slippage_entry_bps == null ||
    (trade.realized_pnl != null && (trade.quoted_exit_price == null || trade.slippage_exit_bps == null))) {
    return { fees, gross, fills: null };
  }
  const entry = Number(trade.quoted_entry_price) * Number(trade.quantity);
  const exit = Number(trade.quoted_exit_price ?? 0) * Number(trade.quantity);
  const spread = (entry + exit) * Number(trade.spread_bps) / 20000;
  const slippage = (entry * Number(trade.slippage_entry_bps) + exit * Number(trade.slippage_exit_bps ?? 0)) / 10000;
  const cents = (usd: number) => Math.sign(usd) * Math.round(Math.abs(usd * rate) * 100);
  const adjustment = gross == null || trade.realized_pnl == null ? 0 :
    (cents(Number(trade.realized_pnl)) - cents(gross) + cents(fees) + cents(spread) + cents(slippage)) / (100 * rate);
  return { fees, gross, fills: { spread, slippage, adjustment } };
}

// Approximate marked P/L, not the cash settlement at a future exit.
// Entry fee was already paid. Exit price/fee/slippage are not known yet.
export function markedPositionPnl(trade: Pick<Execution, "quantity" | "fee_entry"> & { side: "buy" | "sell"; entry_price: Numeric }, mark: number): number | null {
  const entry = Number(trade.entry_price), quantity = Number(trade.quantity), fee = Number(trade.fee_entry ?? 0);
  if (!Number.isFinite(mark) || mark <= 0 || !Number.isFinite(entry) || entry <= 0 ||
    !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(fee) || fee < 0) return null;
  const entryCents = Math.round(entry * quantity * 100), markCents = Math.round(mark * quantity * 100);
  if (!Number.isSafeInteger(entryCents) || !Number.isSafeInteger(markCents)) return null;
  return ((markCents - entryCents) * (trade.side === "buy" ? 1 : -1) - Math.round(fee * 100)) / 100;
}

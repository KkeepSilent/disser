-- Recheck the execution quote atomically if it changed after the API preview.
-- Existing trades and retries keep their original settlement.
alter table public.storage_transactions
  add constraint storage_buy_minimum check (
    action <> 'buy' or (price_usd is not null and price_usd * quantity >= 0.01)
  ) not valid;

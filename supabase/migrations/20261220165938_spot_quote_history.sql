create table public.spot_quote_history (
  symbol text not null references public.storage_assets(symbol),
  quoted_at timestamptz not null,
  price_usd numeric not null check (price_usd > 0),
  primary key (symbol, quoted_at)
);
alter table public.spot_quote_history enable row level security;
revoke all on public.spot_quote_history from public, anon, authenticated;
grant select,insert,update on public.spot_quote_history to service_role;

create function public.record_spot_quote() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.spot_quote_history values (new.symbol,new.quoted_at,new.price_usd)
  on conflict (symbol,quoted_at) do update set price_usd=excluded.price_usd;
  return new;
end $$;
revoke all on function public.record_spot_quote() from public,anon,authenticated;
grant execute on function public.record_spot_quote() to service_role;
create trigger record_spot_quote after insert or update on public.asset_quotes
for each row execute function public.record_spot_quote();
insert into public.spot_quote_history select symbol,quoted_at,price_usd from public.asset_quotes;
create index storage_spot_journal_idx on public.storage_transactions(user_id,symbol,created_at desc,id desc)
where action in ('buy','sell');

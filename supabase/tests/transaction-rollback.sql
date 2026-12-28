do $$
declare f fixture%rowtype; failed_constraint text; req uuid := gen_random_uuid();
begin
  select * into strict f from fixture;
  -- Rounding up would charge a cent, but the history constraint rejects this
  -- sub-cent notional after both balance updates. Check the actual failure source.
  begin
    perform public.storage_order(f.token,'BTC','buy',0.00001,req);
    raise exception 'Sub-cent order committed';
  exception when check_violation then
    get stacked diagnostics failed_constraint = constraint_name;
    assert failed_constraint='storage_buy_minimum',failed_constraint;
  end;
  assert (select balance=25000 from public.app_users where id=f.a);
  assert not exists (select from public.user_asset_balances where user_id=f.a);
  assert not exists (select from public.storage_transactions where user_id=f.a);
  perform public.storage_order(f.token,'BTC','buy',1,req);
  assert (select balance=24900 from public.app_users where id=f.a);

  -- A delayed update must not overwrite BTC. Seed a separate, genuinely stale mark.
  update public.asset_quotes set price_usd=1,quoted_at=now()-interval '10 minutes' where symbol='BTC';
  assert (select quoted_at=now() and price_usd=100 from public.asset_quotes where symbol='BTC');
  insert into public.asset_quotes(symbol,price_usd,quoted_at,provider)
    values('ETH',100,now()-interval '10 minutes','CoinGecko');
  begin
    perform public.class_practice_order(f.a,f.room,'buy',null,'ETH',1,req);
    raise exception 'Stale classroom quote accepted';
  exception when sqlstate 'P0409' then null;
  end;
  assert not exists (select from public.class_wallets where student_id=f.a);
  assert not exists (select from public.class_positions where student_id=f.a);
  begin
    perform public.storage_order(f.token,'ETH','buy',1,gen_random_uuid());
    raise exception 'Stale storage quote accepted';
  exception when sqlstate 'P0409' then null;
  end;
  assert (select balance=24900 from public.app_users where id=f.a);
  assert not exists (select from public.user_asset_balances where user_id=f.a and symbol='ETH');
  assert (select available=1 from public.user_asset_balances where user_id=f.a);
  assert (select count(*)=1 from public.storage_transactions where user_id=f.a);
end $$;

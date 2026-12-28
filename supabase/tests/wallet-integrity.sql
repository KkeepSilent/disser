do $$
declare f fixture%rowtype; before_cash numeric; earned numeric; cutoff timestamptz;
begin
  select * into strict f from fixture;
  select balance into strict before_cash from public.app_users where id=f.a;
  begin
    perform public.storage_order('invalid','BTC','buy',1,gen_random_uuid());
    raise exception 'Missing session accepted';
  exception when sqlstate 'P0401' then null;
  end;
  perform public.storage_order(f.token,'BTC','buy',3,gen_random_uuid());
  perform public.storage_order(f.token,'BTC','stake',2,gen_random_uuid());
  begin
    perform public.storage_order(f.token,'BTC','sell',2,gen_random_uuid());
    raise exception 'Sold locked assets';
  exception when sqlstate 'P0409' then null;
  end;
  perform public.storage_order(f.token,'BTC','unstake',1,gen_random_uuid());
  perform public.storage_order(f.token,'BTC','sell',2,gen_random_uuid());
  assert (select available=0 and staked=1 from public.user_asset_balances where user_id=f.a and symbol='BTC');
  assert (select count(*)=4 and sum(cash_delta)=-100 from public.storage_transactions where user_id=f.a);
  assert (select balance=before_cash-100 from public.app_users where id=f.a);
  assert not exists (select from public.user_asset_balances where user_id=f.b);
  -- Settle a full UTC day twice, using the same cutoff.
  cutoff := date_trunc('day',now(),'UTC');
  update public.user_asset_balances set accrued_at=cutoff-interval '24 hours' where user_id=f.a;
  perform public.accrue_storage_earn(f.a,'BTC',cutoff);
  select available into strict earned from public.user_asset_balances where user_id=f.a;
  assert earned>0;
  perform public.accrue_storage_earn(f.a,'BTC',cutoff);
  assert (select available=earned from public.user_asset_balances where user_id=f.a);
  assert (select count(*)=1 and sum(quantity)=earned from public.storage_transactions
          where user_id=f.a and action='earn');
  assert (select balance=25000 from public.app_users where id=f.b);
end $$;

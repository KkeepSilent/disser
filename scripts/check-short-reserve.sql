begin;
do $$
declare
  token text := encode(extensions.gen_random_bytes(32),'hex');
  uid uuid;
  trade uuid;
  wallet jsonb;
begin
  uid := (public.create_app_user('qa_margin_'||substr(token,1,12),'Qa-fixture-307!',1000,'user')->>'id')::uuid;
  insert into public.app_sessions(user_id,token_hash,expires_at) values(uid,token,now()+interval '1 hour');
  insert into public.asset_quotes(symbol,price_usd,quoted_at,provider) values('LTC',100,now(),'CoinGecko')
  on conflict(symbol) do update set price_usd=100,quoted_at=now();
  insert into public.trades(user_id,asset_symbol,side,entry_price,quantity) values(uid,'BTC','sell',100,5) returning id into trade;
  update public.app_users set balance=balance+500 where id=uid;
  wallet := public.storage_state(token);
  if (wallet->>'short_reserve')::numeric <> 1000 then raise exception 'incorrect short reserve'; end if;
  begin
    perform public.storage_order(token,'LTC','buy',6,gen_random_uuid());
    raise exception 'reserved USD spent';
  exception when sqlstate 'P0409' then null;
  end;
  perform public.storage_order(token,'LTC','buy',5,gen_random_uuid());
  if exists(select from public.user_asset_balances where user_id=uid and symbol='BTC' and available<>0) then
    raise exception 'practice short credited spot coins';
  end if;
  perform public.close_trade(uid,trade,100);
  if public.practice_short_reserve(uid)<>0 then raise exception 'reserve retained after close'; end if;
end $$;
rollback;

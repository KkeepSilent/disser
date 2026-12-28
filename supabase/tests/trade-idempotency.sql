do $$
declare f fixture%rowtype; req uuid; action_name text; data jsonb; sid uuid; pos uuid; cash numeric; prices jsonb;
begin
  select * into strict f from fixture;
  foreach action_name in array array['buy','stake','unstake','sell'] loop
    req := gen_random_uuid();
    perform public.storage_order(f.token,'BTC',action_name,1,req);
    perform public.storage_order(f.token,'BTC',action_name,1,req);
    assert (select count(*)=1 from public.storage_transactions where request_id=req);
    begin
      perform public.storage_order(f.token,'BTC',action_name,2,req);
      raise exception 'Reused storage key with different quantity';
    exception when sqlstate 'P0409' then null;
    end;
  end loop;
  assert (select count(*)=4 from public.storage_transactions where user_id=f.a);
  assert (select balance=25000 from public.app_users where id=f.a);
  assert (select available=0 and staked=0 from public.user_asset_balances where user_id=f.a);

  req := gen_random_uuid();
  data := public.class_practice_order(f.a,f.room,'buy',null,'BTC',1,req);
  pos := (data#>>'{positions,0,id}')::uuid;
  assert data->>'count'='1' and (data->>'available')::numeric=24900;
  assert data=public.class_practice_order(f.a,f.room,'buy',null,'BTC',1,req);
  begin
    perform public.class_practice_order(f.a,f.room,'sell',null,'BTC',1,req);
    raise exception 'Reused classroom key for a different side';
  exception when sqlstate 'P0409' then null;
  end;
  update public.asset_quotes set price_usd=110 where symbol='BTC';
  data := public.class_practice_order(f.a,f.room,'close',pos,null,null,null);
  assert (data->>'available')::numeric=25010 and (data#>>'{positions,0,realized_pnl}')::numeric=10;
  assert data=public.class_practice_order(f.a,f.room,'close',pos,null,null,null);
  assert data=public.class_practice_order(f.a,f.room,'buy',null,'BTC',1,req);

  -- Use the service RPC for opening and retrying. It owns the private receipt table.
  select jsonb_agg(100) into prices from generate_series(1,1800);
  data := public.get_authenticated_live_state(f.token,'uptrend-basics',prices,prices);
  sid := (data->>'session_id')::uuid;
  assert sid is not null,data::text;
  req := gen_random_uuid();
  data := public.open_learning_trade(f.token,'uptrend-basics','buy',sid,'BTC',1,null,100,null,null,'',req);
  pos := (data#>>'{trade,id}')::uuid;
  assert pos is not null and data->>'replayed'='false',data::text;
  select balance into strict cash from public.app_users where id=f.a;
  data := public.open_learning_trade(f.token,'uptrend-basics','buy',sid,'BTC',1,null,100,null,null,'',req);
  assert data->>'replayed'='true' and data->>'trade_id'=pos::text;
  assert (select balance=cash from public.app_users where id=f.a);
  assert (select count(*)=1 from public.trades where session_id=sid);
  begin
    perform public.close_trade(f.b,pos,100);
    raise exception 'Closed another user position';
  exception when sqlstate 'P0002' then null;
  end;
  data := public.get_authenticated_live_state(f.token,'uptrend-basics',p_action=>'close',p_session_id=>sid,p_trade_id=>pos);
  assert data#>>'{trade,status}'='closed',data::text;
  select balance into strict cash from public.app_users where id=f.a;
  assert cash=25000+(select realized_pnl from public.trades where id=pos);
  data := public.get_authenticated_live_state(f.token,'uptrend-basics',p_action=>'close',p_session_id=>sid,p_trade_id=>pos);
  assert data#>>'{trade,status}'='closed' and data#>>'{trade,id}'=pos::text,data::text;
  assert (select balance=cash from public.app_users where id=f.a);
end $$;

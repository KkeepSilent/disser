-- Disposable development database only. All fixture writes roll back.
begin;
do $$
declare user_a uuid:=gen_random_uuid(); user_b uuid:=gen_random_uuid(); session_a uuid; session_b uuid;
  request uuid:=gen_random_uuid(); failed_request uuid:=gen_random_uuid(); first_result jsonb; replay jsonb; other_result jsonb;
  long_trade uuid; short_trade uuid; before_balance numeric; after_balance numeric;
  prices_long jsonb; prices_short jsonb; volumes jsonb; r jsonb;
begin
  if has_table_privilege('anon','public.scenario_order_requests','SELECT') or has_table_privilege('authenticated','public.scenario_order_requests','SELECT')
    or has_function_privilege('anon','public.open_learning_trade(text,text,text,uuid,text,numeric,numeric,numeric,text,uuid,text,uuid)','EXECUTE') then
    raise exception 'receipt permissions are not private';
  end if;
  insert into public.app_users(id,username,password_hash,balance) values
    (user_a,'safety_'||substr(user_a::text,1,8),'placeholder',25000),
    (user_b,'safety_'||substr(user_b::text,1,8),'placeholder',25000);
  insert into public.app_sessions(user_id,token_hash,expires_at) values
    (user_a,replace(user_a::text,'-','')||replace(user_a::text,'-',''),clock_timestamp()+interval '1 day'),
    (user_b,replace(user_b::text,'-','')||replace(user_b::text,'-',''),clock_timestamp()+interval '1 day');
  select jsonb_agg(case when i>=1 then 90 else 100 end order by i),
    jsonb_agg(case when i=1799 then 110 else 100 end order by i),
    jsonb_agg(100 order by i) into prices_long,prices_short,volumes from generate_series(0,1799) i;
  r:=public.get_learning_live_state(replace(user_a::text,'-','')||replace(user_a::text,'-',''),'uptrend-basics',prices_long,volumes);
  session_a:=(r->>'session_id')::uuid;
  r:=public.get_learning_live_state(replace(user_b::text,'-','')||replace(user_b::text,'-',''),'uptrend-basics',prices_short,volumes);
  session_b:=(r->>'session_id')::uuid;
  if session_a is null or session_b is null then raise exception 'failed to initialize fixtures: %',r; end if;
  update public.simulation_sessions set path_paused_at=path_started_at where id in (session_a,session_b);

  -- Invalid quote leaves no receipt and no debit.
  select balance into before_balance from public.app_users where id=user_a;
  r:=public.open_learning_trade(replace(user_a::text,'-','')||replace(user_a::text,'-',''),'uptrend-basics','buy',session_a,'BTC',1,95,50,null,null,'',failed_request);
  if not (r ? 'api_error') or exists(select 1 from public.scenario_order_requests where user_id=user_a and request_id=failed_request)
    or (select balance from public.app_users where id=user_a)<>before_balance then raise exception 'failed order was not atomic'; end if;

  first_result:=public.open_learning_trade(replace(user_a::text,'-','')||replace(user_a::text,'-',''),'uptrend-basics','buy',session_a,'BTC',1,95,100,null,null,'',request);
  long_trade:=(first_result->>'trade_id')::uuid;
  if long_trade is null or first_result->>'replayed'<>'false' then raise exception 'first order failed: %',first_result; end if;
  select balance into after_balance from public.app_users where id=user_a;
  if after_balance>=before_balance then raise exception 'buy did not debit'; end if;
  replay:=public.open_learning_trade(replace(user_a::text,'-','')||replace(user_a::text,'-',''),'uptrend-basics','buy',session_a,'BTC',1,95,100,null,null,'',request);
  if replay->>'replayed'<>'true' or (replay->>'trade_id')::uuid<>long_trade
    or (select count(*) from public.trades where user_id=user_a)<>1 or
    (select balance from public.app_users where id=user_a)<>after_balance then raise exception 'replay duplicated execution: %',replay; end if;
  begin
    perform public.open_learning_trade(replace(user_a::text,'-','')||replace(user_a::text,'-',''),'uptrend-basics','buy',session_a,'BTC',2,95,100,null,null,'',request);
    raise exception 'changed payload accepted';
  exception when sqlstate 'P0409' then null;
  end;

  -- Same ID in another account is independent; it cannot resolve the first trade.
  other_result:=public.open_learning_trade(replace(user_b::text,'-','')||replace(user_b::text,'-',''),'uptrend-basics','sell',session_b,'BTC',1,105,100,null,null,'',request);
  short_trade:=(other_result->>'trade_id')::uuid;
  if short_trade is null or short_trade=long_trade then raise exception 'account-scoped request failed: %',other_result; end if;

  -- Gaps: long stop 95 against tick 90; short stop 105 against final tick 110.
  update public.simulation_sessions set path_paused_at=path_started_at+interval '1 second' where id=session_a;
  perform public.process_live_session(user_a,session_a,clock_timestamp());
  if not exists(select 1 from public.trades where id=long_trade and status='closed' and quoted_exit_price=90 and exit_price<90 and fee_exit>0)
    then raise exception 'long gap did not use crossing quote and costs'; end if;
  update public.simulation_sessions set path_paused_at=path_started_at+interval '1799 seconds' where id=session_b;
  perform public.process_live_session(user_b,session_b,clock_timestamp());
  if not exists(select 1 from public.trades where id=short_trade and status='closed' and quoted_exit_price=110 and exit_price>110 and fee_exit>0)
    then raise exception 'short final-tick gap did not use crossing quote and costs'; end if;

  -- A lost-response retry is still accepted after the market moves and the
  -- original session becomes inactive. It does not reopen a closed position.
  update public.simulation_sessions set status='closed' where id=session_a;
  replay:=public.open_learning_trade(replace(user_a::text,'-','')||replace(user_a::text,'-',''),'uptrend-basics','buy',session_a,'BTC',1,95,100,null,null,'',request);
  if replay->>'replayed'<>'true' or replay#>>'{trade,status}'<>'closed' or (select count(*) from public.trades where user_id=user_a)<>1
    then raise exception 'stale-session replay failed: %',replay; end if;
  raise notice 'PASS: idempotent scenarios, mismatch, scoped keys, failed atomicity, gap costs, final tick and stale-session receipt';
end $$;
rollback;

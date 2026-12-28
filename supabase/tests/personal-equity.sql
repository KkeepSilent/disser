-- Disposable development database only; all fixture changes roll back.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); sa uuid; sb uuid;
  token text:=md5(random()::text)||md5(random()::text); name_a text:='equity_a_'||substr(a::text,1,8);
  name_b text:='equity_b_'||substr(b::text,1,8); r jsonb; fixture_prices jsonb; fixture_volumes jsonb;
  org uuid; room uuid; sa_short uuid;
begin
  if has_function_privilege('anon','app_private.personal_equity(uuid)','EXECUTE') or
     has_function_privilege('authenticated','app_private.personal_equity(uuid)','EXECUTE') or
     not has_function_privilege('service_role','app_private.personal_equity(uuid)','EXECUTE') or
     has_function_privilege('anon','public.get_equity_leaderboard(text,integer)','EXECUTE') or
     has_function_privilege('authenticated','public.get_equity_leaderboard(text,integer)','EXECUTE') or
     not has_function_privilege('service_role','public.get_equity_leaderboard(text,integer)','EXECUTE') then raise exception 'equity helper ACL incorrect'; end if;
  insert into public.app_users(id,username,password_hash,balance) values(a,name_a,'fixture',1000000),(b,name_b,'fixture',1000000);
  insert into public.app_sessions(user_id,token_hash,expires_at) values(a,token,now()+interval '1 day');
  select jsonb_agg(case i when 0 then 100 when 1 then 110 else 999 end order by i),jsonb_agg(100 order by i)
    into fixture_prices,fixture_volumes from generate_series(0,1799) i;
  insert into public.simulation_sessions(user_id,scenario_id,starting_balance,current_balance,market_source,price_path,volume_path,path_started_at,path_paused_at,last_processed_tick)
    values(a,'uptrend-basics',1000000,1000000,'random',fixture_prices,fixture_volumes,now()-interval '2 seconds',now(),1) returning id into sa;
  insert into public.simulation_sessions(user_id,scenario_id,starting_balance,current_balance,market_source,price_path,volume_path,path_started_at,path_paused_at,last_processed_tick)
    values(b,'uptrend-basics',1000000,1000000,'random',fixture_prices,fixture_volumes,now()-interval '2 seconds',now(),0) returning id into sb;
  insert into public.simulation_sessions(user_id,scenario_id,starting_balance,current_balance,market_source,price_path,volume_path,path_started_at,path_paused_at,last_processed_tick)
    values(a,'false-breakout',1000000,1000000,'random',jsonb_set(fixture_prices,'{1}','90'::jsonb),fixture_volumes,now()-interval '2 seconds',now(),1) returning id into sa_short;
  -- Alice: buy 2 at 100, fees 0.20; short 1 at 100, fee 0.10.
  insert into public.trades(user_id,session_id,scenario_id,asset_symbol,side,entry_price,quantity,fee_entry) values
    (a,sa,'uptrend-basics','BTC','buy',100,2,0.20),(a,sa_short,'false-breakout','BTC','sell',100,1,0.10);
  update public.app_users set balance=balance-100.30 where id=a;
  -- Bob: short proceeds inflate cash but leave equity unchanged, less entry cost.
  insert into public.trades(user_id,session_id,scenario_id,asset_symbol,side,entry_price,quantity,fee_entry)
    values(b,sb,'uptrend-basics','BTC','sell',100,5,0.50);
  update public.app_users set balance=balance+499.50 where id=b;
  -- Buy spot and put some in Earn: both components are held exactly once.
  insert into public.asset_quotes(symbol,price_usd,quoted_at,provider) values('LTC',100,now(),'CoinGecko')
    on conflict(symbol) do update set price_usd=100,quoted_at=excluded.quoted_at;
  insert into public.user_asset_balances(user_id,symbol,available,staked) values(a,'LTC',1,2);
  update public.app_users set balance=balance-300 where id=a;
  if app_private.personal_equity(a) is distinct from 1000029.70::numeric then raise exception 'Alice marked equity wrong: %',app_private.personal_equity(a); end if;
  if app_private.personal_equity(b) is distinct from 999999.50::numeric then raise exception 'Bob short valuation wrong'; end if;
  r:=public.storage_state(token);
  if (r->>'equity')::numeric is distinct from 1000029.70::numeric or (r->>'short_reserve')::numeric is distinct from 200::numeric then raise exception 'storage equity/reserve mismatch: %',r; end if;
  -- Ranking cannot be inflated by short proceeds. Compare only fixture rows.
  r:=public.get_equity_leaderboard(token,1);
  if (select (x->>'rank')::integer from jsonb_array_elements(r->'leaders') x where x->>'username'=name_a)
     >= (select (x->>'rank')::integer from jsonb_array_elements(r->'leaders') x where x->>'username'=name_b)
     or not exists(select 1 from jsonb_array_elements(r->'leaders') x where x->>'username'=name_a and (x->>'equity')::numeric=1000029.70 and not (x ? 'balance'))
     or not exists(select 1 from jsonb_array_elements(r->'leaders') x where x->>'username'=name_b and (x->>'equity')::numeric=999999.50)
  then raise exception 'ranking does not reflect equity: %',r; end if;
  insert into public.teaching_organizations(name,seats) values('Equity fixture',2) returning id into org;
  insert into public.organization_teachers values(org,b);
  insert into public.teaching_classes(organization_id,teacher_id,name) values(org,b,'Equity fixture') returning id into room;
  insert into public.class_members values(room,a,now());
  insert into public.class_wallets(class_id,student_id,available) values(room,a,450);
  insert into public.class_positions(class_id,student_id,request_id,asset_symbol,side,quantity,entry_price,collateral)
    values(room,a,gen_random_uuid(),'BTC','sell',1,100,100);
  if app_private.personal_equity(a) is distinct from 1000029.70::numeric then raise exception 'class wallet/position leaked'; end if;
  -- Empty balances and missing prices for unrelated assets do not block valuation.
  insert into public.user_asset_balances(user_id,symbol) values(a,'SOL');
  if app_private.personal_equity(a) is distinct from 1000029.70::numeric then raise exception 'zero holding blocked valuation'; end if;
  update public.user_asset_balances set available=1 where user_id=a and symbol='SOL';
  delete from public.asset_quotes where symbol='SOL';
  if app_private.personal_equity(a) is not null then raise exception 'missing price produced a value'; end if;
  update public.user_asset_balances set available=0 where user_id=a and symbol='SOL';
  -- A stale mark must never masquerade as zero or a complete ranking.
  delete from public.asset_quotes where symbol='LTC';
  insert into public.asset_quotes(symbol,price_usd,quoted_at,provider) values('LTC',100,now()-interval '7 minutes','CoinGecko');
  if app_private.personal_equity(a) is not null or (public.storage_state(token)->>'equity') is not null then raise exception 'stale spot quote did not invalidate valuation'; end if;
  r:=public.get_equity_leaderboard(token,1);
  if not exists(select 1 from jsonb_array_elements(r->'leaders') x where x->>'username'=name_a and x->>'rank' is null and x->>'equity' is null) then raise exception 'unknown valuation ranked'; end if;
  -- No liquidation policy: a deeply underwater short can yield negative equity, not zero.
  update public.simulation_sessions set price_path=jsonb_set(price_path,'{0}','300000'::jsonb) where id=sb;
  if app_private.personal_equity(b) is distinct from -499500.50::numeric then raise exception 'negative equity was clipped'; end if;
  -- Test missing scenario mark independent of spot.
  update public.simulation_sessions set price_path=null where id=sb;
  if app_private.personal_equity(b) is not null then raise exception 'missing scenario mark produced equity'; end if;
  raise notice 'PASS: long/short, entry fees, no double count, last processed mark, wallet and class isolation, unknown quotes and ranking ACL';
end $$;
rollback;

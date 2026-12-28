begin;
do $$
declare
  name text := 'test_' || substr(md5(random()::text),1,12);
  state jsonb; before_state jsonb; sid uuid; uid uuid; prices jsonb; volumes jsonb; t uuid; after_stop numeric;
begin
  select jsonb_agg(case k when 1 then 105 when 2 then 90 when 3 then 110 else 100 end order by k),
    jsonb_agg(10 order by k) into prices,volumes from generate_series(0,1799) k;
  state := public.get_live_state(name,'uptrend-basics',prices,volumes);
  sid := (state->>'session_id')::uuid;
  select id into uid from public.app_users where username=name;
  update public.simulation_sessions set path_paused_at=path_started_at where id=sid;
  if state ? 'price_path' or state ? 'seed' or jsonb_array_length(state->'candles')<>1 then raise exception 'future data leaked'; end if;
  if (state->>'total_candles')::integer<>120 then raise exception 'incorrect initial candle count'; end if;
  state := public.get_live_state(name,'uptrend-basics',p_action=>'buy',p_session_id=>sid,p_asset=>'BTC',p_quantity=>1,p_stop=>95,p_expected_price=>100);
  t := (state->'trade'->>'id')::uuid;
  update public.simulation_sessions set path_started_at=clock_timestamp()-interval '4 second',path_paused_at=clock_timestamp() where id=sid;
  state := public.get_live_state(name,'uptrend-basics');
  -- The tick jumps from 105 to 90 across the stop at 95. Costs are applied to 90.
  select 25000 + round(exit_price*quantity,2) - round(entry_price*quantity,2) - fee_entry - fee_exit
    into strict after_stop from public.trades
    where id=t and status='closed' and quoted_exit_price=90 and exit_price<90
      and fee_entry>0 and fee_exit>0 and realized_pnl < -10;
  assert (select realized_pnl=after_stop-25000 from public.trades where id=t);
  assert (state->>'current_price')::numeric=100 and (state->>'balance')::numeric=after_stop;
  begin
    perform public.get_live_state(name,'uptrend-basics',p_action=>'buy',p_session_id=>sid,p_asset=>'BTC',p_quantity=>-5,p_expected_price=>100);
    raise exception 'negative quantity accepted';
  exception when raise_exception then
    if sqlerrm='negative quantity accepted' then raise; end if;
  end;
  begin
    perform public.get_live_state(name,'uptrend-basics',p_action=>'buy',p_session_id=>sid,p_asset=>'BTC',p_quantity=>1,p_expected_price=>90);
    raise exception 'stale price accepted';
  exception when serialization_failure then null;
  end;
  state := public.get_live_state(name,'uptrend-basics',p_action=>'sell',p_session_id=>sid,p_asset=>'BTC',p_quantity=>0.01,p_expected_price=>100);
  t := (state->'trade'->>'id')::uuid;
  assert (state->>'balance')::numeric=after_stop+
    (select round(entry_price*quantity,2)-fee_entry from public.trades where id=t), 'sell proceeds incorrect';
  state := public.get_live_state(name,'uptrend-basics',prices,volumes,p_action=>'restart',p_session_id=>sid);
  if (state->>'session_id')::uuid=sid or exists(select 1 from public.trades where id=t and status='open') then raise exception 'restart not atomic'; end if;
  assert (state->>'balance')::numeric=after_stop+
    (select realized_pnl from public.trades where id=t and status='closed'), 'restart balance incorrect';
  sid := (state->>'session_id')::uuid;
  update public.simulation_sessions set path_started_at=clock_timestamp()-interval '34 seconds',path_paused_at=clock_timestamp() where id=sid;
  before_state := public.get_live_state(name,'uptrend-basics');
  state := public.get_live_state(name,'uptrend-basics',p_action=>'speed',p_session_id=>sid,p_candle_ticks=>3);
  if not ((state->'closed_candles') @> (before_state->'closed_candles')) then raise exception 'closed candles changed on speed switch'; end if;
  before_state := state;
  state := public.get_live_state(name,'uptrend-basics');
  if before_state->'current_tick'<>state->'current_tick' then raise exception 'paused market moved'; end if;
  update public.simulation_sessions set path_started_at=clock_timestamp()-interval '2000 seconds',path_paused_at=null where id=sid;
  state := public.get_live_state(name,'uptrend-basics');
  if state->>'status'<>'completed' or (state->>'current_tick')::integer<>1799 then raise exception 'path end not frozen'; end if;
  if jsonb_array_length(state->'candles')>120 then raise exception 'candle window unbounded'; end if;
  begin
    perform public.get_live_state(name,'uptrend-basics',p_action=>'buy',p_session_id=>sid,p_asset=>'BTC',p_quantity=>1,p_expected_price=>100);
    raise exception 'finished market accepted trade';
  exception when serialization_failure then null;
  end;
  if has_function_privilege('anon','public.get_live_state(text,text,jsonb,jsonb,numeric,text,uuid,integer,text,numeric,numeric,numeric,uuid)','execute') then raise exception 'anon RPC access'; end if;
  state := public.get_live_state(name,'uptrend-basics',prices,volumes,p_action=>'restart',p_session_id=>sid);
  sid := (state->>'session_id')::uuid;
  state := public.get_live_state(name,'uptrend-basics',p_action=>'buy',p_session_id=>sid,p_asset=>'BTC',p_quantity=>1,p_expected_price=>100);
  t := (state->'trade'->>'id')::uuid;
  perform public.reset_demo_account(uid,25000);
  if not exists(select 1 from public.trades where id=t and status='cancelled') then raise exception 'reset left an open trade'; end if;
  begin
    perform public.get_live_state(name,'uptrend-basics',p_session_id=>sid);
    raise exception 'reset did not request initialization';
  exception when no_data_found then null;
  end;
  state := public.get_live_state(name,'uptrend-basics',prices,volumes);
  if (state->>'session_id')::uuid=sid or (state->>'balance')::numeric<>25000 then raise exception 'reset recovery failed'; end if;
  if jsonb_array_length(state->'trades')<>0 or (state->>'current_tick')::integer<>0 then raise exception 'old state survived reset'; end if;
end $$;
rollback;
select 'catch-up, stop fill, sell proceeds, stale-price guard, validation, restart, pause, speed, end, window, RPC permissions and reset recovery passed' as checks;

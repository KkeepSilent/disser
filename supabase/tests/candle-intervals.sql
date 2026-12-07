begin;
do $$
declare
  name text := 'test_' || substr(md5(random()::text),1,12);
  prices jsonb; volumes jsonb; state jsonb; before_state jsonb; sid uuid; seconds integer; candle jsonb;
begin
  select jsonb_agg(100+k order by k),jsonb_agg(10 order by k) into prices,volumes from generate_series(0,1799) k;
  state := public.get_live_state(name,'uptrend-basics',prices,volumes);
  sid := (state->>'session_id')::uuid;
  update public.simulation_sessions set path_started_at=clock_timestamp()-interval '34 seconds',path_paused_at=clock_timestamp() where id=sid;
  foreach seconds in array array[1,3,5,15] loop
    before_state := public.get_live_state(name,'uptrend-basics');
    state := public.get_live_state(name,'uptrend-basics',p_action=>'speed',p_session_id=>sid,p_candle_ticks=>seconds);
    if not ((state->'closed_candles') @> (before_state->'closed_candles')) then raise exception 'Closed candles changed on interval %',seconds; end if;
    for candle in select value from jsonb_array_elements(state->'candles') loop
      if (candle->>'tick')::integer>0 and (candle->>'close')::numeric <= (candle->>'open')::numeric then raise exception 'Candle lost its body at interval %: %',seconds,candle; end if;
      if (candle->>'high')::numeric < greatest((candle->>'open')::numeric,(candle->>'close')::numeric)
        or (candle->>'low')::numeric > least((candle->>'open')::numeric,(candle->>'close')::numeric) then raise exception 'OHLC envelope invalid'; end if;
    end loop;
    if (select sum((value->>'volume')::numeric) from jsonb_array_elements(state->'candles')) <> 350 then raise exception 'Volume counted more than once'; end if;
    if (state->>'current_price')::numeric<>134 then raise exception 'Future price leaked'; end if;
  end loop;
end $$;
rollback;
select '1/3/5/15 second bodies, OHLC envelope, volume, history and future-data checks passed' as checks;

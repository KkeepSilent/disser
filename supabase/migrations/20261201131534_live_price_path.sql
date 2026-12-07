alter table public.simulation_sessions
  add column if not exists price_path jsonb,
  add column if not exists volume_path jsonb,
  add column if not exists candle_ticks integer not null default 15 check (candle_ticks in (1, 3, 15)),
  add column if not exists path_started_at timestamptz,
  add column if not exists path_paused_at timestamptz,
  add column if not exists path_paused_seconds numeric not null default 0 check (path_paused_seconds >= 0),
  add column if not exists last_processed_tick integer not null default 0,
  add column if not exists candle_segments jsonb not null default '[{"start_tick":0,"start_index":0,"candle_ticks":15}]';
alter table public.simulation_sessions drop constraint if exists simulation_sessions_status_check;
alter table public.simulation_sessions drop constraint if exists simulation_sessions_status_values_check;
alter table public.simulation_sessions add constraint simulation_sessions_status_check check (status in ('active', 'closed', 'completed'));
alter table public.simulation_sessions drop constraint if exists simulation_sessions_market_source_check;
alter table public.simulation_sessions add constraint simulation_sessions_market_source_check check (market_source in ('binance', 'fallback', 'random'));

do $$
declare s record; t record; price numeric;
begin
  for s in select * from public.simulation_sessions where status = 'active' and price_path is null order by user_id, id loop
    price := (s.candles -> -1 ->> 'close')::numeric;
    for t in select * from public.trades where session_id = s.id and status = 'open' order by side, id loop
      if price is null then raise exception 'Legacy session has no exit price'; end if;
      perform public.close_trade(s.user_id, t.id, price);
    end loop;
    update public.simulation_sessions set status = 'completed', updated_at = now() where id = s.id;
  end loop;
end $$;

create or replace function public.live_tick(p_session public.simulation_sessions, p_now timestamptz)
returns integer language sql stable set search_path = '' as $$
  select greatest(0, least(jsonb_array_length(p_session.price_path) - 1,
    floor(extract(epoch from (coalesce(p_session.path_paused_at, p_now) - p_session.path_started_at))
      - p_session.path_paused_seconds)::integer));
$$;

create or replace function public.process_live_session(p_user_id uuid, p_session_id uuid, p_now timestamptz)
returns public.simulation_sessions language plpgsql security definer set search_path = '' as $$
declare s public.simulation_sessions%rowtype; t record; k integer; tick integer; price numeric; previous numeric;
begin
  perform 1 from public.app_users where id = p_user_id for update;
  select * into s from public.simulation_sessions where id = p_session_id and user_id = p_user_id and price_path is not null for update;
  if not found then raise exception 'Сеанс не найден.' using errcode = 'P0002'; end if;
  tick := public.live_tick(s, p_now);
  for k in (s.last_processed_tick + 1)..tick loop
    price := (s.price_path ->> k)::numeric;
    previous := (s.price_path ->> greatest(0, k - 1))::numeric;
    for t in select * from public.trades where session_id = s.id and status = 'open' and stop_loss is not null
      and ((side = 'buy' and price <= stop_loss) or (side = 'sell' and price >= stop_loss)) order by created_at, id loop
      perform public.close_trade(p_user_id, t.id,
        case when t.side = 'buy' then least(previous, t.stop_loss) else greatest(previous, t.stop_loss) end);
    end loop;
  end loop;
  update public.simulation_sessions set last_processed_tick = tick, updated_at = p_now where id = s.id returning * into s;
  return s;
end $$;

create or replace function public.get_live_state(
  p_username text, p_scenario_id text,
  p_prices jsonb default null, p_volumes jsonb default null, p_initial_balance numeric default 25000,
  p_action text default 'get', p_session_id uuid default null, p_candle_ticks integer default null,
  p_asset text default null, p_quantity numeric default null, p_stop numeric default null,
  p_expected_price numeric default null, p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.app_users%rowtype; s public.simulation_sessions%rowtype; t public.trades%rowtype;
  v_now timestamptz := clock_timestamp(); tick integer; price numeric; balance numeric; cash numeric; risk numeric;
  segment jsonb; segments jsonb; start_tick integer; start_index integer; current_index integer;
  closed jsonb; forming jsonb; all_trades jsonb; result_trade jsonb; changed boolean := false;
begin
  if p_action not in ('get','pause','resume','speed','restart','buy','sell','close') then raise exception 'Неизвестное действие.'; end if;
  if p_scenario_id not in ('uptrend-basics','false-breakout','panic-selloff') then raise exception 'Сценарий не найден.'; end if;
  select * into u from public.app_users where username = p_username for update;
  if not found then
    insert into public.app_users(username,password_hash,balance,role)
    values(p_username, extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),p_initial_balance,'user')
    on conflict (username) do nothing;
    select * into u from public.app_users where username = p_username for update;
  end if;
  v_now := clock_timestamp();
  select * into s from public.simulation_sessions where user_id = u.id and scenario_id = p_scenario_id and status = 'active' for update;
  if found then
    if p_session_id is not null and s.id <> p_session_id and p_action <> 'get' then
      raise exception 'Сеанс изменился. Повторите действие.' using errcode = '40001';
    end if;
    s := public.process_live_session(u.id, s.id, v_now);
    tick := public.live_tick(s,v_now);
    price := (s.price_path ->> tick)::numeric;
    if p_action = 'restart' then
      for t in select * from public.trades where session_id = s.id and status = 'open' order by side, created_at, id loop
        perform public.close_trade(u.id,t.id,price);
      end loop;
      update public.simulation_sessions set status = 'completed', updated_at = v_now where id = s.id;
      s := null;
    end if;
  elsif p_action not in ('get','restart') then
    raise exception 'Сеанс изменился. Обновите экран.' using errcode = '40001';
  end if;
  if s.id is null then
    if p_prices is null or p_volumes is null then raise exception 'Требуется новый путь.' using errcode = 'P0002'; end if;
    if jsonb_typeof(p_prices) <> 'array' or jsonb_array_length(p_prices) <> 1800
      or jsonb_typeof(p_volumes) <> 'array' or jsonb_array_length(p_volumes) <> 1800 then raise exception 'Некорректный путь.'; end if;
    if exists(select 1 from jsonb_array_elements_text(p_prices) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity'))
      or exists(select 1 from jsonb_array_elements_text(p_volumes) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity')) then raise exception 'Некорректные тики.'; end if;
    select a.balance into balance from public.app_users a where id = u.id;
    insert into public.simulation_sessions(user_id,scenario_id,starting_balance,current_balance,market_source,price_path,volume_path,path_started_at)
    values(u.id,p_scenario_id,balance,balance,'random',p_prices,p_volumes,v_now) returning * into s;
    changed := true;
  end if;
  tick := public.live_tick(s,v_now);
  price := (s.price_path ->> tick)::numeric;
  if p_action = 'pause' and s.path_paused_at is null then
    update public.simulation_sessions set path_paused_at = v_now where id = s.id returning * into s;
  elsif p_action = 'resume' and s.path_paused_at is not null then
    update public.simulation_sessions set path_paused_seconds = path_paused_seconds + extract(epoch from (v_now-path_paused_at)),
      path_paused_at = null where id = s.id returning * into s;
  elsif p_action = 'speed' then
    if p_candle_ticks is null or p_candle_ticks not in (1,3,15) then raise exception 'Выберите 1, 3 или 15 секунд.'; end if;
    select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
    start_tick := (segment->>'start_tick')::integer + ((tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer)*(segment->>'candle_ticks')::integer;
    start_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
    select coalesce(jsonb_agg(x order by (x->>'start_tick')::integer),'[]') into segments from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer < start_tick;
    segments := segments || jsonb_build_array(jsonb_build_object('start_tick',start_tick,'start_index',start_index,'candle_ticks',p_candle_ticks));
    update public.simulation_sessions set candle_ticks = p_candle_ticks, candle_segments = segments where id = s.id returning * into s;
  elsif p_action in ('buy','sell') then
    if tick >= jsonb_array_length(s.price_path)-1 then raise exception 'Сеанс завершён.' using errcode = '40001'; end if;
    if p_expected_price is null or p_expected_price <= 0 or p_expected_price::text in ('NaN','Infinity','-Infinity')
      or abs(price-p_expected_price)/price > 0.005 then raise exception 'Цена изменилась, повторите.' using errcode = '40001'; end if;
    if p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity < 0.01 or p_quantity > 1000000000 then raise exception 'Размер позиции должен быть не меньше 0.01.'; end if;
    if p_stop is not null and (p_stop::text in ('NaN','Infinity','-Infinity') or p_stop <= 0
      or (p_action='buy' and p_stop >= price) or (p_action='sell' and p_stop <= price)) then raise exception 'Стоп-лосс должен быть по правильную сторону цены входа.'; end if;
    select a.balance into balance from public.app_users a where id=u.id;
    cash := round(price*p_quantity,2);
    if cash > balance then raise exception 'Недостаточно средств: нужно $%, доступно $%.',cash,balance using errcode = 'P0001'; end if;
    risk := case when balance > 0 then coalesce(abs(price-p_stop)*p_quantity,price*p_quantity)/balance*100 else 0 end;
    insert into public.trades(user_id,session_id,scenario_id,asset_symbol,side,entry_price,quantity,stop_loss,risk_percent,entry_candle_index)
    values(u.id,s.id,p_scenario_id,p_asset,p_action,price,p_quantity,p_stop,risk,tick/s.candle_ticks) returning * into t;
    update public.app_users set balance=balance+case when p_action='buy' then -cash else cash end, updated_at=v_now where id=u.id;
    result_trade := to_jsonb(t);
  elsif p_action = 'close' then
    select * into t from public.trades where id=p_trade_id and user_id=u.id and session_id=s.id;
    if not found then raise exception 'Позиция не найдена.'; end if;
    if t.status='open' then t := public.close_trade(u.id,t.id,price); end if;
    result_trade := to_jsonb(t);
  end if;
  select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
  current_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
  with ticks as (
    select k, (s.price_path->>k)::numeric p,(s.volume_path->>k)::numeric v,
      (seg->>'start_index')::integer+(k-(seg->>'start_tick')::integer)/(seg->>'candle_ticks')::integer idx
    from generate_series(0,tick) k
    cross join lateral (select x seg from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer<=k order by (x->>'start_tick')::integer desc limit 1) z
  ), bars as (
    select idx,min(k) first_tick,(array_agg(p order by k))[1] o,max(p) h,min(p) l,(array_agg(p order by k desc))[1] c,sum(v) volume from ticks group by idx
  ), candles as (
    select idx,jsonb_build_object('time',to_char(s.path_started_at+first_tick*interval '1 second','HH24:MI:SS'),
      'tick',first_tick,'open',o,'high',h,'low',l,'close',c,'volume',volume) candle from bars where idx >= current_index-119
  ) select coalesce(jsonb_agg(candle order by idx) filter(where idx<current_index),'[]'),
      (jsonb_agg(candle order by idx desc)->0) into closed,forming from candles;
  select coalesce(jsonb_agg(to_jsonb(tr) order by tr.created_at desc,tr.id),'[]') into all_trades from public.trades tr
    where tr.user_id=u.id and tr.scenario_id=p_scenario_id and (u.demo_reset_at is null or tr.created_at>u.demo_reset_at);
  select a.balance into balance from public.app_users a where id=u.id;
  update public.simulation_sessions set current_candle_index=current_index,current_balance=balance where id=s.id;
  return jsonb_build_object('session_id',s.id,'scenario_id',p_scenario_id,'candle_index',current_index,
    'current_price',price,'current_tick',tick,'total_ticks',jsonb_array_length(s.price_path),
    'total_candles',current_index+1+ceil((jsonb_array_length(s.price_path)-1-tick)::numeric/s.candle_ticks),
    'closed_candles',closed,'forming_candle',forming,'candles',closed||jsonb_build_array(forming),
    'trades',all_trades,'open_trades',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(all_trades) x where x->>'status'='open'),
    'balance',balance,'market_source','random','snapshot_at',v_now,'paused',s.path_paused_at is not null,
    'candle_ticks',s.candle_ticks,'status',case when tick>=jsonb_array_length(s.price_path)-1 then 'completed' else 'active' end,
    'trade',result_trade,'restarted',changed);
end $$;

revoke all on function public.live_tick(public.simulation_sessions,timestamptz) from public,anon,authenticated;
revoke all on function public.process_live_session(uuid,uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.get_live_state(text,text,jsonb,jsonb,numeric,text,uuid,integer,text,numeric,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.get_live_state(text,text,jsonb,jsonb,numeric,text,uuid,integer,text,numeric,numeric,numeric,uuid) to service_role;

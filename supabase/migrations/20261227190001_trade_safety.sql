-- An order ID identifies one execution for a personal account. Keep the receipt
-- even if the associated position is deleted; retrying old keys must not reopen it.
create table public.scenario_order_requests (
  user_id uuid not null references public.app_users(id) on delete cascade,
  request_id uuid not null,
  payload jsonb not null,
  trade_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(user_id,request_id)
);
alter table public.scenario_order_requests enable row level security;
revoke all on public.scenario_order_requests from public,anon,authenticated;
grant all on public.scenario_order_requests to service_role;

create function public.open_learning_trade(
  p_token_hash text,p_scenario_id text,p_action text,p_session_id uuid,
  p_asset text,p_quantity numeric,p_stop numeric,p_expected_price numeric,
  p_rate_key text,p_lesson_id uuid,p_entry_reason text,p_request_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid; identity jsonb; previous public.scenario_order_requests%rowtype;
  payload jsonb; result jsonb; trade uuid; trade_result jsonb;
begin
  if p_request_id is null or p_session_id is null or p_action is null or p_action not in ('buy','sell') then
    raise exception 'Некорректный идентификатор запроса.' using errcode='22023';
  end if;
  -- Keep the existing rate-limit -> account lock order. A replay is rate-limited too.
  if p_rate_key is not null and not public.take_request_slot('trades:'||p_rate_key,30,60) then
    return jsonb_build_object('api_error','Слишком много запросов. Повторите через минуту.','api_status',429);
  end if;
  select user_id into uid from public.app_sessions where token_hash=p_token_hash and expires_at>clock_timestamp();
  if not found then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  -- Serialize this exact request without taking an account lock ahead of the
  -- existing lesson and authenticated-trade lock order. Hash collisions only serialize
  -- unrelated keys; the exact primary key and payload below determine identity.
  perform pg_advisory_xact_lock(hashtextextended('scenario-order:'||uid::text||':'||p_request_id::text,0));
  payload:=jsonb_build_object('scenario_id',p_scenario_id,'session_id',p_session_id,'action',p_action,'asset',p_asset,
    'quantity',p_quantity,'stop',p_stop,'expected_price',p_expected_price,'lesson_id',p_lesson_id,
    'entry_reason',trim(coalesce(p_entry_reason,'')));
  select * into previous from public.scenario_order_requests where user_id=uid and request_id=p_request_id;
  if found then
    -- Revalidate the native auth account as well when replaying. No market mutation
    -- or stale-price/session check is needed for an already committed receipt.
    identity:=public.get_app_session(p_token_hash,true);
    if identity is null or (identity#>>'{user,id}')::uuid is distinct from uid then
      raise exception 'Требуется вход в систему.' using errcode='P0401';
    end if;
    if previous.payload is distinct from payload then raise exception 'Повторный запрос содержит другие данные.' using errcode='P0409'; end if;
    select to_jsonb(t) into trade_result from public.trades t where t.id=previous.trade_id and t.user_id=uid;
    return jsonb_build_object('replayed',true,'request_id',p_request_id,'trade_id',previous.trade_id,'trade',trade_result,
      'session_renewed',identity->'session_renewed');
  end if;
  -- The existing RPC handles lesson gating, execution, collateral, rewards,
  -- and settlement. The receipt is inserted within the very same transaction.
  result:=public.get_learning_live_state(p_token_hash,p_scenario_id,null,null,p_action,p_session_id,null,
    p_asset,p_quantity,p_stop,p_expected_price,null,null,p_lesson_id,p_entry_reason);
  if result ? 'api_error' then return result; end if;
  trade:=(result#>>'{trade,id}')::uuid;
  if trade is null or not exists(select 1 from public.trades where id=trade and user_id=uid) then
    raise exception 'Не удалось сохранить подтверждение сделки.' using errcode='P0001';
  end if;
  insert into public.scenario_order_requests(user_id,request_id,payload,trade_id) values(uid,p_request_id,payload,trade);
  return result||jsonb_build_object('replayed',false,'request_id',p_request_id,'trade_id',trade);
end $$;
revoke all on function public.open_learning_trade(text,text,text,uuid,text,numeric,numeric,numeric,text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.open_learning_trade(text,text,text,uuid,text,numeric,numeric,numeric,text,uuid,text,uuid) to service_role;

-- Stop-market triggers at the first available simulated quote that crosses the stop,
-- rather than granting the possibly unavailable stop price. close_trade still
-- applies its existing spread, slippage and fee rules to the crossing quote.
create or replace function public.process_live_session(p_user_id uuid, p_session_id uuid, p_now timestamptz)
returns public.simulation_sessions language plpgsql security definer set search_path = '' as $$
declare s public.simulation_sessions%rowtype; t record; k integer; tick integer; price numeric;
begin
  perform 1 from public.app_users where id = p_user_id for update;
  select * into s from public.simulation_sessions where id = p_session_id and user_id = p_user_id and price_path is not null for update;
  if not found then raise exception 'Сеанс не найден.' using errcode = 'P0002'; end if;
  tick := public.live_tick(s, p_now);
  for k in (s.last_processed_tick + 1)..tick loop
    price := (s.price_path ->> k)::numeric;
    for t in select * from public.trades where session_id = s.id and user_id=p_user_id and status = 'open' and stop_loss is not null
      and ((side = 'buy' and price <= stop_loss) or (side = 'sell' and price >= stop_loss)) order by created_at, id loop
      perform public.close_trade(p_user_id, t.id,price);
    end loop;
  end loop;
  update public.simulation_sessions set last_processed_tick = tick, updated_at = p_now where id = s.id returning * into s;
  return s;
end $$;

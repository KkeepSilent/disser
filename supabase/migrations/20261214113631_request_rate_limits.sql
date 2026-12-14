create table public.request_rate_limits (
  key_hash text primary key,
  window_started_at timestamptz not null,
  hits integer not null check (hits > 0)
);
alter table public.request_rate_limits enable row level security;
revoke all on public.request_rate_limits from public,anon,authenticated;
grant all on public.request_rate_limits to service_role;
create function public.take_request_slot(p_key text,p_limit integer,p_seconds integer default 60)
returns boolean language plpgsql security invoker set search_path='' as $$
declare hits integer;
begin
  if p_limit not between 1 and 1000 or p_seconds not between 1 and 3600 or length(p_key)>128 then raise exception 'invalid rate limit'; end if;
  delete from public.request_rate_limits where window_started_at < now()-interval '1 day';
  insert into public.request_rate_limits as limits(key_hash,window_started_at,hits)
  values(p_key,clock_timestamp(),1)
  on conflict(key_hash) do update set
    hits=case when limits.window_started_at <= clock_timestamp()-make_interval(secs=>p_seconds) then 1 else limits.hits+1 end,
    window_started_at=case when limits.window_started_at <= clock_timestamp()-make_interval(secs=>p_seconds) then clock_timestamp() else limits.window_started_at end
  returning limits.hits into hits;
  return hits<=p_limit;
end $$;
revoke all on function public.take_request_slot(text,integer,integer) from public,anon,authenticated;
grant execute on function public.take_request_slot(text,integer,integer) to service_role;
alter function public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid) rename to get_authenticated_live_state_core;
create function public.get_authenticated_live_state(
  p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null,
  p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null,
  p_asset text default null,p_quantity numeric default null,p_stop numeric default null,
  p_expected_price numeric default null,p_trade_id uuid default null,p_rate_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if p_rate_key is not null and not public.take_request_slot('trades:'||p_rate_key,30,60) then
    return jsonb_build_object('api_error','Слишком много запросов. Повторите через минуту.','api_status',429);
  end if;
  begin
    result:=public.get_authenticated_live_state_core(p_token_hash,p_scenario_id,p_prices,p_volumes,p_action,p_session_id,p_candle_ticks,p_asset,p_quantity,p_stop,p_expected_price,p_trade_id);
    return result;
  exception when others then
    return jsonb_build_object('api_error',sqlerrm,'api_code',sqlstate,'api_status',case when sqlstate='P0401' then 401 when sqlstate in ('P0409','40001','P0002') then 409 else 400 end);
  end;
end $$;
revoke all on function public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text) from public,anon,authenticated;
grant execute on function public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text) to service_role;

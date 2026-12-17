create table public.user_preferences (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  currency text not null default 'USD' check(currency in ('USD','EUR','CNY')),
  theme text not null default 'light' check(theme in ('light','dark')),
  date_range text not null default '7D' check(date_range in ('1D','7D','30D','1M')),
  refresh_interval text not null default '1s' check(refresh_interval in ('1s','5s','15s'))
);
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from public,anon,authenticated;
grant all on public.user_preferences to service_role;

create function public.account_preferences(p_token_hash text,p_values jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity->'user' is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  if p_values is not null then
    if jsonb_typeof(p_values)<>'object' or (p_values-'currency'-'theme'-'date_range'-'refresh_interval')<>'{}'::jsonb
      or not (p_values ?& array['currency','theme','date_range','refresh_interval'])
      or p_values->>'currency' is null or p_values->>'currency' not in ('USD','EUR','CNY')
      or p_values->>'theme' is null or p_values->>'theme' not in ('light','dark')
      or p_values->>'date_range' is null or p_values->>'date_range' not in ('1D','7D','30D','1M')
      or p_values->>'refresh_interval' is null or p_values->>'refresh_interval' not in ('1s','5s','15s') then raise exception 'Проверьте настройки аккаунта.' using errcode='22023'; end if;
    insert into public.user_preferences(user_id,currency,theme,date_range,refresh_interval)
    values(uid,p_values->>'currency',p_values->>'theme',p_values->>'date_range',p_values->>'refresh_interval')
    on conflict(user_id) do update set currency=excluded.currency,theme=excluded.theme,date_range=excluded.date_range,refresh_interval=excluded.refresh_interval;
  else insert into public.user_preferences(user_id) values(uid) on conflict do nothing; end if;
  select to_jsonb(p)-'user_id' into result from public.user_preferences p where user_id=uid;
  return result;
end $$;

create or replace function public.get_account_dashboard(p_token_hash text,p_days integer default 7)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity->'user' is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_days not between 1 and 31 or p_days is null then raise exception 'Некорректный диапазон.' using errcode='22023'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  perform public.refresh_account_stats(uid);
  select jsonb_build_object('user',jsonb_build_object('id',u.id,'username',u.username,'role',u.role,'balance',u.balance),'stats',to_jsonb(s)-'user_id',
    'streak',coalesce((select to_jsonb(st)-'user_id' from public.user_streak st where st.user_id=uid),'{"current_streak":0,"best_streak":0,"last_active_date":null}'::jsonb),
    'achievements',coalesce((select jsonb_agg(to_jsonb(a)-'user_id' order by a.unlocked_at) from public.user_achievements a where a.user_id=uid),'[]'::jsonb),
    'daily_rewards',coalesce((select jsonb_agg(to_jsonb(r)-'user_id' order by r.day_number) from public.user_daily_rewards r where r.user_id=uid),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.day) from (
      select day::date::text as day,coalesce(sum(t.realized_pnl),0) as pnl,count(t.id) as trades
      from generate_series((now() at time zone 'UTC')::date-(p_days-1),(now() at time zone 'UTC')::date,interval '1 day') day
      left join public.trades t on t.user_id=uid and t.status='closed' and (t.closed_at at time zone 'UTC')::date=day::date group by day
    ) h),'[]'::jsonb)) into result from public.user_stats s join public.app_users u on u.id=s.user_id where s.user_id=uid;
  return result;
end $$;
revoke all on function public.account_preferences(text,jsonb) from public,anon,authenticated;
grant execute on function public.account_preferences(text,jsonb) to service_role;

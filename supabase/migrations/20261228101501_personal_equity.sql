-- Mark-to-market snapshot, not available cash or a liquidation engine.
-- Last processed simulator ticks avoid exposing future ticks or marking positions
-- through a stop that has not yet been settled. Spot marks must be fresh.
create index trades_open_user_equity_idx on public.trades(user_id) where status='open';

create function app_private.personal_equity(p_user uuid)
returns numeric language sql stable security invoker set search_path='' as $$
  select case when spot.missing or practice.missing then null
    else round(u.balance + spot.value + practice.value,2) end
  from public.app_users u
  cross join lateral (
    select coalesce(bool_or(q.price_usd is null or q.quoted_at is null
      or q.quoted_at <= now()-interval '6 minutes' or q.quoted_at > now()+interval '30 seconds'),false) missing,
      coalesce(sum((h.available+h.staked)*q.price_usd),0) value
    from public.user_asset_balances h left join public.asset_quotes q on q.symbol=h.symbol
    where h.user_id=u.id and h.available+h.staked>0
  ) spot
  cross join lateral (
    select coalesce(bool_or(mark.price is null or mark.price<=0 or mark.price::text in ('NaN','Infinity','-Infinity')),false) missing,
      coalesce(sum(round(mark.price*t.quantity,2)*case when t.side='buy' then 1 else -1 end),0) value
    from public.trades t
    left join public.simulation_sessions s on s.id=t.session_id and s.user_id=t.user_id
    cross join lateral (select (s.price_path->>s.last_processed_tick)::numeric price) mark
    where t.user_id=u.id and t.status='open'
  ) practice
  where u.id=p_user
$$;
revoke all on function app_private.personal_equity(uuid) from public,anon,authenticated;
grant execute on function app_private.personal_equity(uuid) to service_role;

create or replace function public.storage_state(p_token_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 select jsonb_build_object('balance',(select balance from public.app_users where id=uid),'short_reserve',public.practice_short_reserve(uid),
 'equity',app_private.personal_equity(uid),'assets',jsonb_agg(jsonb_build_object(
 'symbol',a.symbol,'apr',a.apr,'price_usd',q.price_usd,'quoted_at',q.quoted_at,'available',coalesce(h.available,0),'staked',coalesce(h.staked,0)) order by a.symbol),
 'quotes_available',bool_and(coalesce(q.quoted_at>now()-interval '6 minutes' and q.quoted_at<=now()+interval '30 seconds',false))) into result
 from public.storage_assets a left join public.asset_quotes q on q.symbol=a.symbol left join public.user_asset_balances h on h.symbol=a.symbol and h.user_id=uid;
 return result;
end $$;

-- Separate RPC keeps the old deployment functional while the migration is installed.
create function public.get_equity_leaderboard(p_token_hash text,p_page integer default 1)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if public.get_app_session(p_token_hash,false) is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_page is null or p_page not between 1 and 10000 then raise exception 'Проверьте параметры списка.' using errcode='22023'; end if;
  with profits as (
    select user_id,coalesce(sum(realized_pnl),0) as total_pnl,max(closed_at) filter(where realized_pnl>0) as last_profitable_trade_at
    from public.trades where status='closed' group by user_id
  ), valuations as materialized (
    select u.id,u.username,app_private.personal_equity(u.id) equity,
      coalesce(p.total_pnl,0) as total_pnl,p.last_profitable_trade_at
    from public.app_users u left join profits p on p.user_id=u.id
    where u.auth_user_id is null or app_private.leaderboard_auth_visible(u.auth_user_id)
  ), ranked as (
    select row_number() over(order by equity desc nulls last,total_pnl desc,last_profitable_trade_at desc nulls last,username,id) as list_order,
      username,equity,total_pnl,last_profitable_trade_at
    from valuations
  ) select jsonb_build_object('leaders',coalesce((select jsonb_agg(to_jsonb(r)-'list_order'||jsonb_build_object('rank',case when r.equity is not null then r.list_order else null end) order by r.list_order)
      from (select * from ranked order by list_order offset (p_page-1)*20 limit 20) r),'[]'::jsonb),
    'total',(select count(*) from ranked),'page',p_page) into result;
  return result;
end $$;

revoke all on function public.get_equity_leaderboard(text,integer) from public,anon,authenticated;
grant execute on function public.get_equity_leaderboard(text,integer) to service_role;

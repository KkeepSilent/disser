create schema if not exists app_private;
revoke all on schema app_private from public,anon,authenticated;
grant usage on schema app_private to service_role;
create function app_private.leaderboard_auth_visible(p_id uuid)
returns boolean language sql security definer set search_path='' as $$
  select exists(select 1 from auth.users where id=p_id and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<=now()));
$$;
revoke all on function app_private.leaderboard_auth_visible(uuid) from public,anon,authenticated;
grant execute on function app_private.leaderboard_auth_visible(uuid) to service_role;
create or replace function public.get_leaderboard(p_token_hash text,p_page integer default 1)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if public.get_app_session(p_token_hash,false) is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_page is null or p_page not between 1 and 10000 then raise exception 'Проверьте параметры списка.' using errcode='22023'; end if;
  with profits as (
    select user_id,coalesce(sum(realized_pnl),0) as total_pnl,max(closed_at) filter(where realized_pnl>0) as last_profitable_trade_at
    from public.trades where status='closed' group by user_id
  ), ranked as (
    select row_number() over(order by u.balance desc,coalesce(p.total_pnl,0) desc,p.last_profitable_trade_at desc nulls last,u.username,u.id) as rank,
      u.username,u.balance,coalesce(p.total_pnl,0) as total_pnl,p.last_profitable_trade_at
    from public.app_users u left join profits p on p.user_id=u.id
    where u.auth_user_id is null or app_private.leaderboard_auth_visible(u.auth_user_id)
  ) select jsonb_build_object('leaders',coalesce((select jsonb_agg(to_jsonb(r) order by r.rank) from (select * from ranked order by rank offset (p_page-1)*20 limit 20) r),'[]'::jsonb),
    'total',(select count(*) from ranked),'page',p_page) into result;
  return result;
end $$;

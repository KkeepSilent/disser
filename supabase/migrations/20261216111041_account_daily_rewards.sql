create function public.award_account_rewards(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare n integer; added integer;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  select current_streak into n from public.user_streak where user_id=p_user_id and last_active_date=(now() at time zone 'UTC')::date;
  if n is null then return; end if;
  if n>=1 then insert into public.user_daily_rewards(user_id,day_number,reward_type) values(p_user_id,1,'chart_frame') on conflict do nothing; end if;
  if n>=7 then
    insert into public.user_daily_rewards(user_id,day_number,reward_type) values(p_user_id,7,'demo_balance') on conflict do nothing;
    get diagnostics added=row_count;
    if added=1 then update public.app_users set balance=balance+100,updated_at=now() where id=p_user_id; end if;
  end if;
  if n>=30 then insert into public.user_daily_rewards(user_id,day_number,reward_type) values(p_user_id,30,'scenario') on conflict do nothing; end if;
end $$;

create or replace function public.refresh_account_stats(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare learner text:=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex');
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  insert into public.user_stats(user_id,total_trades,winning_trades,total_pnl,lessons_completed,tests_passed)
  select p_user_id,
    (select count(*) from public.trades where user_id=p_user_id and status<>'cancelled'),
    (select count(*) from public.trades where user_id=p_user_id and status='closed' and realized_pnl>0),
    (select coalesce(sum(realized_pnl),0) from public.trades where user_id=p_user_id and status='closed'),
    (select count(*) from public.course_progress where learner_hash=learner and read_at is not null),
    (select count(*) from public.course_attempts where learner_hash=learner and total>0 and score=total)
  on conflict(user_id) do update set total_trades=excluded.total_trades,winning_trades=excluded.winning_trades,total_pnl=excluded.total_pnl,lessons_completed=excluded.lessons_completed,tests_passed=excluded.tests_passed;
end $$;
create or replace function public.account_stats_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.unlock_account_achievements(new.user_id); perform public.award_account_rewards(new.user_id); return new; end $$;

create or replace function public.get_authenticated_live_state_core(
  p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null,
  p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null,
  p_asset text default null,p_quantity numeric default null,p_stop numeric default null,
  p_expected_price numeric default null,p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare auth jsonb; username text; result jsonb;
begin
  select u.username into username from public.app_users u join public.app_sessions s on s.user_id=u.id
    where s.token_hash=p_token_hash and s.expires_at>now() for update of u;
  if not found then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  auth:=public.get_app_session(p_token_hash,true);
  if auth is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_scenario_id='trend-reversal-reward' and not exists(select 1 from public.user_daily_rewards where user_id=(auth->'user'->>'id')::uuid and day_number=30) then
    raise exception 'Сценарий доступен за 30 дней практики подряд.' using errcode='P0403';
  end if;
  begin
    result:=public.get_live_state(username,p_scenario_id,p_prices,p_volumes,25000,p_action,p_session_id,p_candle_ticks,p_asset,p_quantity,p_stop,p_expected_price,p_trade_id);
  exception when serialization_failure then raise exception '%',sqlerrm using errcode='P0409'; end;
  return result||jsonb_build_object('session_renewed',auth->'session_renewed');
end $$;
revoke all on function public.award_account_rewards(uuid) from public,anon,authenticated;
grant execute on function public.award_account_rewards(uuid) to service_role;

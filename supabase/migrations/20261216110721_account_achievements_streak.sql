create function public.unlock_account_achievements(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare s public.user_stats%rowtype; streak integer;
begin
  select * into s from public.user_stats where user_id=p_user_id;
  if not found then return; end if;
  select best_streak into streak from public.user_streak where user_id=p_user_id;
  insert into public.user_achievements(user_id,achievement_id)
  select p_user_id,id from (values
    ('first_login',s.last_active_date is not null),('first_lesson',s.lessons_completed>=1),
    ('first_test',s.tests_passed>=1),('first_trade_success',s.winning_trades>=1),
    ('trades_10',s.total_trades>=10),('trades_50',s.total_trades>=50),
    ('streak_7',coalesce(streak,0)>=7),('streak_30',coalesce(streak,0)>=30),
    ('lessons_3',s.lessons_completed>=3),('tests_5',s.tests_passed>=5)
  ) as candidates(id,eligible) where eligible on conflict do nothing;
end $$;

create function public.account_stats_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.unlock_account_achievements(new.user_id); return new; end $$;
create trigger account_stats_achievements after insert or update on public.user_stats for each row execute function public.account_stats_changed();

create function public.record_account_activity(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare today date:=(now() at time zone 'UTC')::date; previous public.user_streak%rowtype; n integer;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  select * into previous from public.user_streak where user_id=p_user_id;
  if previous.last_active_date=today then return; end if;
  n:=case when previous.last_active_date=today-1 then previous.current_streak+1 else 1 end;
  insert into public.user_streak(user_id,current_streak,best_streak,last_active_date) values(p_user_id,n,greatest(n,coalesce(previous.best_streak,0)),today)
    on conflict(user_id) do update set current_streak=excluded.current_streak,best_streak=excluded.best_streak,last_active_date=today;
  perform public.refresh_account_stats(p_user_id);
  update public.user_stats set last_active_date=today where user_id=p_user_id;
end $$;

create function public.account_session_activity() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.record_account_activity(new.user_id); return new; end $$;
create trigger account_login_activity after insert on public.app_sessions for each row execute function public.account_session_activity();

create or replace function public.get_app_session(p_token_hash text,p_renew boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.app_sessions%rowtype; u public.app_users%rowtype; renewed boolean:=false;
begin
  select * into s from public.app_sessions where token_hash=p_token_hash and expires_at>now();
  if not found then return null; end if;
  select * into u from public.app_users where id=s.user_id;
  if not found then return null; end if;
  if u.auth_user_id is not null and not exists(select 1 from auth.users where id=u.auth_user_id
    and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<=now())) then return null; end if;
  if not exists(select 1 from public.user_streak where user_id=u.id and last_active_date=(now() at time zone 'UTC')::date) then
    perform public.record_account_activity(u.id);
    select * into u from public.app_users where id=u.id;
  end if;
  if p_renew and s.expires_at<now()+interval '6 days' then
    update public.app_sessions set expires_at=now()+interval '7 days' where id=s.id and expires_at>now();
    renewed:=found;
  end if;
  return jsonb_build_object('user',jsonb_build_object('id',u.id,'username',u.username,'role',u.role,'balance',u.balance),'session_renewed',renewed);
end $$;
revoke all on function public.unlock_account_achievements(uuid),public.account_stats_changed(),public.record_account_activity(uuid),public.account_session_activity() from public,anon,authenticated;
grant execute on function public.unlock_account_achievements(uuid),public.account_stats_changed(),public.record_account_activity(uuid),public.account_session_activity() to service_role;

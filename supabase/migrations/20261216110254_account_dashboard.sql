create table public.user_stats (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  total_trades integer not null default 0,
  winning_trades integer not null default 0,
  total_pnl numeric not null default 0,
  lessons_completed integer not null default 0,
  tests_passed integer not null default 0,
  last_active_date date,
  created_at timestamptz not null default now()
);
create table public.user_achievements (
  user_id uuid not null references public.app_users(id) on delete cascade,
  achievement_id text not null check(achievement_id in ('first_login','first_lesson','first_test','first_trade_success','trades_10','trades_50','streak_7','streak_30','lessons_3','tests_5')),
  unlocked_at timestamptz not null default now(),
  primary key(user_id,achievement_id)
);
create table public.user_daily_rewards (
  user_id uuid not null references public.app_users(id) on delete cascade,
  day_number integer not null check(day_number in (1,7,30)),
  reward_type text not null check(reward_type in ('chart_frame','demo_balance','scenario')),
  unlocked_at timestamptz not null default now(),
  primary key(user_id,day_number)
);
create table public.user_streak (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  current_streak integer not null default 0 check(current_streak>=0),
  best_streak integer not null default 0 check(best_streak>=current_streak),
  last_active_date date
);
alter table public.user_stats enable row level security;
alter table public.user_achievements enable row level security;
alter table public.user_daily_rewards enable row level security;
alter table public.user_streak enable row level security;
revoke all on public.user_stats,public.user_achievements,public.user_daily_rewards,public.user_streak from public,anon,authenticated;
grant all on public.user_stats,public.user_achievements,public.user_daily_rewards,public.user_streak to service_role;

create function public.refresh_account_stats(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare learner text:=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex');
begin
  insert into public.user_stats(user_id,total_trades,winning_trades,total_pnl,lessons_completed,tests_passed)
  select p_user_id,
    (select count(*) from public.trades where user_id=p_user_id and status<>'cancelled'),
    (select count(*) from public.trades where user_id=p_user_id and status='closed' and realized_pnl>0),
    (select coalesce(sum(realized_pnl),0) from public.trades where user_id=p_user_id and status='closed'),
    (select count(*) from public.course_progress where learner_hash=learner and read_at is not null),
    (select count(*) from public.course_attempts where learner_hash=learner and total>0 and score=total)
  on conflict(user_id) do update set total_trades=excluded.total_trades,winning_trades=excluded.winning_trades,total_pnl=excluded.total_pnl,lessons_completed=excluded.lessons_completed,tests_passed=excluded.tests_passed;
end $$;

create function public.get_account_dashboard(p_token_hash text,p_days integer default 7)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity->'user' is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_days not in (1,7,30,31) or p_days is null then raise exception 'Некорректный диапазон.' using errcode='22023'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  perform public.refresh_account_stats(uid);
  select jsonb_build_object('user',identity->'user','stats',to_jsonb(s)-'user_id',
    'streak',coalesce((select to_jsonb(st)-'user_id' from public.user_streak st where st.user_id=uid),'{"current_streak":0,"best_streak":0,"last_active_date":null}'::jsonb),
    'achievements',coalesce((select jsonb_agg(to_jsonb(a)-'user_id' order by a.unlocked_at) from public.user_achievements a where a.user_id=uid),'[]'::jsonb),
    'daily_rewards',coalesce((select jsonb_agg(to_jsonb(r)-'user_id' order by r.day_number) from public.user_daily_rewards r where r.user_id=uid),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.day) from (
      select day::date::text as day,coalesce(sum(t.realized_pnl),0) as pnl,count(t.id) as trades
      from generate_series((now() at time zone 'UTC')::date-(p_days-1),(now() at time zone 'UTC')::date,interval '1 day') day
      left join public.trades t on t.user_id=uid and t.status='closed' and (t.closed_at at time zone 'UTC')::date=day::date group by day
    ) h),'[]'::jsonb)) into result from public.user_stats s where s.user_id=uid;
  return result;
end $$;
revoke all on function public.refresh_account_stats(uuid),public.get_account_dashboard(text,integer) from public,anon,authenticated;
grant execute on function public.refresh_account_stats(uuid),public.get_account_dashboard(text,integer) to service_role;

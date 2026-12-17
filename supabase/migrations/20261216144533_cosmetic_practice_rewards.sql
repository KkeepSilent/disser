alter table public.user_daily_rewards add column reward_key text;
update public.user_daily_rewards set reward_key=case day_number when 1 then 'first_login' when 7 then 'streak_7' when 30 then 'streak_30' end;
alter table public.user_daily_rewards alter column reward_key set not null;
alter table public.user_daily_rewards drop constraint user_daily_rewards_pkey;
alter table public.user_daily_rewards alter column day_number drop not null;
alter table public.user_daily_rewards add primary key(user_id,reward_key);
alter table public.user_daily_rewards add constraint user_daily_rewards_key_check check(reward_key in ('first_login','first_lesson','first_test','first_trade_success','trades_10','trades_50','streak_7','streak_30','lessons_3','tests_5'));
alter table public.user_daily_rewards drop constraint user_daily_rewards_reward_type_check;
alter table public.user_daily_rewards add constraint user_daily_rewards_reward_type_check check(reward_type in ('chart_frame','demo_balance','scenario','cosmetic'));
create or replace function public.award_account_rewards(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare n integer; added integer;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  select current_streak into n from public.user_streak where user_id=p_user_id and last_active_date=(now() at time zone 'UTC')::date;
  if n>=1 then insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key) values(p_user_id,1,'chart_frame','first_login') on conflict do nothing; end if;
  if n>=7 then
    insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key) values(p_user_id,7,'demo_balance','streak_7') on conflict do nothing;
    get diagnostics added=row_count;
    if added=1 then update public.app_users set balance=balance+100,updated_at=now() where id=p_user_id; end if;
  end if;
  if n>=30 then insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key) values(p_user_id,30,'scenario','streak_30') on conflict do nothing; end if;
  insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key)
    select p_user_id,null,'cosmetic',achievement_id from public.user_achievements
    where user_id=p_user_id and achievement_id in ('first_lesson','first_test','first_trade_success','trades_10','trades_50','lessons_3','tests_5') on conflict do nothing;
end $$;
create function public.account_achievement_reward() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.award_account_rewards(new.user_id); return new; end $$;
create trigger account_achievement_reward after insert on public.user_achievements for each row execute function public.account_achievement_reward();
insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key)
  select user_id,null,'cosmetic',achievement_id from public.user_achievements
  where achievement_id in ('first_lesson','first_test','first_trade_success','trades_10','trades_50','lessons_3','tests_5') on conflict do nothing;
revoke all on function public.account_achievement_reward() from public,anon,authenticated;
grant execute on function public.account_achievement_reward() to service_role;

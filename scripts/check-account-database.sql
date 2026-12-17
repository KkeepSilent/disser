begin;
do $$
declare uid uuid; token text:=encode(extensions.gen_random_bytes(32),'hex'); d jsonb; today date:=(now() at time zone 'UTC')::date;
  learner text; lesson uuid; version integer;
begin
  uid:=(public.create_app_user('qa_account_'||substr(extensions.gen_random_uuid()::text,1,8),'TestPassword2026!',25000,'user')->>'id')::uuid;
  insert into public.app_sessions(user_id,token_hash,expires_at) values(uid,token,now()+interval '1 hour');
  d:=public.get_account_dashboard(token,7);
  if (d->'user'->>'id')::uuid<>uid or jsonb_array_length(d->'history')<>7 or (d->'stats'->>'total_trades')::integer<>0 then raise exception 'account isolation failed'; end if;
  if not exists(select 1 from public.user_achievements where user_id=uid and achievement_id='first_login') then raise exception 'first login missing'; end if;
  begin perform public.get_authenticated_live_state_core(token,'trend-reversal-reward'); raise exception 'bonus scenario allowed early'; exception when sqlstate 'P0403' then null; end;
  perform public.account_preferences(token,'{"currency":"EUR","theme":"dark","date_range":"1D","refresh_interval":"5s"}');
  if public.account_preferences(token)->>'currency'<>'EUR' then raise exception 'preferences not saved'; end if;
  begin perform public.account_preferences(token,'{"currency":"EUR","theme":"dark","date_range":"1D","refresh_interval":"5s","user_id":"forged"}'); raise exception 'forged owner accepted'; exception when sqlstate '22023' then null; end;
  perform public.record_account_activity(uid);
  if (select current_streak from public.user_streak where user_id=uid)<>1 then raise exception 'same day counted twice'; end if;
  update public.user_streak set current_streak=6,best_streak=6,last_active_date=today-1 where user_id=uid;
  perform public.record_account_activity(uid);
  if (select current_streak from public.user_streak where user_id=uid)<>7 then raise exception 'consecutive days failed'; end if;
  if (select balance from public.app_users where id=uid)<>25100 then raise exception 'day seven bonus missing'; end if;
  perform public.award_account_rewards(uid);
  if (select balance from public.app_users where id=uid)<>25100 then raise exception 'bonus duplicated'; end if;
  update public.user_streak set current_streak=29,best_streak=29,last_active_date=today-1 where user_id=uid;
  perform public.record_account_activity(uid);
  if (select count(*) from public.user_daily_rewards where user_id=uid)<>3 then raise exception 'milestone rewards missing'; end if;
  update public.user_stats set total_trades=50,winning_trades=1,lessons_completed=3,tests_passed=5 where user_id=uid;
  if (select count(*) from public.user_achievements where user_id=uid)<>10 then raise exception 'not all achievements unlocked'; end if;
  if (select count(*) from public.user_daily_rewards where user_id=uid)<>10 then raise exception 'not all rewards unlocked'; end if;
  if (select count(*) from public.user_daily_rewards where user_id=uid and reward_type='cosmetic')<>7 then raise exception 'cosmetic reward count incorrect'; end if;
  perform public.award_account_rewards(uid);
  if (select balance from public.app_users where id=uid)<>25100 then raise exception 'cosmetics changed balance'; end if;
  update public.user_streak set last_active_date=today-2 where user_id=uid;
  perform public.record_account_activity(uid);
  if (select current_streak from public.user_streak where user_id=uid)<>1 or (select best_streak from public.user_streak where user_id=uid)<>30 then raise exception 'missed day reset failed'; end if;
  insert into public.trades(user_id,asset_symbol,side,entry_price,quantity,status,exit_price,realized_pnl,closed_at) values
    (uid,'BTC','buy',100,1,'closed',112.34,12.34,now()),(uid,'BTC','sell',100,1,'closed',105,-5,now()),
    (uid,'BTC','buy',100,1,'open',null,null,null),(uid,'BTC','buy',100,1,'cancelled',null,null,null);
  learner:=encode(extensions.digest('user:'||uid::text,'sha256'),'hex');
  select id,l.version into lesson,version from public.course_lessons l order by position limit 1;
  if lesson is not null then
    insert into public.course_progress(learner_hash,lesson_id,lesson_version,read_at) values(learner,lesson,version,now());
    insert into public.course_attempts(learner_hash,lesson_id,lesson_version,answers,score,total) values(learner,lesson,version,'[]',3,3),(learner,lesson,version,'[]',2,3);
  end if;
  d:=public.get_account_dashboard(token,1);
  if (d->'stats'->>'total_trades')::integer<>3 or (d->'stats'->>'winning_trades')::integer<>1 or (d->'stats'->>'total_pnl')::numeric<>7.34
    or (d->'history'->0->>'pnl')::numeric<>7.34 then raise exception 'trade aggregation incorrect'; end if;
  if lesson is not null and ((d->'stats'->>'lessons_completed')::integer<>1 or (d->'stats'->>'tests_passed')::integer<>1) then raise exception 'course aggregation incorrect'; end if;
  begin perform public.get_account_dashboard(encode(extensions.gen_random_bytes(32),'hex')); raise exception 'anonymous allowed'; exception when sqlstate 'P0401' then null; end;
  if has_table_privilege('anon','public.user_stats','SELECT') or has_function_privilege('authenticated','public.record_account_activity(uuid)','EXECUTE') then raise exception 'private account state exposed'; end if;
end $$;
rollback;

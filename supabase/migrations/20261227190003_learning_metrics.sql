-- Account metrics count each course lesson ever passed once, not successful attempts.
-- Keep raw attempts, grading and course access rules unchanged; preserve already earned rewards.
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
    (select count(distinct lesson_id) from public.course_attempts where learner_hash=learner and total>0 and score=total)
  on conflict(user_id) do update set total_trades=excluded.total_trades,winning_trades=excluded.winning_trades,total_pnl=excluded.total_pnl,lessons_completed=excluded.lessons_completed,tests_passed=excluded.tests_passed;
end $$;

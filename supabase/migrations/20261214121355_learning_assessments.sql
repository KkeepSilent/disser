create table public.learning_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  kind text not null check(kind in ('pre','post')),
  questions jsonb not null check(public.valid_course_quiz(questions)),
  answers jsonb,
  result jsonb,
  metrics jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(user_id,kind)
);
alter table public.learning_assessments enable row level security;
revoke all on public.learning_assessments from public,anon,authenticated;
grant all on public.learning_assessments to service_role;
create or replace function public.can_access_course_lesson(p_user_id uuid,p_lesson_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.learning_assessments where user_id=p_user_id and kind='pre' and completed_at is not null)
    and exists(select 1 from public.course_lessons target where target.id=p_lesson_id and target.published and not exists(
    select 1 from public.course_lessons earlier left join public.course_progress progress on
      progress.lesson_id=earlier.id and progress.learner_hash=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex')
    where earlier.published and (earlier.position,earlier.slug)<(target.position,target.slug)
      and (progress.lesson_version is distinct from earlier.version or progress.passed is distinct from true or progress.practice_completed_at is null)
  ));
$$;
create function public.get_learning_assessment(p_user_id uuid,p_kind text,p_questions jsonb)
returns public.learning_assessments language plpgsql security invoker set search_path='' as $$
declare assessment public.learning_assessments%rowtype;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found or p_kind not in ('pre','post') then raise exception 'Проверьте вид теста.'; end if;
  if p_kind='post' and (not exists(select 1 from public.course_lessons where published) or exists(
    select 1 from public.course_lessons course left join public.course_progress progress on course.id=progress.lesson_id
      and progress.learner_hash=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex')
    where course.published and (progress.lesson_version is distinct from course.version or progress.passed is distinct from true or progress.practice_completed_at is null)
  )) then raise exception 'Финальный тест откроется после завершения всех этапов.' using errcode='P0403'; end if;
  select * into assessment from public.learning_assessments where user_id=p_user_id and kind=p_kind;
  if found then return assessment; end if;
  if not public.valid_course_quiz(p_questions) or jsonb_array_length(p_questions)<>6 then raise exception 'Некорректный набор вопросов.'; end if;
  insert into public.learning_assessments(user_id,kind,questions) values(p_user_id,p_kind,p_questions) returning * into assessment;
  return assessment;
end $$;
create function public.submit_learning_assessment(p_user_id uuid,p_kind text,p_answers jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare assessment public.learning_assessments%rowtype; grade jsonb; since timestamptz; v_metrics jsonb;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  select * into assessment from public.learning_assessments where user_id=p_user_id and kind=p_kind for update;
  if not found then raise exception 'Сначала откройте тест.' using errcode='P0002'; end if;
  if assessment.completed_at is not null then return assessment.result; end if;
  if p_kind='post' then
    perform public.get_learning_assessment(p_user_id,p_kind,assessment.questions);
    select completed_at into since from public.learning_assessments where user_id=p_user_id and kind='pre';
  end if;
  grade:=public.grade_learning_answers(assessment.questions,p_answers);
  select jsonb_build_object('trade_count',count(*),'average_notional',round(avg(entry_price*quantity),2),
    'stop_usage_percent',round(100.0*count(*) filter(where stop_loss is not null)/nullif(count(*),0),2))
    into v_metrics from public.trades where user_id=p_user_id and (since is null or created_at>=since);
  update public.learning_assessments set answers=p_answers,result=grade,metrics=v_metrics,completed_at=clock_timestamp() where id=assessment.id;
  return grade;
end $$;
revoke all on function public.get_learning_assessment(uuid,text,jsonb),public.submit_learning_assessment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.get_learning_assessment(uuid,text,jsonb),public.submit_learning_assessment(uuid,text,jsonb) to service_role;

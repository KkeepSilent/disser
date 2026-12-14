create table public.course_remediation (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  lesson_version integer not null,
  topic text not null,
  mistake_round integer not null check(mistake_round>0),
  review jsonb not null,
  tasks jsonb not null check(public.valid_course_quiz(tasks)),
  answers jsonb,
  result jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index course_remediation_user_idx on public.course_remediation(user_id,created_at desc);
alter table public.course_remediation enable row level security;
revoke all on public.course_remediation from public,anon,authenticated;
grant all on public.course_remediation to service_role;
create function public.grade_learning_answers(p_quiz jsonb,p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare question jsonb; answer text; score integer:=0; feedback jsonb:='[]';
begin
  if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>jsonb_array_length(p_quiz)
    or (select count(distinct value->>'question_id') from jsonb_array_elements(p_answers))<>jsonb_array_length(p_quiz) then raise exception 'Ответьте на все вопросы.'; end if;
  for question in select value from jsonb_array_elements(p_quiz) loop
    select value->>'option_id' into answer from jsonb_array_elements(p_answers) where value->>'question_id'=question->>'id';
    if answer is null or not exists(select 1 from jsonb_array_elements(question->'options') where value->>'id'=answer) then raise exception 'Проверьте варианты ответов.'; end if;
    if answer=question->>'correct_option_id' then score:=score+1; end if;
    feedback:=feedback||jsonb_build_array(jsonb_build_object('question_id',question->>'id','correct',answer=question->>'correct_option_id','explanation',question->'explanation'));
  end loop;
  return jsonb_build_object('score',score,'total',jsonb_array_length(p_quiz),'feedback',feedback);
end $$;
create function public.submit_course_remediation(p_user_id uuid,p_id uuid,p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare task public.course_remediation%rowtype; grade jsonb;
begin
  select * into task from public.course_remediation where id=p_id and user_id=p_user_id for update;
  if not found then raise exception 'Задание не найдено.' using errcode='P0002'; end if;
  if task.completed_at is not null then return task.result; end if;
  grade:=public.grade_learning_answers(task.tasks,p_answers);
  update public.course_remediation set answers=p_answers,result=grade,completed_at=clock_timestamp() where id=task.id;
  return grade;
end $$;
revoke all on function public.grade_learning_answers(jsonb,jsonb),public.submit_course_remediation(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.grade_learning_answers(jsonb,jsonb),public.submit_course_remediation(uuid,uuid,jsonb) to service_role;

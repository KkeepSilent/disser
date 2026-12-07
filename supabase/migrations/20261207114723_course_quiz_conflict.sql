create or replace function public.submit_course_quiz(p_learner_hash text,p_lesson_id uuid,p_version integer,p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare l public.course_lessons%rowtype; q jsonb; answer_id text; score integer:=0; total integer; feedback jsonb:='[]'; correct boolean;
begin
  select * into l from public.course_lessons where id=p_lesson_id and published for share;
  if not found then raise exception 'Урок не найден.' using errcode='P0002'; end if;
  if l.version<>p_version then raise exception 'Урок изменился. Обновите страницу.' using errcode='P0409'; end if;
  total:=jsonb_array_length(l.quiz);
  if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>total then raise exception 'Ответьте на все вопросы.'; end if;
  for q in select value from jsonb_array_elements(l.quiz) loop
    if (select count(*) from jsonb_array_elements(p_answers) a where a->>'question_id'=q->>'id')<>1 then raise exception 'Некорректные ответы.'; end if;
    select a->>'option_id' into answer_id from jsonb_array_elements(p_answers) a where a->>'question_id'=q->>'id';
    if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=answer_id) then raise exception 'Неизвестный вариант ответа.'; end if;
    correct:=answer_id=q->>'correct_option_id';
    if correct then score:=score+1; end if;
    feedback:=feedback||jsonb_build_array(jsonb_build_object('question_id',q->>'id','correct',correct,'correct_option_id',q->>'correct_option_id','explanation',q->'explanation'));
  end loop;
  insert into public.course_attempts(learner_hash,lesson_id,lesson_version,answers,score,total) values(p_learner_hash,l.id,l.version,p_answers,score,total);
  insert into public.course_progress(learner_hash,lesson_id,lesson_version,score,total,passed) values(p_learner_hash,l.id,l.version,score,total,score=total)
  on conflict(learner_hash,lesson_id) do update set lesson_version=excluded.lesson_version,score=excluded.score,total=excluded.total,passed=excluded.passed;
  return jsonb_build_object('score',score,'total',total,'passed',score=total,'feedback',feedback);
end $$;

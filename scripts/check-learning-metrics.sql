-- Disposable DB only; fixtures and results are rolled back.
begin;
do $$
declare uid uuid; other_uid uuid; learner text; other_learner text; lesson_ids uuid[]:='{}'; lesson uuid; i integer;
  fixture_quiz jsonb:='[{"id":"q","prompt":{"ru":"Тест","en":"Quiz"},"explanation":{"ru":"Ответ","en":"Answer"},"correct_option_id":"a","options":[{"id":"a","text":{"ru":"а","en":"a"}},{"id":"b","text":{"ru":"б","en":"b"}},{"id":"c","text":{"ru":"в","en":"c"}},{"id":"d","text":{"ru":"г","en":"d"}}]}]';
begin
  uid:=(public.create_app_user('qa_metrics_'||substr(extensions.gen_random_uuid()::text,1,8),'TestPassword2026!',25000,'user')->>'id')::uuid;
  other_uid:=(public.create_app_user('qa_metrics_'||substr(extensions.gen_random_uuid()::text,1,8),'TestPassword2026!',25000,'user')->>'id')::uuid;
  learner:=encode(extensions.digest('user:'||uid::text,'sha256'),'hex');
  other_learner:=encode(extensions.digest('user:'||other_uid::text,'sha256'),'hex');
  for i in 1..6 loop
    insert into public.course_lessons(slug,duration_minutes,content,quiz)
      values('qa-metrics-'||extensions.gen_random_uuid()::text,10,'{"ru":{},"en":{}}',fixture_quiz)
      returning id into lesson;
    lesson_ids:=array_append(lesson_ids,lesson);
  end loop;
  insert into public.course_progress(learner_hash,lesson_id,lesson_version) values(learner,lesson_ids[1],1);
  insert into public.course_attempts(learner_hash,lesson_id,lesson_version,answers,score,total)
    select learner,lesson_ids[1],case when n=5 then 2 else 1 end,'[]',1,1 from generate_series(1,5) n;
  insert into public.course_attempts(learner_hash,lesson_id,lesson_version,answers,score,total) values
    (learner,lesson_ids[6],1,'[]',0,1),(other_learner,lesson_ids[2],1,'[]',1,1);
  perform public.refresh_account_stats(uid);
  if (select tests_passed from public.user_stats where user_id=uid) is distinct from 1 then raise exception 'repeat attempts, versions, failed attempts or other learners inflated tests'; end if;
  if (select lessons_completed from public.user_stats where user_id=uid) is distinct from 1 then raise exception 'read count changed'; end if;
  if exists(select 1 from public.user_achievements where user_id=uid and achievement_id='tests_5') then raise exception 'five-test achievement inflated'; end if;
  if (select count(*) from public.course_attempts where learner_hash=learner)<>6 then raise exception 'attempt history lost'; end if;
  for i in 2..5 loop
    insert into public.course_attempts(learner_hash,lesson_id,lesson_version,answers,score,total) values(learner,lesson_ids[i],1,'[]',1,1);
  end loop;
  perform public.refresh_account_stats(uid);
  perform public.refresh_account_stats(uid);
  if (select tests_passed from public.user_stats where user_id=uid) is distinct from 5 then raise exception 'five distinct tests not counted'; end if;
  if (select count(*) from public.user_achievements where user_id=uid and achievement_id='tests_5')<>1 then raise exception 'five-test achievement missing or duplicated'; end if;
  perform public.refresh_account_stats(other_uid);
  if (select tests_passed from public.user_stats where user_id=other_uid) is distinct from 1 then raise exception 'personal counters are not isolated'; end if;
  if has_function_privilege('authenticated','public.refresh_account_stats(uuid)','EXECUTE') or has_function_privilege('anon','public.refresh_account_stats(uuid)','EXECUTE') then raise exception 'stats refresh exposed'; end if;
  -- Correcting historical counts must not revoke a previously unlocked cosmetic achievement.
  delete from public.course_attempts where learner_hash=learner and lesson_id=lesson_ids[5];
  perform public.refresh_account_stats(uid);
  if (select tests_passed from public.user_stats where user_id=uid) is distinct from 4 then raise exception 'historical count not recalculated'; end if;
  if (select count(*) from public.user_achievements where user_id=uid and achievement_id='tests_5')<>1 then raise exception 'previous achievement revoked'; end if;
end $$;
rollback;

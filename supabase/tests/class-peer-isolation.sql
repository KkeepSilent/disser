-- Run only against an isolated disposable database. All fixture changes roll back.
begin;
do $$ declare tbl text; sig text; actor text;
begin
  foreach tbl in array array['teaching_organizations','organization_teachers','teaching_classes','class_members','class_lessons','class_progress','class_trade_notes','class_wallets','class_positions'] loop
    foreach actor in array array['anon','authenticated'] loop
      if has_table_privilege(actor,'public.'||tbl,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'Direct access by % to %',actor,tbl; end if;
    end loop;
  end loop;
  foreach sig in array array['teacher_class_report(uuid,uuid)','student_class_assignments(uuid)','submit_class_lesson(uuid,uuid,integer,jsonb)','teacher_student_trades(uuid,uuid,uuid,integer)','save_class_note(uuid,uuid,uuid,text)'] loop
    if has_function_privilege('anon','public.'||sig,'EXECUTE') or has_function_privilege('authenticated','public.'||sig,'EXECUTE') or not has_function_privilege('service_role','public.'||sig,'EXECUTE') then raise exception 'Unexpected RPC grant %',sig; end if;
  end loop;
end $$;
set local role service_role;
do $$
declare suffix text:=substr(md5(random()::text),1,10); educator uuid; first_student uuid; peer uuid; org uuid; room uuid; lesson uuid; draft uuid; trade uuid; report jsonb;
begin
  educator:=(public.create_app_user('ct_'||suffix,'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  first_student:=(public.create_app_user('cs_'||suffix,'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  peer:=(public.create_app_user('cp_'||suffix,'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  insert into public.teaching_organizations(name,seats) values('Isolation '||suffix,2) returning id into org;
  insert into public.organization_teachers values(org,educator);
  insert into public.teaching_classes(organization_id,teacher_id,name) values(org,educator,'Fixture class') returning id into room;
  insert into public.class_members(class_id,student_id) values(room,first_student),(room,peer);
  perform public.save_class_lesson(educator,room,null,0,'Fixture','Material','[{"prompt":"Pick B","options":["A","B","C","D"],"correct":1}]',true);
  perform public.save_class_lesson(educator,room,null,0,'Draft','Hidden draft','[{"prompt":"Pick B","options":["A","B","C","D"],"correct":1}]',false);
  select id into lesson from public.class_lessons where class_id=room and published;
  select id into draft from public.class_lessons where class_id=room and not published;
  perform public.submit_class_lesson(first_student,lesson,1,'[1]');
  report:=public.student_class_assignments(peer);
  if jsonb_array_length(report)<>1 or report->0->>'score' is not null or (report->0->'questions'->0 ? 'correct') or report::text like '%'||first_student::text||'%' then raise exception 'Peer lesson result, roster or answer key leaked'; end if;
  if public.teacher_class_report(peer,room) is not null then raise exception 'Student obtained teacher report'; end if;
  if jsonb_array_length(public.teacher_class_report(educator,room)->'students')<>2 then raise exception 'Teacher roster missing'; end if;
  begin perform public.submit_class_lesson(peer,draft,1,'[1]'); raise exception 'Unpublished lesson submitted'; exception when sqlstate 'P0403' then null; end;
  insert into public.class_wallets(class_id,student_id) values(room,first_student);
  insert into public.class_positions(class_id,student_id,request_id,asset_symbol,side,quantity,entry_price,collateral) values(room,first_student,gen_random_uuid(),'BTC','buy',1,100,100) returning id into trade;
  perform public.save_class_note(educator,room,trade,'Private fixture note');
  if public.class_practice_state(peer,room,0)->'positions'<>'[]'::jsonb then raise exception 'Peer trade or note leaked'; end if;
  if public.class_practice_state(first_student,room,0)->'positions'->0->>'note' is distinct from 'Private fixture note' then raise exception 'Owner cannot see note'; end if;
  begin perform public.class_practice_order(peer,room,'close',trade,null,null,null); raise exception 'Peer closed another student trade'; exception when sqlstate 'P0403' then null; end;
  begin perform public.save_class_note(peer,room,trade,'Forbidden'); raise exception 'Peer wrote note'; exception when sqlstate 'P0403' then null; end;
  delete from public.class_members where class_id=room and student_id=first_student;
  if public.student_class_assignments(first_student)<>'[]'::jsonb then raise exception 'Removed student sees assignments'; end if;
  begin perform public.class_practice_state(first_student,room,0); raise exception 'Removed student sees practice'; exception when sqlstate 'P0403' then null; end;
  begin perform public.teacher_student_trades(educator,room,first_student,0); raise exception 'Teacher accesses removed student'; exception when sqlstate 'P0403' then null; end;
end $$;
rollback;

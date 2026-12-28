-- Run only against a disposable local/staging database after the bootstrap or upgrade.
-- All fixture changes are rolled back. No HTTP, real credentials or Telegram calls.
begin;
do $$
declare tbl text; sig text; actor text;
begin
  assert exists (select from storage.buckets where id='lesson-videos' and not public
      and file_size_limit=52428800 and allowed_mime_types=array['video/mp4','video/webm']),
    'Missing private lesson video bucket or incorrect limits';
  foreach tbl in array array['telegram_chats','telegram_delivery','class_wallets','class_positions'] loop
    if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=tbl and c.relrowsecurity) then
      raise exception 'Missing RLS table %',tbl;
    end if;
    foreach actor in array array['anon','authenticated'] loop
      if has_table_privilege(actor,'public.'||tbl,'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'Direct access by % to %',actor,tbl;
      end if;
    end loop;
    if not has_table_privilege('service_role','public.'||tbl,'SELECT') then raise exception 'Missing service-role access to %',tbl; end if;
  end loop;
  foreach sig in array array['class_progress_summary(uuid)','class_practice_state(uuid,uuid,integer)',
    'class_practice_order(uuid,uuid,text,uuid,text,numeric,uuid)','teacher_student_trades(uuid,uuid,uuid,integer)',
    'save_class_note(uuid,uuid,uuid,text)','telegram_issue(bigint,bigint,text)','telegram_confirm(uuid,text)',
    'telegram_market_events()','telegram_claim()','storage_order(text,text,text,numeric,uuid)'] loop
    if to_regprocedure('public.'||sig) is null then raise exception 'Missing RPC %',sig; end if;
    if has_function_privilege('anon','public.'||sig,'EXECUTE') or has_function_privilege('authenticated','public.'||sig,'EXECUTE')
      or not has_function_privilege('service_role','public.'||sig,'EXECUTE') then raise exception 'Unexpected RPC grant %',sig; end if;
  end loop;
  if not exists(select 1 from pg_constraint where conrelid='public.storage_transactions'::regclass and conname='storage_buy_minimum' and contype='c') then
    raise exception 'Missing storage_buy_minimum constraint';
  end if;
end $$;

-- Exercise the same database role used by the server, not just postgres.
set local role service_role;
do $$
declare suffix text:=substr(md5(random()::text),1,10);
  teacher uuid; other_teacher uuid; student uuid; outsider uuid;
  org uuid; room uuid; other_room uuid; lesson uuid; personal_trade uuid; class_trade uuid;
  token text:=md5(random()::text)||md5(random()::text); result jsonb; before_cash numeric;
  request_id uuid:=gen_random_uuid(); order_id uuid:=gen_random_uuid(); tg bigint:=-floor(random()*1000000000)::bigint-1;
  link_hash text:=md5(random()::text)||md5(random()::text);
begin
  teacher:=(public.create_app_user('boot_t_'||suffix,'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  other_teacher:=(public.create_app_user('boot_o_'||suffix,'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  student:=(public.create_app_user('boot_s_'||suffix,'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  outsider:=(public.create_app_user('boot_x_'||suffix,'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  result:=public.login_app_session('boot_s_'||suffix,'Fixture-only-Password!',token,suffix);
  if (result#>>'{user,id}')::uuid is distinct from student then raise exception 'Auth login failed: %',result; end if;
  if (public.get_app_session(token,false)#>>'{user,id}')::uuid is distinct from student then raise exception 'Auth session missing'; end if;
  if jsonb_array_length(public.class_progress_summary(student))<>0 then raise exception 'Unexpected classes'; end if;

  insert into public.teaching_organizations(name,seats) values('Bootstrap '||suffix,2) returning id into org;
  insert into public.organization_teachers values(org,teacher),(org,other_teacher);
  insert into public.teaching_classes(organization_id,teacher_id,name) values(org,teacher,'Class A') returning id into room;
  insert into public.teaching_classes(organization_id,teacher_id,name) values(org,other_teacher,'Class B') returning id into other_room;
  insert into public.class_members values(room,student,now()),(other_room,student,now());
  perform public.save_class_lesson(teacher,room,null,0,'Fixture','Private material','[{"prompt":"Pick B","options":["A","B","C","D"],"correct":1}]',true);
  select id into lesson from public.class_lessons where class_id=room;
  result:=public.student_class_assignments(student);
  if jsonb_array_length(result)<>1 or (result->0->'questions'->0 ? 'correct') then raise exception 'Assignment missing or exposed answers'; end if;
  if public.student_class_assignments(outsider)<>'[]'::jsonb then raise exception 'Private lesson leak'; end if;
  begin perform public.submit_class_lesson(outsider,lesson,1,'[1]'); raise exception 'Outsider submitted class lesson'; exception when sqlstate 'P0403' then null; end;
  perform public.submit_class_lesson(student,lesson,1,null);
  perform public.submit_class_lesson(student,lesson,1,'[1]');
  begin perform public.submit_class_lesson(student,lesson,1,'[0]'); raise exception 'Class test submitted twice'; exception when sqlstate 'P0409' then null; end;
  if (public.student_class_assignments(student)->0->>'score')::integer is distinct from 1 then raise exception 'Incorrect class grade'; end if;

  -- Only the fixture owner can seed legacy records. Restore the API role before testing access.
  reset role;
  insert into public.trades(user_id,asset_symbol,side,entry_price,quantity,status,exit_price) values(student,'BTC','buy',100,1,'closed',110) returning id into personal_trade;
  -- Historical notes from the old version exist only in the recipient's archive.
  insert into public.class_trade_notes values(room,student,personal_trade,'Legacy note');
  set local role service_role;
  assert current_user='service_role';
  assert (select note='Legacy note' from public.class_trade_notes where trade_id=personal_trade);
  if public.teacher_student_trades(teacher,room,student,0)<>'[]'::jsonb then raise exception 'Teacher saw personal trades'; end if;
  begin perform public.save_class_note(teacher,room,personal_trade,'Forbidden'); raise exception 'Personal trade annotated by teacher'; exception when sqlstate 'P0403' then null; end;
  begin perform public.class_practice_state(outsider,room,0); raise exception 'Outsider saw class practice'; exception when sqlstate 'P0403' then null; end;
  insert into public.asset_quotes(symbol,price_usd,quoted_at,provider) values('BTC',100,now(),'CoinGecko')
    on conflict(symbol) do update set price_usd=excluded.price_usd,quoted_at=excluded.quoted_at,provider=excluded.provider;
  before_cash:=(public.storage_state(token)->>'balance')::numeric;
  result:=public.class_practice_order(student,room,'buy',null,'BTC',1,request_id);
  class_trade:=(result->'positions'->0->>'id')::uuid;
  if (result->>'available')::numeric is distinct from 24900::numeric or class_trade is null then raise exception 'Class trade not opened correctly'; end if;
  if (public.class_practice_order(student,room,'buy',null,'BTC',1,request_id)->>'count')::integer<>1 then raise exception 'Class order duplicated'; end if;
  perform public.save_class_note(teacher,room,class_trade,'Class only');
  if (public.teacher_student_trades(teacher,room,student,0)->0->>'note') is distinct from 'Class only' then raise exception 'Class note missing'; end if;
  if public.teacher_student_trades(other_teacher,other_room,student,0)<>'[]'::jsonb then raise exception 'Another class read practice trades'; end if;
  begin perform public.save_class_note(other_teacher,other_room,class_trade,'Forbidden'); raise exception 'Cross-class note accepted'; exception when sqlstate 'P0403' then null; end;
  begin perform public.teacher_student_trades(other_teacher,room,student,0); raise exception 'Other teacher read class trades'; exception when sqlstate 'P0403' then null; end;
  if (public.storage_state(token)->>'balance')::numeric is distinct from before_cash then raise exception 'Class order altered personal balance'; end if;
  if (public.class_practice_state(student,other_room,0)->>'available')::numeric is distinct from 25000::numeric then raise exception 'Class order altered other class'; end if;
  if not exists(select 1 from jsonb_array_elements(public.class_progress_summary(student)) item where item->>'id'=room::text and item->>'submitted'='1' and item->>'trades'='1') then raise exception 'Class progress aggregation missing'; end if;

  -- A minimum check must reject an execution below one cent even if API preview changed.
  begin
    insert into public.storage_transactions(user_id,symbol,action,quantity,price_usd,cash_delta,request_id)
      values(student,'BTC','buy',0.00001,100,-0.01,gen_random_uuid());
    raise exception 'Below-minimum settlement stored';
  exception when check_violation then null; end;
  result:=public.storage_order(token,'BTC','buy',0.001,order_id);
  if (result->>'balance')::numeric is distinct from before_cash-0.1 then raise exception 'Storage settlement incorrect'; end if;
  perform public.storage_order(token,'BTC','buy',0.001,order_id);
  if (public.storage_state(token)->>'balance')::numeric is distinct from before_cash-0.1 then raise exception 'Storage order duplicated'; end if;
  if not public.telegram_issue(tg,1,link_hash) then raise exception 'Telegram code issue failed'; end if;
  if not public.telegram_confirm(student,link_hash) then raise exception 'Telegram link failed'; end if;
  if public.telegram_confirm(outsider,link_hash) then raise exception 'Telegram code could be reused'; end if;
  if not exists(select 1 from public.telegram_chats where telegram_id=tg and user_id=student and code_hash is null and not weekly and not alerts and not tournaments) then raise exception 'Telegram link state wrong'; end if;
  perform public.telegram_market_events();
  perform public.telegram_claim();
end $$;
rollback;
select 'PASS bootstrap: auth, isolated class learning/trading, storage min/idempotency, Telegram link, RLS/grants' as result;

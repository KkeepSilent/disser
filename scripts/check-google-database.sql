-- Synthetic provider fixtures, never real Google accounts. All writes roll back.
begin;
do $$
declare
  owner uuid:=gen_random_uuid(); blocked_owner uuid:=gen_random_uuid(); forged uuid:=gen_random_uuid();
  source text:=encode(extensions.gen_random_bytes(32),'hex');
  registration_hash text:=encode(extensions.gen_random_bytes(32),'hex');
  blocked_hash text:=encode(extensions.gen_random_bytes(32),'hex');
  chosen_name text:='g_'||substr(replace(gen_random_uuid()::text,'-',''),1,16);
  result jsonb; first_id uuid; denied boolean;
begin
  insert into auth.users(id,aud,role,email,raw_app_meta_data,raw_user_meta_data)
    values(owner,'authenticated','authenticated','qa_google_'||owner::text||'@example.invalid',
      '{"provider":"google","providers":["google"]}','{"role":"admin","balance":99999999}');
  if exists(select 1 from public.app_users where auth_user_id=owner) then raise exception 'Profile created before callback'; end if;
  denied:=false;
  begin perform public.complete_google_login(owner,encode(extensions.gen_random_bytes(32),'hex'),source);
  exception when sqlstate 'P0401' then denied:=true; end;
  if not denied then raise exception 'Unconfirmed Google user accepted'; end if;
  update auth.users set email_confirmed_at=now() where id=owner;
  insert into auth.identities(provider_id,user_id,identity_data,provider)
    values(owner::text,owner,'{"email_verified":false}','google');
  denied:=false;
  begin perform public.complete_google_login(owner,encode(extensions.gen_random_bytes(32),'hex'),source);
  exception when sqlstate 'P0401' then denied:=true; end;
  if not denied then raise exception 'Unverified provider email accepted'; end if;
  update auth.identities set identity_data='{"email_verified":true}' where user_id=owner and provider='google';
  result:=public.complete_google_login(owner,encode(extensions.gen_random_bytes(32),'hex'),source);
  if result->>'requires_registration'<>'true' or exists(select 1 from public.app_users where auth_user_id=owner)
    or exists(select 1 from public.app_sessions s join public.app_users u on u.id=s.user_id where u.auth_user_id=owner) then raise exception 'First login created an account or session'; end if;
  perform public.prepare_google_registration(owner,registration_hash);
  if public.get_google_registration(registration_hash)->>'email' not like 'qa_google_%' then raise exception 'Missing registration context'; end if;
  denied:=false;
  begin perform public.finish_google_registration(registration_hash,'short',encode(extensions.gen_random_bytes(32),'hex'),source);
  exception when sqlstate '22023' then denied:=true; end;
  if not denied or public.get_google_registration(registration_hash) is null then raise exception 'Invalid name consumed registration'; end if;
  result:=public.finish_google_registration(registration_hash,upper(chosen_name),encode(extensions.gen_random_bytes(32),'hex'),source);
  if result#>>'{user,role}'<>'user' or (result#>>'{user,balance}')::numeric<>25000 then raise exception 'Unsafe defaults'; end if;
  if result#>>'{user,username}'<>chosen_name or public.get_google_registration(registration_hash) is not null then raise exception 'Registration did not finish once'; end if;
  denied:=false;
  begin perform public.finish_google_registration(registration_hash,chosen_name,encode(extensions.gen_random_bytes(32),'hex'),source);
  exception when sqlstate 'P0401' then denied:=true; end;
  if not denied then raise exception 'Registration token reused'; end if;
  first_id:=(result#>>'{user,id}')::uuid;
  update public.app_users set balance=12345.67 where id=first_id;
  insert into public.request_rate_limits(key_hash,window_started_at,hits) values('signup-created-hour:'||source,now(),3)
    on conflict(key_hash) do update set hits=3;
  result:=public.complete_google_login(owner,encode(extensions.gen_random_bytes(32),'hex'),source);
  if (result#>>'{user,id}')::uuid<>first_id or (result#>>'{user,balance}')::numeric<>12345.67 then raise exception 'Existing account changed'; end if;
  if (select count(*) from public.app_users where auth_user_id=owner)<>1 then raise exception 'Duplicate profile'; end if;
  insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data)
    values(blocked_owner,'authenticated','authenticated','qa_google_'||blocked_owner::text||'@example.invalid',now(),'{"provider":"google"}');
  insert into auth.identities(provider_id,user_id,identity_data,provider)
    values(blocked_owner::text,blocked_owner,'{"email_verified":true}','google');
  result:=public.complete_google_login(blocked_owner,encode(extensions.gen_random_bytes(32),'hex'),source);
  if result->>'requires_registration'<>'true' then raise exception 'Missing first-login redirect'; end if;
  perform public.prepare_google_registration(blocked_owner,blocked_hash);
  result:=public.finish_google_registration(blocked_hash,'another_'||substr(blocked_owner::text,1,8),encode(extensions.gen_random_bytes(32),'hex'),source);
  if (result->>'status')::int<>429 or exists(select 1 from public.app_users where auth_user_id=blocked_owner) then raise exception 'Signup limit bypassed'; end if;
  denied:=false;
  begin
    insert into auth.users(id,aud,role,email,raw_app_meta_data,raw_user_meta_data)
      values(forged,'authenticated','authenticated','qa_forged_'||forged::text||'@example.invalid',
        '{"provider":"email"}','{"provider":"google","email_verified":true,"role":"admin"}');
  exception when sqlstate 'P0403' then denied:=true; end;
  if not denied then raise exception 'Untrusted user metadata bypassed signup'; end if;
  if has_function_privilege('anon','public.complete_google_login(uuid,text,text)','execute')
    or has_function_privilege('authenticated','public.complete_google_login(uuid,text,text)','execute')
    or has_function_privilege('anon','public.finish_google_registration(text,text,text,text)','execute')
    or has_function_privilege('authenticated','public.get_google_registration(text)','execute') then raise exception 'Public OAuth RPC'; end if;
end $$;
rollback;
select 'PASS: first Google login requires signup without a session; chosen name, single-use proof, repeat login preserves profile/balance, quotas and private RPC; fixtures rolled back' as result;

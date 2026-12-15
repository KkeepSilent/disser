-- Persist rate limits across Vercel instances; allow a daily registration window.
create or replace function public.take_request_slot(p_key text,p_limit integer,p_seconds integer default 60)
returns boolean language plpgsql security invoker set search_path='' as $$
declare hits integer;
begin
  if p_limit not between 1 and 1000 or p_seconds not between 1 and 86400 or length(p_key)>128 then raise exception 'invalid rate limit'; end if;
  delete from public.request_rate_limits where window_started_at < now()-interval '1 day';
  insert into public.request_rate_limits as limits(key_hash,window_started_at,hits)
  values(p_key,clock_timestamp(),1)
  on conflict(key_hash) do update set
    hits=case when limits.window_started_at <= clock_timestamp()-make_interval(secs=>p_seconds) then 1 else limits.hits+1 end,
    window_started_at=case when limits.window_started_at <= clock_timestamp()-make_interval(secs=>p_seconds) then clock_timestamp() else limits.window_started_at end
  returning limits.hits into hits;
  return hits<=p_limit;
end $$;

-- No legacy overload without an address hash: all public signup uses this transaction.
drop function public.register_app_session(text,text,text);
create function public.register_app_session(p_username text,p_password text,p_token_hash text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account jsonb;
begin
  if p_username is null
    or trim(p_username) collate "C" !~ '^[A-Za-z0-9_-]{6,32}$'
    or p_password is null or char_length(p_password) not between 8 and 72
    or p_password collate "C" ~ '[^!-~]'
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Проверьте логин и пароль регистрации.' using errcode='22023';
  end if;
  -- Row locks inside take_request_slot serialize concurrent creations from one address.
  -- Failed inserts roll back both quota increments, the user and the session.
  if not public.take_request_slot('signup-created-hour:'||p_source_hash,3,3600) then
    return jsonb_build_object('error','Лимит регистрации: не больше 3 аккаунтов в час с одного IP.','status',429,'retry_after',3600);
  end if;
  if not public.take_request_slot('signup-created-day:'||p_source_hash,10,86400) then
    return jsonb_build_object('error','Лимит регистрации: не больше 10 аккаунтов за 24 часа с одного IP.','status',429,'retry_after',86400);
  end if;
  account:=public.create_app_user(lower(trim(p_username)),p_password,25000,'user');
  insert into public.app_sessions(user_id,token_hash,expires_at)
    values((account->>'id')::uuid,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',account);
end $$;
revoke all on function public.take_request_slot(text,integer,integer) from public,anon,authenticated;
grant execute on function public.take_request_slot(text,integer,integer) to service_role;
revoke all on function public.register_app_session(text,text,text,text) from public,anon,authenticated;
grant execute on function public.register_app_session(text,text,text,text) to service_role;

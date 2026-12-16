create table public.google_signup_requests (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now()+interval '10 minutes'
);
create index google_signup_requests_expiry_idx on public.google_signup_requests(expires_at);
alter table public.google_signup_requests enable row level security;
revoke all on public.google_signup_requests from public,anon,authenticated;
grant all on public.google_signup_requests to service_role;

create or replace function public.complete_google_login(p_auth_user_id uuid,p_token_hash text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account public.app_users%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid OAuth request' using errcode='22023'; end if;
  perform 1 from auth.users u where u.id=p_auth_user_id and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google' and i.identity_data->>'email_verified'='true') for share;
  if not found then raise exception 'Verified Google identity required' using errcode='P0401'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_auth_user_id::text,0));
  select * into account from public.app_users where auth_user_id=p_auth_user_id for update;
  if not found then return jsonb_build_object('requires_registration',true); end if;
  insert into public.app_sessions(user_id,token_hash,expires_at) values(account.id,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',jsonb_build_object('id',account.id,'username',account.username,'role',account.role,'balance',account.balance));
end $$;

create function public.get_google_registration(p_registration_hash text)
returns jsonb language sql security definer set search_path='' as $$
  select jsonb_build_object('email',u.email) from public.google_signup_requests r join auth.users u on u.id=r.auth_user_id
  where r.token_hash=p_registration_hash and r.expires_at>now() and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google' and i.identity_data->>'email_verified'='true');
$$;

create function public.prepare_google_registration(p_auth_user_id uuid,p_registration_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if p_registration_hash is null or p_registration_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid registration token' using errcode='22023'; end if;
  delete from public.google_signup_requests where expires_at<=now();
  insert into public.google_signup_requests(token_hash,auth_user_id) values(p_registration_hash,p_auth_user_id);
  result:=public.get_google_registration(p_registration_hash);
  if result is null then raise exception 'Verified Google identity required' using errcode='P0401'; end if;
  return result;
end $$;

create function public.finish_google_registration(p_registration_hash text,p_username text,p_token_hash text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner uuid; account public.app_users%rowtype;
begin
  if p_username is null or trim(p_username) collate "C" !~ '^[A-Za-z0-9_-]{6,32}$'
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$' then raise exception 'Проверьте данные регистрации.' using errcode='22023'; end if;
  select auth_user_id into owner from public.google_signup_requests where token_hash=p_registration_hash and expires_at>now() for update;
  if not found or public.get_google_registration(p_registration_hash) is null then raise exception 'Registration expired' using errcode='P0401'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text,0));
  select * into account from public.app_users where auth_user_id=owner for update;
  if not found then
    if not public.take_request_slot('signup-created-hour:'||p_source_hash,3,3600) then return jsonb_build_object('status',429,'retry_after',3600); end if;
    if not public.take_request_slot('signup-created-day:'||p_source_hash,10,86400) then return jsonb_build_object('status',429,'retry_after',86400); end if;
    insert into public.app_users(username,password_hash,role,balance,auth_user_id)
      values(lower(trim(p_username)),extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),'user',25000,owner) returning * into account;
  end if;
  delete from public.google_signup_requests where token_hash=p_registration_hash;
  insert into public.app_sessions(user_id,token_hash,expires_at) values(account.id,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',jsonb_build_object('id',account.id,'username',account.username,'role',account.role,'balance',account.balance));
end $$;
revoke all on function public.get_google_registration(text),public.prepare_google_registration(uuid,text),public.finish_google_registration(text,text,text,text) from public,anon,authenticated;
grant execute on function public.get_google_registration(text),public.prepare_google_registration(uuid,text),public.finish_google_registration(text,text,text,text) to service_role;

-- OAuth identities are issued by Supabase Auth after provider verification.
-- Defer their learning profile until the server completes its PKCE callback.
create or replace function public.accept_email_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare ticket public.email_signup_tickets%rowtype;
begin
  -- Auth inserts the user before confirming its email and inserting the identity.
  -- Only trusted app_metadata selects this branch; it grants no learning access.
  if new.raw_app_meta_data->>'provider'='google' then return new; end if;
  select * into ticket from public.email_signup_tickets
    where token_hash=encode(extensions.digest(coalesce(new.raw_user_meta_data->>'signup_ticket',''),'sha256'),'hex')
      and email=lower(new.email) and expires_at>now() for update;
  if not found then raise exception 'Register through the application.' using errcode='P0403'; end if;
  insert into public.app_users(username,password_hash,role,balance,auth_user_id)
    values(ticket.username,extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),'user',25000,new.id);
  delete from public.email_signup_tickets where token_hash=ticket.token_hash;
  return new;
end $$;

create function public.complete_google_login(p_auth_user_id uuid,p_token_hash text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account public.app_users%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid OAuth request' using errcode='22023';
  end if;
  perform 1 from auth.users u where u.id=p_auth_user_id and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google'
      and i.identity_data->>'email_verified'='true') for share;
  if not found then raise exception 'Verified Google identity required' using errcode='P0401'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_auth_user_id::text,0));
  select * into account from public.app_users where auth_user_id=p_auth_user_id for update;
  if not found then
    if not public.take_request_slot('signup-created-hour:'||p_source_hash,3,3600) then
      return jsonb_build_object('status',429,'retry_after',3600);
    end if;
    if not public.take_request_slot('signup-created-day:'||p_source_hash,10,86400) then
      return jsonb_build_object('status',429,'retry_after',86400);
    end if;
    insert into public.app_users(username,password_hash,role,balance,auth_user_id)
      values('google_'||substr(replace(p_auth_user_id::text,'-',''),1,20),
        extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),'user',25000,p_auth_user_id)
      returning * into account;
  end if;
  insert into public.app_sessions(user_id,token_hash,expires_at) values(account.id,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',jsonb_build_object('id',account.id,'username',account.username,'role',account.role,'balance',account.balance));
end $$;
revoke all on function public.accept_email_signup(),public.complete_google_login(uuid,text,text) from public,anon,authenticated;
grant execute on function public.complete_google_login(uuid,text,text) to service_role;

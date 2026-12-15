-- Sign in with Google (Supabase Auth OAuth). The first Google sign-in creates the learning account
-- automatically; there is no separate registration step.

-- 1. Supabase Auth creates auth.users rows for new Google users. The email-signup trigger used to reject
--    every row without a ticket from our server; Google rows are now let through without a learning
--    account. create_oauth_session (below) creates it after our server has exchanged the OAuth code.
--    raw_app_meta_data.provider is written by Supabase Auth itself, never by the client.
create or replace function public.accept_email_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare ticket public.email_signup_tickets%rowtype;
begin
  if new.raw_app_meta_data->>'provider' = 'google' then return new; end if;
  select * into ticket from public.email_signup_tickets
    where token_hash=encode(extensions.digest(coalesce(new.raw_user_meta_data->>'signup_ticket',''),'sha256'),'hex')
      and email=lower(new.email) and expires_at>now() for update;
  if not found then raise exception 'Register through the application.' using errcode='P0403'; end if;
  insert into public.app_users(username,password_hash,role,balance,auth_user_id)
    values(ticket.username,extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),'user',25000,new.id);
  delete from public.email_signup_tickets where token_hash=ticket.token_hash;
  return new;
end $$;

-- 2. Session for a Google user. Creates the learning account on the first sign-in:
--    username from the Google email (latin letters, digits, "_" and "-"), balance 25000, role user.
--    A Google email that matches an existing confirmed email account is linked to it by Supabase Auth,
--    so that account (with its balance and history) is used.
create function public.create_oauth_session(p_auth_user_id uuid,p_token_hash text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account public.app_users%rowtype; auth_email text; base text; candidate text; created boolean:=false;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid session request'; end if;
  select u.email into auth_email from auth.users u where u.id=p_auth_user_id and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google') for share;
  if not found then raise exception 'Google account is not available.' using errcode='P0401'; end if;
  select * into account from public.app_users where auth_user_id=p_auth_user_id for update;
  if not found then
    -- Same per-IP budget as email registration: no more than 10 new accounts in 24 hours.
    if not public.take_request_slot('signup-created-day:'||p_source_hash,10,86400) then
      raise exception 'Too many new accounts from this address.' using errcode='P0429';
    end if;
    base:=lower(regexp_replace(split_part(coalesce(auth_email,''),'@',1),'[^A-Za-z0-9_-]','','g'));
    base:=left(base,24);
    if char_length(base)<6 then base:=base||'-user'; end if;
    if char_length(base)<6 then base:='google-user'; end if;
    candidate:=base;
    for attempt in 1..20 loop
      begin
        insert into public.app_users(username,password_hash,role,balance,auth_user_id)
          values(candidate,extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),'user',25000,p_auth_user_id)
          returning * into account;
        created:=true;
        exit;
      exception when unique_violation then
        -- Another account already has this username (or a concurrent first sign-in won): retry.
        select * into account from public.app_users where auth_user_id=p_auth_user_id;
        if found then exit; end if;
        candidate:=base||'-'||substr(encode(extensions.gen_random_bytes(3),'hex'),1,5);
      end;
    end loop;
    if account.id is null then raise exception 'Could not create the learning account.'; end if;
  end if;
  insert into public.app_sessions(user_id,token_hash,expires_at) values(account.id,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('created',created,'user',jsonb_build_object('id',account.id,'username',account.username,'role',account.role,'balance',account.balance));
end $$;

revoke all on function public.create_oauth_session(uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_oauth_session(uuid,text,text) to service_role;

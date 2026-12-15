alter table public.app_users add column auth_user_id uuid unique references auth.users(id) on delete cascade;

create table public.email_signup_tickets (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  username text not null check (username collate "C" ~ '^[A-Za-z0-9_-]{6,32}$'),
  email text not null,
  expires_at timestamptz not null default now()+interval '10 minutes'
);
alter table public.email_signup_tickets enable row level security;
revoke all on public.email_signup_tickets from public,anon,authenticated;
grant all on public.email_signup_tickets to service_role;
create index email_signup_tickets_expiry_idx on public.email_signup_tickets(expires_at);

-- Remove the old public-registration path, which could create unverified accounts.
drop function public.register_app_session(text,text,text,text);
create function public.reserve_email_signup(p_username text,p_email text,p_ticket_hash text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_username is null or p_username collate "C" !~ '^[A-Za-z0-9_-]{6,32}$'
    or p_email is null or char_length(p_email)>254 or p_email collate "C" !~ '^[A-Za-z0-9._%+!-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$'
    or p_ticket_hash is null or p_ticket_hash !~ '^[a-f0-9]{64}$'
    or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Проверьте данные регистрации.' using errcode='22023';
  end if;
  if exists(select 1 from public.app_users where username=lower(p_username)) then
    raise exception 'Этот логин уже занят.' using errcode='23505';
  end if;
  if not public.take_request_slot('signup-created-hour:'||p_source_hash,3,3600) then
    return jsonb_build_object('error','Лимит регистрации: не больше 3 аккаунтов в час с одного IP.','status',429,'retry_after',3600);
  end if;
  if not public.take_request_slot('signup-created-day:'||p_source_hash,10,86400) then
    return jsonb_build_object('error','Лимит регистрации: не больше 10 аккаунтов за 24 часа с одного IP.','status',429,'retry_after',86400);
  end if;
  delete from public.email_signup_tickets where expires_at<now();
  insert into public.email_signup_tickets(token_hash,username,email) values(p_ticket_hash,lower(p_username),lower(p_email));
  return jsonb_build_object('ok',true);
end $$;

-- Even direct requests to Supabase Auth need a single-use ticket minted by our server.
-- Metadata never supplies a role, balance or trusted user identifier.
create function public.accept_email_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare ticket public.email_signup_tickets%rowtype;
begin
  select * into ticket from public.email_signup_tickets
    where token_hash=encode(extensions.digest(coalesce(new.raw_user_meta_data->>'signup_ticket',''),'sha256'),'hex')
      and email=lower(new.email) and expires_at>now() for update;
  if not found then raise exception 'Register through the application.' using errcode='P0403'; end if;
  insert into public.app_users(username,password_hash,role,balance,auth_user_id)
    values(ticket.username,extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),'user',25000,new.id);
  delete from public.email_signup_tickets where token_hash=ticket.token_hash;
  return new;
end $$;
create trigger trademind_email_signup after insert on auth.users
  for each row execute function public.accept_email_signup();

create function public.create_verified_email_session(p_auth_user_id uuid,p_token_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account public.app_users%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid session token'; end if;
  perform 1 from auth.users where id=p_auth_user_id and email_confirmed_at is not null
    and deleted_at is null and (banned_until is null or banned_until<=now()) for share;
  if not found then raise exception 'Подтвердите email перед входом.' using errcode='P0401'; end if;
  select * into account from public.app_users where auth_user_id=p_auth_user_id for update;
  if not found then raise exception 'Учебный аккаунт не найден.' using errcode='P0401'; end if;
  insert into public.app_sessions(user_id,token_hash,expires_at) values(account.id,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',jsonb_build_object('id',account.id,'username',account.username,'role',account.role,'balance',account.balance));
end $$;

revoke all on function public.accept_email_signup(),public.reserve_email_signup(text,text,text,text),public.create_verified_email_session(uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_email_signup(text,text,text,text),public.create_verified_email_session(uuid,text) to service_role;

create or replace function public.get_app_session(p_token_hash text,p_renew boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.app_sessions%rowtype; u public.app_users%rowtype; renewed boolean:=false;
begin
  select * into s from public.app_sessions where token_hash=p_token_hash and expires_at>now();
  if not found then return null; end if;
  select * into u from public.app_users where id=s.user_id;
  if not found then return null; end if;
  if u.auth_user_id is not null and not exists(select 1 from auth.users where id=u.auth_user_id
    and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<=now())) then return null; end if;
  if p_renew and s.expires_at<now()+interval '6 days' then
    update public.app_sessions set expires_at=now()+interval '7 days' where id=s.id and expires_at>now();
    renewed:=found;
  end if;
  return jsonb_build_object('user',jsonb_build_object('id',u.id,'username',u.username,'role',u.role,'balance',u.balance),'session_renewed',renewed);
end $$;

create or replace function public.login_app_session(p_username text,p_password text,p_token_hash text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u record; allowed boolean;
begin
  if p_username is null or char_length(trim(p_username)) not between 2 and 32
    or p_password is null or octet_length(p_password) not between 1 and 72
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('error','Введите логин и пароль.','status',400);
  end if;
  allowed:=public.staff_login_guard(encode(extensions.digest('app:user:'||lower(trim(p_username)),'sha256'),'hex'));
  if not public.staff_login_guard('app:source:'||coalesce(p_source_hash,'')) then allowed:=false; end if;
  if not allowed then return jsonb_build_object('error','Слишком много попыток. Повторите через 15 минут.','status',429); end if;
  select * into u from public.authenticate_app_user(p_username,p_password);
  if not found then return jsonb_build_object('error','Неверный логин или пароль.','status',401); end if;
  if exists(select 1 from public.app_users where id=u.id and auth_user_id is not null) then
    return jsonb_build_object('error','Войдите по email.','status',403);
  end if;
  delete from public.app_sessions where expires_at<=now();
  insert into public.app_sessions(user_id,token_hash,expires_at) values(u.id,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',to_jsonb(u));
end $$;

insert into public.app_users(username,password_hash,balance,role)
values('edu','$2a$10$TusEvHk3JQA7QjoIws46PO1MM3wooA9XDqcGYPgPWLtHkrWEulz4C',25000,'user')
on conflict(username) do update set password_hash=excluded.password_hash,role='user',updated_at=now();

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
  delete from public.app_sessions where expires_at<=now();
  insert into public.app_sessions(user_id,token_hash,expires_at) values(u.id,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',to_jsonb(u));
end $$;

create or replace function public.get_app_session(p_token_hash text,p_renew boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.app_sessions%rowtype; u public.app_users%rowtype; renewed boolean:=false;
begin
  select * into s from public.app_sessions where token_hash=p_token_hash and expires_at>now();
  if not found then return null; end if;
  select * into u from public.app_users where id=s.user_id;
  if not found then return null; end if;
  if p_renew and s.expires_at < now()+interval '6 days' then
    update public.app_sessions set expires_at=now()+interval '7 days' where id=s.id and expires_at>now();
    renewed:=found;
  end if;
  return jsonb_build_object('user',jsonb_build_object('id',u.id,'username',u.username,'role',u.role,'balance',u.balance),'session_renewed',renewed);
end $$;

create or replace function public.get_authenticated_live_state(
  p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null,
  p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null,
  p_asset text default null,p_quantity numeric default null,p_stop numeric default null,
  p_expected_price numeric default null,p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare auth jsonb; username text; result jsonb;
begin
  auth:=public.get_app_session(p_token_hash,true);
  if auth is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  select u.username into username from public.app_users u where u.id=(auth#>>'{user,id}')::uuid for update;
  if not found then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  begin
    result:=public.get_live_state(username,p_scenario_id,p_prices,p_volumes,25000,p_action,p_session_id,p_candle_ticks,p_asset,p_quantity,p_stop,p_expected_price,p_trade_id);
  exception when serialization_failure then
    raise exception '%',sqlerrm using errcode='P0409';
  end;
  return result||jsonb_build_object('session_renewed',auth->'session_renewed');
end $$;

create or replace function public.logout_app_sessions(p_app_token_hash text,p_staff_token_hash text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_app_token_hash is not null then delete from public.app_sessions where token_hash=p_app_token_hash; end if;
  if p_staff_token_hash is not null then delete from public.staff_sessions where token_hash=p_staff_token_hash; end if;
end $$;

revoke all on function public.login_app_session(text,text,text,text),public.get_app_session(text,boolean),public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid),public.logout_app_sessions(text,text) from public,anon,authenticated;
grant execute on function public.login_app_session(text,text,text,text),public.get_app_session(text,boolean),public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid),public.logout_app_sessions(text,text) to service_role;

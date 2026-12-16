-- TradeMind schema. Run once in Supabase SQL Editor as the project owner.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  username text unique not null check (char_length(username) between 2 and 32),
  password_hash text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  balance numeric(18, 2) not null default 0 check (balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists app_sessions_user_id_idx on public.app_sessions(user_id);
create index if not exists app_sessions_expires_at_idx on public.app_sessions(expires_at);

-- Unused legacy lesson tables are not created in fresh installations.

create table if not exists public.simulation_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  scenario_id text not null,
  starting_balance numeric(18, 2) not null,
  current_balance numeric(18, 2) not null,
  current_candle_index integer not null default 0 check (current_candle_index >= 0),
  candles jsonb,
  market_source text not null default 'fallback' check (market_source in ('binance', 'fallback')),
  status text not null default 'active' check (status in ('active', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade installations created from the previous schema without dropping
-- their rows. Existing legacy session rows keep their original user ids; new
-- app sessions are validated against app_users.
alter table public.simulation_sessions add column if not exists scenario_id text;
alter table public.simulation_sessions add column if not exists starting_balance numeric(18, 2) not null default 0;
alter table public.simulation_sessions add column if not exists current_balance numeric(18, 2) not null default 0;
alter table public.simulation_sessions add column if not exists current_candle_index integer not null default 0;
alter table public.simulation_sessions add column if not exists status text not null default 'active';
alter table public.simulation_sessions add column if not exists updated_at timestamptz not null default now();
alter table public.simulation_sessions drop constraint if exists simulation_sessions_user_id_fkey;
do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'simulation_sessions_app_user_id_fkey'
      and conrelid = 'public.simulation_sessions'::regclass
  ) then
    alter table public.simulation_sessions
      add constraint simulation_sessions_app_user_id_fkey
      foreign key (user_id) references public.app_users(id) on delete cascade not valid;
  end if;
end $$;
create index if not exists simulation_sessions_user_scenario_idx
  on public.simulation_sessions(user_id, scenario_id, status);
create unique index if not exists simulation_sessions_one_active_per_scenario_idx
  on public.simulation_sessions(user_id, scenario_id) where status = 'active';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'simulation_sessions_candle_index_nonnegative' and conrelid = 'public.simulation_sessions'::regclass) then
    alter table public.simulation_sessions add constraint simulation_sessions_candle_index_nonnegative check (current_candle_index >= 0);
  end if;
end $$;

create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.simulation_sessions(id) on delete cascade,
  user_id uuid references public.app_users(id) on delete cascade,
  scenario_id text,
  asset_symbol text not null,
  side text not null check (side in ('buy', 'sell')),
  entry_price numeric not null,
  quantity numeric not null check (quantity > 0),
  entry_candle_index integer not null default 0 check (entry_candle_index >= 0),
  stop_loss numeric,
  risk_percent numeric not null default 0,
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  exit_price numeric,
  realized_pnl numeric,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
alter table public.trades add column if not exists user_id uuid references public.app_users(id) on delete cascade;
alter table public.trades add column if not exists scenario_id text;
alter table public.trades add column if not exists entry_candle_index integer not null default 0;
alter table public.trades add column if not exists status text not null default 'open';
alter table public.trades add column if not exists exit_price numeric;
alter table public.trades add column if not exists realized_pnl numeric;
alter table public.trades add column if not exists closed_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trades_quantity_positive_check' and conrelid = 'public.trades'::regclass) then
    alter table public.trades add constraint trades_quantity_positive_check check (quantity > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'trades_entry_candle_index_nonnegative' and conrelid = 'public.trades'::regclass) then
    alter table public.trades add constraint trades_entry_candle_index_nonnegative check (entry_candle_index >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'trades_status_values_check' and conrelid = 'public.trades'::regclass) then
    alter table public.trades add constraint trades_status_values_check check (status in ('open', 'closed', 'cancelled'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'simulation_sessions_status_values_check' and conrelid = 'public.simulation_sessions'::regclass) then
    alter table public.simulation_sessions add constraint simulation_sessions_status_values_check check (status in ('active', 'closed'));
  end if;
end $$;
create index if not exists trades_user_created_idx on public.trades(user_id, created_at desc);
create index if not exists trades_session_created_idx on public.trades(session_id, created_at desc);

create or replace function public.set_app_user_password(
  p_username text,
  p_password text,
  p_balance numeric default 0,
  p_role text default 'user'
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_username is null or char_length(trim(p_username)) not between 2 and 32 then
    raise exception 'username must contain 2 to 32 characters';
  end if;
  if p_password is null or octet_length(p_password) > 72 then
    raise exception 'password must contain 1 to 72 bytes';
  end if;
  if p_balance is null or p_balance < 0 then raise exception 'balance must be non-negative'; end if;
  if p_role is null or p_role not in ('user', 'admin') then raise exception 'invalid role'; end if;

  insert into public.app_users (username, password_hash, balance, role)
  values (lower(trim(p_username)), extensions.crypt(p_password, extensions.gen_salt('bf', 10)), p_balance, p_role)
  on conflict (username) do update
    set password_hash = excluded.password_hash,
        balance = excluded.balance,
        role = excluded.role,
        updated_at = now();
end;
$$;

create or replace function public.authenticate_app_user(p_username text, p_password text)
returns table(id uuid, username text, role text, balance numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user public.app_users%rowtype;
  v_exists boolean;
  v_hash text;
  v_candidate text;
begin
  select u.* into v_user from public.app_users as u where u.username = lower(trim(coalesce(p_username, '')));
  v_exists := found;
  -- A valid fixed-cost bcrypt salt is used for missing usernames so both
  -- paths perform the same password-hash operation.
  v_hash := coalesce(v_user.password_hash, '$2a$10$' || repeat('.', 22));
  v_candidate := extensions.crypt(coalesce(p_password, ''), v_hash);

  if v_exists and v_candidate = v_user.password_hash then
    return query select v_user.id, v_user.username, v_user.role, v_user.balance;
  end if;
end;
$$;

create or replace function public.create_app_user(
  p_username text, p_password text, p_balance numeric, p_role text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_user public.app_users%rowtype;
begin
  if p_username is null or char_length(trim(p_username)) not between 2 and 32 then raise exception 'invalid username'; end if;
  if p_password is null or char_length(p_password) < 1 or octet_length(p_password) > 72 then raise exception 'invalid password'; end if;
  if p_balance is null or p_balance < 0 then raise exception 'invalid balance'; end if;
  if p_role is null or p_role not in ('user', 'admin') then raise exception 'invalid role'; end if;

  insert into public.app_users (username, password_hash, balance, role)
  values (lower(trim(p_username)), extensions.crypt(p_password, extensions.gen_salt('bf', 10)), p_balance, p_role)
  returning * into v_user;
  return jsonb_build_object('id', v_user.id, 'username', v_user.username, 'role', v_user.role,
    'balance', v_user.balance, 'created_at', v_user.created_at, 'updated_at', v_user.updated_at);
end;
$$;

create or replace function public.update_app_user(
  p_user_id uuid, p_username text default null, p_password text default null,
  p_balance numeric default null, p_role text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_user public.app_users%rowtype;
begin
  if p_username is not null and char_length(trim(p_username)) not between 2 and 32 then raise exception 'invalid username'; end if;
  if p_password is not null and (char_length(p_password) < 1 or octet_length(p_password) > 72) then raise exception 'invalid password'; end if;
  if p_balance is not null and p_balance < 0 then raise exception 'invalid balance'; end if;
  if p_role is not null and p_role not in ('user', 'admin') then raise exception 'invalid role'; end if;

  update public.app_users
     set username = coalesce(lower(trim(p_username)), username),
         password_hash = case when p_password is null then password_hash else extensions.crypt(p_password, extensions.gen_salt('bf', 10)) end,
         balance = coalesce(p_balance, balance),
         role = coalesce(p_role, role),
         updated_at = now()
   where id = p_user_id
   returning * into v_user;
  if not found then raise exception 'user not found' using errcode = 'P0002'; end if;
  if p_password is not null then delete from public.app_sessions where user_id = p_user_id; end if;

  return jsonb_build_object('id', v_user.id, 'username', v_user.username, 'role', v_user.role,
    'balance', v_user.balance, 'created_at', v_user.created_at, 'updated_at', v_user.updated_at);
end;
$$;

drop function if exists public.place_trade(uuid, uuid, text, text, text, numeric, numeric, numeric);
create or replace function public.place_trade(
  p_user_id uuid,
  p_session_id uuid,
  p_scenario_id text,
  p_asset text,
  p_side text,
  p_entry numeric,
  p_quantity numeric,
  p_stop numeric,
  p_candle_index integer
) returns public.trades
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user public.app_users%rowtype;
  v_session public.simulation_sessions%rowtype;
  v_notional numeric;
  v_delta numeric;
  v_risk numeric;
  v_trade public.trades%rowtype;
begin
  if p_side is null or p_side not in ('buy', 'sell') then raise exception 'invalid side'; end if;
  if p_quantity is null or p_quantity::text in ('NaN', 'Infinity', '-Infinity') or p_quantity < 0.01
     or p_entry is null or p_entry::text in ('NaN', 'Infinity', '-Infinity') or p_entry <= 0 then
    raise exception 'quantity and price must be positive';
  end if;
  if p_stop is not null and (p_stop::text in ('NaN', 'Infinity', '-Infinity')
     or (p_side = 'buy' and p_stop >= p_entry) or (p_side = 'sell' and p_stop <= p_entry)) then
    raise exception 'stop loss is on the wrong side of the entry price';
  end if;

  select * into v_user from public.app_users where id = p_user_id for update;
  if not found then raise exception 'user not found'; end if;
  select * into v_session from public.simulation_sessions
   where id = p_session_id and user_id = p_user_id and scenario_id = p_scenario_id and status = 'active'
   for update;
  if not found then raise exception 'simulation session not found'; end if;
  if v_session.current_candle_index <> p_candle_index then
    raise exception 'simulation price changed; refresh before opening a trade' using errcode = '40001';
  end if;

  v_notional := round(p_entry * p_quantity, 2);
  if v_user.balance < v_notional then
    raise exception 'insufficient funds: need %, available %', v_notional, v_user.balance using errcode = 'P0001';
  end if;

  -- Long opens spend cash; shorts receive sale proceeds after a full-notional
  -- margin check. Closing uses the opposite cash flow; realized P&L is stored
  -- for the journal and is not added a second time to the balance.
  v_delta := case when p_side = 'buy' then -v_notional else v_notional end;
  v_risk := round((case when p_stop is null then v_notional else abs(p_entry - p_stop) * p_quantity end)
    / nullif(v_user.balance, 0) * 100, 4);

  insert into public.trades (user_id, session_id, scenario_id, asset_symbol, side, entry_price, quantity, entry_candle_index, stop_loss, risk_percent)
  values (p_user_id, p_session_id, p_scenario_id, p_asset, p_side, p_entry, p_quantity, p_candle_index, p_stop, coalesce(v_risk, 0))
  returning * into v_trade;

  update public.app_users set balance = balance + v_delta, updated_at = now() where id = p_user_id returning * into v_user;
  update public.simulation_sessions set current_balance = v_user.balance, updated_at = now() where id = p_session_id;
  return v_trade;
end;
$$;

create or replace function public.advance_simulation_session(
  p_user_id uuid,
  p_session_id uuid,
  p_last_candle_index integer
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.simulation_sessions%rowtype;
begin
  if p_last_candle_index is null or p_last_candle_index < 0 then
    raise exception 'last candle index must be non-negative';
  end if;
  select * into v_session from public.simulation_sessions
   where id = p_session_id and user_id = p_user_id and status = 'active'
   for update;
  if not found then raise exception 'simulation session not found'; end if;
  if v_session.current_candle_index < p_last_candle_index then
    update public.simulation_sessions
       set current_candle_index = current_candle_index + 1, updated_at = now()
     where id = p_session_id
     returning * into v_session;
  end if;
  return v_session.current_candle_index;
end;
$$;

create or replace function public.restart_simulation_session(p_user_id uuid, p_session_id uuid)
returns table(new_session_id uuid, current_candle_index integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user public.app_users%rowtype;
  v_session public.simulation_sessions%rowtype;
  v_new public.simulation_sessions%rowtype;
begin
  select * into v_user from public.app_users where id = p_user_id for update;
  if not found then raise exception 'user not found'; end if;
  select * into v_session from public.simulation_sessions
   where id = p_session_id and user_id = p_user_id and status = 'active'
   for update;
  if not found then raise exception 'simulation session not found'; end if;
  if exists (select 1 from public.trades where session_id = p_session_id and status = 'open') then
    raise exception 'close all open trades before restarting';
  end if;

  update public.simulation_sessions set status = 'closed', updated_at = now() where id = p_session_id;
  insert into public.simulation_sessions (user_id, scenario_id, starting_balance, current_balance, current_candle_index, status)
  values (p_user_id, v_session.scenario_id, v_user.balance, v_user.balance, 0, 'active')
  returning * into v_new;
  return query select v_new.id, v_new.current_candle_index;
end;
$$;

create or replace function public.close_trade(p_user_id uuid, p_trade_id uuid, p_exit numeric)
returns public.trades
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_user public.app_users%rowtype;
  v_trade public.trades%rowtype;
  v_pnl numeric;
  v_cash numeric;
begin
  if p_exit is null or p_exit::text in ('NaN', 'Infinity', '-Infinity') or p_exit <= 0 then raise exception 'exit price must be positive'; end if;
  select user_id into v_owner from public.trades where id = p_trade_id;
  if not found or v_owner <> p_user_id then raise exception 'trade not found' using errcode = 'P0002'; end if;

  select * into v_user from public.app_users where id = p_user_id for update;
  if not found then raise exception 'user not found'; end if;
  select * into v_trade from public.trades where id = p_trade_id and user_id = p_user_id for update;
  if not found then raise exception 'trade not found' using errcode = 'P0002'; end if;
  if v_trade.status <> 'open' then raise exception 'trade is not open'; end if;

  if v_trade.side = 'buy' then
    v_pnl := round((p_exit - v_trade.entry_price) * v_trade.quantity, 2);
    v_cash := round(p_exit * v_trade.quantity, 2);
  else
    v_pnl := round((v_trade.entry_price - p_exit) * v_trade.quantity, 2);
    v_cash := -round(p_exit * v_trade.quantity, 2);
  end if;
  if v_user.balance + v_cash < 0 then raise exception 'insufficient funds to close position'; end if;

  update public.trades
     set status = 'closed', exit_price = p_exit, realized_pnl = v_pnl, closed_at = now()
   where id = p_trade_id
   returning * into v_trade;
  update public.app_users set balance = balance + v_cash, updated_at = now() where id = p_user_id returning * into v_user;
  update public.simulation_sessions set current_balance = v_user.balance, updated_at = now() where id = v_trade.session_id;
  return v_trade;
end;
$$;

-- Keep every public table behind service-side route handlers. RLS is enabled
-- including any retained legacy tables; there are deliberately no client policies.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on table public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.app_users, public.app_sessions, public.simulation_sessions, public.trades to service_role;

revoke all on function public.set_app_user_password(text, text, numeric, text) from public, anon, authenticated, service_role;
revoke all on function public.authenticate_app_user(text, text) from public, anon, authenticated;
revoke all on function public.create_app_user(text, text, numeric, text) from public, anon, authenticated;
revoke all on function public.update_app_user(uuid, text, text, numeric, text) from public, anon, authenticated;
revoke all on function public.place_trade(uuid, uuid, text, text, text, numeric, numeric, numeric, integer) from public, anon, authenticated;
revoke all on function public.advance_simulation_session(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.restart_simulation_session(uuid, uuid) from public, anon, authenticated;
revoke all on function public.close_trade(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.authenticate_app_user(text, text) to service_role;
grant execute on function public.create_app_user(text, text, numeric, text) to service_role;
grant execute on function public.update_app_user(uuid, text, text, numeric, text) to service_role;
grant execute on function public.place_trade(uuid, uuid, text, text, text, numeric, numeric, numeric, integer) to service_role;
grant execute on function public.advance_simulation_session(uuid, uuid, integer) to service_role;
grant execute on function public.restart_simulation_session(uuid, uuid) to service_role;
grant execute on function public.close_trade(uuid, uuid, numeric) to service_role;
alter table public.simulation_sessions
  add column if not exists candles jsonb,
  add column if not exists market_source text not null default 'fallback';

create or replace function public.restart_simulation_session(p_user_id uuid, p_session_id uuid, p_candles jsonb, p_market_source text)
returns table(new_session_id uuid, current_candle_index integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_user public.app_users%rowtype;
  v_session public.simulation_sessions%rowtype;
  v_new public.simulation_sessions%rowtype;
begin
  if jsonb_typeof(p_candles) is distinct from 'array' or jsonb_array_length(p_candles) < 2 then
    raise exception 'a scenario needs at least two candles';
  end if;
  if p_market_source not in ('binance', 'fallback') then raise exception 'invalid market source'; end if;
  select * into v_user from public.app_users where id = p_user_id for update;
  if not found then raise exception 'user not found'; end if;
  select * into v_session from public.simulation_sessions
   where id = p_session_id and user_id = p_user_id and status = 'active' for update;
  if not found then raise exception 'simulation session not found'; end if;
  if exists (select 1 from public.trades where session_id = p_session_id and status = 'open') then
    raise exception 'close all open trades before restarting';
  end if;
  update public.simulation_sessions set status = 'closed', updated_at = now() where id = p_session_id;
  insert into public.simulation_sessions (user_id, scenario_id, starting_balance, current_balance, current_candle_index, candles, market_source, status)
  values (p_user_id, v_session.scenario_id, v_user.balance, v_user.balance, 0, p_candles, p_market_source, 'active')
  returning * into v_new;
  return query select v_new.id, v_new.current_candle_index;
end;
$$;

create or replace function public.advance_simulation_session_atomic(p_user_id uuid, p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user public.app_users%rowtype;
  v_session public.simulation_sessions%rowtype;
  v_trade public.trades%rowtype;
  v_candle jsonb;
  v_stopped jsonb := '[]'::jsonb;
  v_previous_index integer;
  v_next_index integer;
  v_stop numeric;
  v_open numeric;
  v_low numeric;
  v_high numeric;
  v_exit numeric;
  v_pnl numeric;
  v_cash numeric;
  v_closed_at timestamptz;
begin
  select * into v_user from public.app_users where id = p_user_id for update;
  if not found then raise exception 'user not found'; end if;
  select * into v_session from public.simulation_sessions
   where id = p_session_id and user_id = p_user_id and status = 'active' for update;
  if not found then raise exception 'simulation session not found'; end if;
  if jsonb_typeof(v_session.candles) is distinct from 'array' or jsonb_array_length(v_session.candles) < 2 then
    raise exception 'simulation candle snapshot is missing';
  end if;
  v_previous_index := v_session.current_candle_index;
  v_next_index := least(v_previous_index + 1, jsonb_array_length(v_session.candles) - 1);
  if v_next_index > v_previous_index then
    v_session.current_candle_index := v_next_index;
    v_candle := v_session.candles -> v_next_index;
    v_open := (v_candle ->> 'open')::numeric;
    v_low := (v_candle ->> 'low')::numeric;
    v_high := (v_candle ->> 'high')::numeric;

    for v_trade in select * from public.trades
      where session_id = p_session_id and user_id = p_user_id and status = 'open'
        and stop_loss is not null and entry_candle_index < v_next_index
      for update loop
      v_stop := v_trade.stop_loss;
      v_exit := null;
      if v_trade.side = 'buy' and v_low <= v_stop then
        v_exit := case when v_open <= v_stop then v_open else v_stop end;
      elsif v_trade.side = 'sell' and v_high >= v_stop then
        v_exit := case when v_open >= v_stop then v_open else v_stop end;
      end if;
      if v_exit is null then continue; end if;

      v_pnl := round(case when v_trade.side = 'buy'
        then (v_exit - v_trade.entry_price) * v_trade.quantity
        else (v_trade.entry_price - v_exit) * v_trade.quantity end, 2);
      v_cash := round(case when v_trade.side = 'buy'
        then v_exit * v_trade.quantity
        else -v_exit * v_trade.quantity end, 2);
      if v_user.balance + v_cash < 0 then raise exception 'insufficient funds to close position'; end if;
      v_closed_at := now();
      update public.trades set status = 'closed', exit_price = v_exit,
        realized_pnl = v_pnl, closed_at = v_closed_at where id = v_trade.id;
      v_user.balance := round(v_user.balance + v_cash, 2);
      v_stopped := v_stopped || jsonb_build_array(jsonb_build_object(
        'trade_id', v_trade.id,
        'exit_price', v_exit,
        'realized_pnl', v_pnl,
        'closed_at', v_closed_at
      ));
    end loop;
    if jsonb_array_length(v_stopped) > 0 then
      update public.app_users set balance = v_user.balance, updated_at = now() where id = p_user_id;
    end if;
    update public.simulation_sessions set current_candle_index = v_next_index,
      current_balance = v_user.balance, updated_at = now() where id = p_session_id;
  else
    v_candle := v_session.candles -> v_next_index;
  end if;
  return jsonb_build_object(
    'candle_index', v_next_index,
    'candle', v_candle,
    'advanced', v_next_index > v_previous_index,
    'stopped_trades', v_stopped,
    'balance', v_user.balance
  );
end;
$$;

revoke all on function public.restart_simulation_session(uuid, uuid, jsonb, text) from public, anon, authenticated, service_role;
revoke all on function public.advance_simulation_session_atomic(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.restart_simulation_session(uuid, uuid, jsonb, text) to service_role;
grant execute on function public.advance_simulation_session_atomic(uuid, uuid) to service_role;

alter table public.app_users add column if not exists demo_reset_at timestamptz;

create or replace function public.reset_demo_account(p_user_id uuid, p_balance numeric)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reset_at timestamptz;
  v_balance numeric;
begin
  if p_balance is null or p_balance::text in ('NaN', 'Infinity', '-Infinity')
    or p_balance <= 0 or p_balance > 1000000000000 then
    raise exception 'invalid demo balance';
  end if;

  -- Serialize resets with the existing trade and simulation RPCs.
  perform 1 from public.app_users where id = p_user_id for update;
  if not found then raise exception 'demo user not found'; end if;

  v_reset_at := clock_timestamp();
  update public.trades
     set status = 'cancelled', closed_at = v_reset_at
   where user_id = p_user_id and status = 'open';

  update public.simulation_sessions
     set status = 'closed', updated_at = v_reset_at
   where user_id = p_user_id and status = 'active';

  update public.app_users
     set balance = p_balance, demo_reset_at = v_reset_at, updated_at = v_reset_at
   where id = p_user_id
   returning balance into v_balance;

  return v_balance;
end;
$$;

revoke all on function public.reset_demo_account(uuid, numeric) from public, anon, authenticated;
grant execute on function public.reset_demo_account(uuid, numeric) to service_role;

alter table public.simulation_sessions
  add column if not exists price_path jsonb,
  add column if not exists volume_path jsonb,
  add column if not exists candle_ticks integer not null default 15 check (candle_ticks in (1, 3, 15)),
  add column if not exists path_started_at timestamptz,
  add column if not exists path_paused_at timestamptz,
  add column if not exists path_paused_seconds numeric not null default 0 check (path_paused_seconds >= 0),
  add column if not exists last_processed_tick integer not null default 0,
  add column if not exists candle_segments jsonb not null default '[{"start_tick":0,"start_index":0,"candle_ticks":15}]';
alter table public.simulation_sessions drop constraint if exists simulation_sessions_status_check;
alter table public.simulation_sessions drop constraint if exists simulation_sessions_status_values_check;
alter table public.simulation_sessions add constraint simulation_sessions_status_check check (status in ('active', 'closed', 'completed'));
alter table public.simulation_sessions drop constraint if exists simulation_sessions_market_source_check;
alter table public.simulation_sessions add constraint simulation_sessions_market_source_check check (market_source in ('binance', 'fallback', 'random'));

do $$
declare s record; t record; price numeric;
begin
  for s in select * from public.simulation_sessions where status = 'active' and price_path is null order by user_id, id loop
    price := (s.candles -> -1 ->> 'close')::numeric;
    for t in select * from public.trades where session_id = s.id and status = 'open' order by side, id loop
      if price is null then raise exception 'Legacy session has no exit price'; end if;
      perform public.close_trade(s.user_id, t.id, price);
    end loop;
    update public.simulation_sessions set status = 'completed', updated_at = now() where id = s.id;
  end loop;
end $$;

create or replace function public.live_tick(p_session public.simulation_sessions, p_now timestamptz)
returns integer language sql stable set search_path = '' as $$
  select greatest(0, least(jsonb_array_length(p_session.price_path) - 1,
    floor(extract(epoch from (coalesce(p_session.path_paused_at, p_now) - p_session.path_started_at))
      - p_session.path_paused_seconds)::integer));
$$;

create or replace function public.process_live_session(p_user_id uuid, p_session_id uuid, p_now timestamptz)
returns public.simulation_sessions language plpgsql security definer set search_path = '' as $$
declare s public.simulation_sessions%rowtype; t record; k integer; tick integer; price numeric; previous numeric;
begin
  perform 1 from public.app_users where id = p_user_id for update;
  select * into s from public.simulation_sessions where id = p_session_id and user_id = p_user_id and price_path is not null for update;
  if not found then raise exception 'Сеанс не найден.' using errcode = 'P0002'; end if;
  tick := public.live_tick(s, p_now);
  for k in (s.last_processed_tick + 1)..tick loop
    price := (s.price_path ->> k)::numeric;
    previous := (s.price_path ->> greatest(0, k - 1))::numeric;
    for t in select * from public.trades where session_id = s.id and status = 'open' and stop_loss is not null
      and ((side = 'buy' and price <= stop_loss) or (side = 'sell' and price >= stop_loss)) order by created_at, id loop
      perform public.close_trade(p_user_id, t.id,
        case when t.side = 'buy' then least(previous, t.stop_loss) else greatest(previous, t.stop_loss) end);
    end loop;
  end loop;
  update public.simulation_sessions set last_processed_tick = tick, updated_at = p_now where id = s.id returning * into s;
  return s;
end $$;

create or replace function public.get_live_state(
  p_username text, p_scenario_id text,
  p_prices jsonb default null, p_volumes jsonb default null, p_initial_balance numeric default 25000,
  p_action text default 'get', p_session_id uuid default null, p_candle_ticks integer default null,
  p_asset text default null, p_quantity numeric default null, p_stop numeric default null,
  p_expected_price numeric default null, p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.app_users%rowtype; s public.simulation_sessions%rowtype; t public.trades%rowtype;
  v_now timestamptz := clock_timestamp(); tick integer; price numeric; balance numeric; cash numeric; risk numeric;
  segment jsonb; segments jsonb; start_tick integer; start_index integer; current_index integer;
  closed jsonb; forming jsonb; all_trades jsonb; result_trade jsonb; changed boolean := false;
begin
  if p_action not in ('get','pause','resume','speed','restart','buy','sell','close') then raise exception 'Неизвестное действие.'; end if;
  if p_scenario_id not in ('uptrend-basics','false-breakout','panic-selloff') then raise exception 'Сценарий не найден.'; end if;
  select * into u from public.app_users where username = p_username for update;
  if not found then
    insert into public.app_users(username,password_hash,balance,role)
    values(p_username, extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),p_initial_balance,'user')
    on conflict (username) do nothing;
    select * into u from public.app_users where username = p_username for update;
  end if;
  v_now := clock_timestamp();
  select * into s from public.simulation_sessions where user_id = u.id and scenario_id = p_scenario_id and status = 'active' for update;
  if found then
    if p_session_id is not null and s.id <> p_session_id and p_action <> 'get' then
      raise exception 'Сеанс изменился. Повторите действие.' using errcode = '40001';
    end if;
    s := public.process_live_session(u.id, s.id, v_now);
    tick := public.live_tick(s,v_now);
    price := (s.price_path ->> tick)::numeric;
    if p_action = 'restart' then
      for t in select * from public.trades where session_id = s.id and status = 'open' order by side, created_at, id loop
        perform public.close_trade(u.id,t.id,price);
      end loop;
      update public.simulation_sessions set status = 'completed', updated_at = v_now where id = s.id;
      s := null;
    end if;
  elsif p_action not in ('get','restart') then
    raise exception 'Сеанс изменился. Обновите экран.' using errcode = '40001';
  end if;
  if s.id is null then
    if p_prices is null or p_volumes is null then raise exception 'Требуется новый путь.' using errcode = 'P0002'; end if;
    if jsonb_typeof(p_prices) <> 'array' or jsonb_array_length(p_prices) <> 1800
      or jsonb_typeof(p_volumes) <> 'array' or jsonb_array_length(p_volumes) <> 1800 then raise exception 'Некорректный путь.'; end if;
    if exists(select 1 from jsonb_array_elements_text(p_prices) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity'))
      or exists(select 1 from jsonb_array_elements_text(p_volumes) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity')) then raise exception 'Некорректные тики.'; end if;
    select a.balance into balance from public.app_users a where id = u.id;
    insert into public.simulation_sessions(user_id,scenario_id,starting_balance,current_balance,market_source,price_path,volume_path,path_started_at)
    values(u.id,p_scenario_id,balance,balance,'random',p_prices,p_volumes,v_now) returning * into s;
    changed := true;
  end if;
  tick := public.live_tick(s,v_now);
  price := (s.price_path ->> tick)::numeric;
  select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
  current_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
  if p_action = 'pause' and s.path_paused_at is null then
    update public.simulation_sessions set path_paused_at = v_now where id = s.id returning * into s;
  elsif p_action = 'resume' and s.path_paused_at is not null then
    update public.simulation_sessions set path_paused_seconds = path_paused_seconds + extract(epoch from (v_now-path_paused_at)),
      path_paused_at = null where id = s.id returning * into s;
  elsif p_action = 'speed' then
    if p_candle_ticks is null or p_candle_ticks not in (1,3,15) then raise exception 'Выберите 1, 3 или 15 секунд.'; end if;
    select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
    start_tick := (segment->>'start_tick')::integer + ((tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer)*(segment->>'candle_ticks')::integer;
    start_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
    select coalesce(jsonb_agg(x order by (x->>'start_tick')::integer),'[]') into segments from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer < start_tick;
    segments := segments || jsonb_build_array(jsonb_build_object('start_tick',start_tick,'start_index',start_index,'candle_ticks',p_candle_ticks));
    update public.simulation_sessions set candle_ticks = p_candle_ticks, candle_segments = segments where id = s.id returning * into s;
  elsif p_action in ('buy','sell') then
    if tick >= jsonb_array_length(s.price_path)-1 then raise exception 'Сеанс завершён.' using errcode = '40001'; end if;
    if p_expected_price is null or p_expected_price <= 0 or p_expected_price::text in ('NaN','Infinity','-Infinity')
      or abs(price-p_expected_price)/price > 0.005 then raise exception 'Цена изменилась, повторите.' using errcode = '40001'; end if;
    if p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity < 0.01 or p_quantity > 1000000000 then raise exception 'Размер позиции должен быть не меньше 0.01.'; end if;
    if p_stop is not null and (p_stop::text in ('NaN','Infinity','-Infinity') or p_stop <= 0
      or (p_action='buy' and p_stop >= price) or (p_action='sell' and p_stop <= price)) then raise exception 'Стоп-лосс должен быть по правильную сторону цены входа.'; end if;
    select a.balance into balance from public.app_users a where id=u.id;
    cash := round(price*p_quantity,2);
    if cash > balance then raise exception 'Недостаточно средств: нужно $%, доступно $%.',cash,balance using errcode = 'P0001'; end if;
    risk := case when balance > 0 then coalesce(abs(price-p_stop)*p_quantity,price*p_quantity)/balance*100 else 0 end;
    insert into public.trades(user_id,session_id,scenario_id,asset_symbol,side,entry_price,quantity,stop_loss,risk_percent,entry_candle_index)
    values(u.id,s.id,p_scenario_id,p_asset,p_action,price,p_quantity,p_stop,risk,current_index) returning * into t;
    update public.app_users as account set balance=account.balance+case when p_action='buy' then -cash else cash end, updated_at=v_now where id=u.id;
    result_trade := to_jsonb(t);
  elsif p_action = 'close' then
    select * into t from public.trades where id=p_trade_id and user_id=u.id and session_id=s.id;
    if not found then raise exception 'Позиция не найдена.'; end if;
    if t.status='open' then t := public.close_trade(u.id,t.id,price); end if;
    result_trade := to_jsonb(t);
  end if;
  select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
  current_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
  with ticks as (
    select k, (s.price_path->>k)::numeric p,(s.volume_path->>k)::numeric v,
      (seg->>'start_index')::integer+(k-(seg->>'start_tick')::integer)/(seg->>'candle_ticks')::integer idx
    from generate_series(0,tick) k
    cross join lateral (select x seg from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer<=k order by (x->>'start_tick')::integer desc limit 1) z
  ), bars as (
    select idx,min(k) first_tick,(array_agg(p order by k))[1] o,max(p) h,min(p) l,(array_agg(p order by k desc))[1] c,sum(v) volume from ticks group by idx
  ), candles as (
    select idx,jsonb_build_object('time',to_char(s.path_started_at+first_tick*interval '1 second','HH24:MI:SS'),
      'tick',first_tick,'open',o,'high',h,'low',l,'close',c,'volume',volume) candle from bars where idx >= current_index-119
  ) select coalesce(jsonb_agg(candle order by idx) filter(where idx<current_index),'[]'),
      (jsonb_agg(candle order by idx desc)->0) into closed,forming from candles;
  select coalesce(jsonb_agg(to_jsonb(tr) order by tr.created_at desc,tr.id),'[]') into all_trades from public.trades tr
    where tr.user_id=u.id and tr.scenario_id=p_scenario_id and (u.demo_reset_at is null or tr.created_at>u.demo_reset_at);
  select a.balance into balance from public.app_users a where id=u.id;
  update public.simulation_sessions set current_candle_index=current_index,current_balance=balance where id=s.id;
  return jsonb_build_object('session_id',s.id,'scenario_id',p_scenario_id,'candle_index',current_index,
    'current_price',price,'current_tick',tick,'total_ticks',jsonb_array_length(s.price_path),
    'total_candles',(segment->>'start_index')::integer+ceil((jsonb_array_length(s.price_path)-(segment->>'start_tick')::integer)::numeric/s.candle_ticks),
    'closed_candles',closed,'forming_candle',forming,'candles',closed||jsonb_build_array(forming),
    'trades',all_trades,'open_trades',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(all_trades) x where x->>'status'='open'),
    'balance',balance,'market_source','random','snapshot_at',v_now,'paused',s.path_paused_at is not null,
    'candle_ticks',s.candle_ticks,'status',case when tick>=jsonb_array_length(s.price_path)-1 then 'completed' else 'active' end,
    'trade',result_trade,'restarted',changed);
end $$;

revoke all on function public.live_tick(public.simulation_sessions,timestamptz) from public,anon,authenticated;
revoke all on function public.process_live_session(uuid,uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.get_live_state(text,text,jsonb,jsonb,numeric,text,uuid,integer,text,numeric,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.get_live_state(text,text,jsonb,jsonb,numeric,text,uuid,integer,text,numeric,numeric,numeric,uuid) to service_role;

alter table public.simulation_sessions drop constraint if exists simulation_sessions_candle_ticks_check;
alter table public.simulation_sessions add constraint simulation_sessions_candle_ticks_check check (candle_ticks in (1,3,5,15));

create or replace function public.get_live_state(
  p_username text, p_scenario_id text,
  p_prices jsonb default null, p_volumes jsonb default null, p_initial_balance numeric default 25000,
  p_action text default 'get', p_session_id uuid default null, p_candle_ticks integer default null,
  p_asset text default null, p_quantity numeric default null, p_stop numeric default null,
  p_expected_price numeric default null, p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.app_users%rowtype; s public.simulation_sessions%rowtype; t public.trades%rowtype;
  v_now timestamptz := clock_timestamp(); tick integer; price numeric; balance numeric; cash numeric; risk numeric;
  segment jsonb; segments jsonb; start_tick integer; start_index integer; current_index integer;
  closed jsonb; forming jsonb; all_trades jsonb; result_trade jsonb; changed boolean := false;
begin
  if p_action not in ('get','pause','resume','speed','restart','buy','sell','close') then raise exception 'Неизвестное действие.'; end if;
  if p_scenario_id not in ('uptrend-basics','false-breakout','panic-selloff') then raise exception 'Сценарий не найден.'; end if;
  select * into u from public.app_users where username = p_username for update;
  if not found then
    insert into public.app_users(username,password_hash,balance,role)
    values(p_username, extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),p_initial_balance,'user')
    on conflict (username) do nothing;
    select * into u from public.app_users where username = p_username for update;
  end if;
  v_now := clock_timestamp();
  select * into s from public.simulation_sessions where user_id = u.id and scenario_id = p_scenario_id and status = 'active' for update;
  if found then
    if p_session_id is not null and s.id <> p_session_id and p_action <> 'get' then
      raise exception 'Сеанс изменился. Повторите действие.' using errcode = '40001';
    end if;
    s := public.process_live_session(u.id, s.id, v_now);
    tick := public.live_tick(s,v_now);
    price := (s.price_path ->> tick)::numeric;
    if p_action = 'restart' then
      for t in select * from public.trades where session_id = s.id and status = 'open' order by side, created_at, id loop
        perform public.close_trade(u.id,t.id,price);
      end loop;
      update public.simulation_sessions set status = 'completed', updated_at = v_now where id = s.id;
      s := null;
    end if;
  elsif p_action not in ('get','restart') then
    raise exception 'Сеанс изменился. Обновите экран.' using errcode = '40001';
  end if;
  if s.id is null then
    if p_prices is null or p_volumes is null then raise exception 'Требуется новый путь.' using errcode = 'P0002'; end if;
    if jsonb_typeof(p_prices) <> 'array' or jsonb_array_length(p_prices) <> 1800
      or jsonb_typeof(p_volumes) <> 'array' or jsonb_array_length(p_volumes) <> 1800 then raise exception 'Некорректный путь.'; end if;
    if exists(select 1 from jsonb_array_elements_text(p_prices) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity'))
      or exists(select 1 from jsonb_array_elements_text(p_volumes) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity')) then raise exception 'Некорректные тики.'; end if;
    select a.balance into balance from public.app_users a where id = u.id;
    insert into public.simulation_sessions(user_id,scenario_id,starting_balance,current_balance,market_source,price_path,volume_path,path_started_at)
    values(u.id,p_scenario_id,balance,balance,'random',p_prices,p_volumes,v_now) returning * into s;
    changed := true;
  end if;
  tick := public.live_tick(s,v_now);
  price := (s.price_path ->> tick)::numeric;
  select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
  current_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
  if p_action = 'pause' and s.path_paused_at is null then
    update public.simulation_sessions set path_paused_at = v_now where id = s.id returning * into s;
  elsif p_action = 'resume' and s.path_paused_at is not null then
    update public.simulation_sessions set path_paused_seconds = path_paused_seconds + extract(epoch from (v_now-path_paused_at)),
      path_paused_at = null where id = s.id returning * into s;
  elsif p_action = 'speed' then
    if p_candle_ticks is null or p_candle_ticks not in (1,3,5,15) then raise exception 'Выберите 1, 3, 5 или 15 секунд.'; end if;
    select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
    start_tick := (segment->>'start_tick')::integer + ((tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer)*(segment->>'candle_ticks')::integer;
    start_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
    select coalesce(jsonb_agg(x order by (x->>'start_tick')::integer),'[]') into segments from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer < start_tick;
    segments := segments || jsonb_build_array(jsonb_build_object('start_tick',start_tick,'start_index',start_index,'candle_ticks',p_candle_ticks));
    update public.simulation_sessions set candle_ticks = p_candle_ticks, candle_segments = segments where id = s.id returning * into s;
  elsif p_action in ('buy','sell') then
    if tick >= jsonb_array_length(s.price_path)-1 then raise exception 'Сеанс завершён.' using errcode = '40001'; end if;
    if p_expected_price is null or p_expected_price <= 0 or p_expected_price::text in ('NaN','Infinity','-Infinity')
      or abs(price-p_expected_price)/price > 0.005 then raise exception 'Цена изменилась, повторите.' using errcode = '40001'; end if;
    if p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity < 0.01 or p_quantity > 1000000000 then raise exception 'Размер позиции должен быть не меньше 0.01.'; end if;
    if p_stop is not null and (p_stop::text in ('NaN','Infinity','-Infinity') or p_stop <= 0
      or (p_action='buy' and p_stop >= price) or (p_action='sell' and p_stop <= price)) then raise exception 'Стоп-лосс должен быть по правильную сторону цены входа.'; end if;
    select a.balance into balance from public.app_users a where id=u.id;
    cash := round(price*p_quantity,2);
    if cash > balance then raise exception 'Недостаточно средств: нужно $%, доступно $%.',cash,balance using errcode = 'P0001'; end if;
    risk := case when balance > 0 then coalesce(abs(price-p_stop)*p_quantity,price*p_quantity)/balance*100 else 0 end;
    insert into public.trades(user_id,session_id,scenario_id,asset_symbol,side,entry_price,quantity,stop_loss,risk_percent,entry_candle_index)
    values(u.id,s.id,p_scenario_id,p_asset,p_action,price,p_quantity,p_stop,risk,current_index) returning * into t;
    update public.app_users as account set balance=account.balance+case when p_action='buy' then -cash else cash end, updated_at=v_now where id=u.id;
    result_trade := to_jsonb(t);
  elsif p_action = 'close' then
    select * into t from public.trades where id=p_trade_id and user_id=u.id and session_id=s.id;
    if not found then raise exception 'Позиция не найдена.'; end if;
    if t.status='open' then t := public.close_trade(u.id,t.id,price); end if;
    result_trade := to_jsonb(t);
  end if;
  select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
  current_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
  with ticks as (
    select k, (s.price_path->>k)::numeric p,(s.volume_path->>k)::numeric v,
      (seg->>'start_index')::integer+(k-(seg->>'start_tick')::integer)/(seg->>'candle_ticks')::integer idx
    from generate_series(0,tick) k
    cross join lateral (select x seg from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer<=k order by (x->>'start_tick')::integer desc limit 1) z
  ), aggregates as (
    select idx,min(k) first_tick,max(p) h,min(p) l,(array_agg(p order by k desc))[1] c,sum(v) volume from ticks group by idx
  ), bars as (
    select idx,first_tick,opening o,greatest(h,opening) h,least(l,opening) l,c,volume
    from aggregates cross join lateral (select (s.price_path->>greatest(0,first_tick-1))::numeric opening) boundary
  ), candles as (
    select idx,jsonb_build_object('time',to_char(s.path_started_at+first_tick*interval '1 second','HH24:MI:SS'),
      'tick',first_tick,'open',o,'high',h,'low',l,'close',c,'volume',volume) candle from bars where idx >= current_index-119
  ) select coalesce(jsonb_agg(candle order by idx) filter(where idx<current_index),'[]'),
      (jsonb_agg(candle order by idx desc)->0) into closed,forming from candles;
  select coalesce(jsonb_agg(to_jsonb(tr) order by tr.created_at desc,tr.id),'[]') into all_trades from public.trades tr
    where tr.user_id=u.id and tr.scenario_id=p_scenario_id and (u.demo_reset_at is null or tr.created_at>u.demo_reset_at);
  select a.balance into balance from public.app_users a where id=u.id;
  update public.simulation_sessions set current_candle_index=current_index,current_balance=balance where id=s.id;
  return jsonb_build_object('session_id',s.id,'scenario_id',p_scenario_id,'candle_index',current_index,
    'current_price',price,'current_tick',tick,'total_ticks',jsonb_array_length(s.price_path),
    'total_candles',(segment->>'start_index')::integer+ceil((jsonb_array_length(s.price_path)-(segment->>'start_tick')::integer)::numeric/s.candle_ticks),
    'closed_candles',closed,'forming_candle',forming,'candles',closed||jsonb_build_array(forming),
    'trades',all_trades,'open_trades',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(all_trades) x where x->>'status'='open'),
    'balance',balance,'market_source','random','snapshot_at',v_now,'paused',s.path_paused_at is not null,
    'candle_ticks',s.candle_ticks,'status',case when tick>=jsonb_array_length(s.price_path)-1 then 'completed' else 'active' end,
    'trade',result_trade,'restarted',changed);
end $$;
create table public.staff_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9_-]{3,32}$'),
  password_hash text not null check (password_hash ~ '^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$'),
  role text not null check (role in ('admin','moderator')),
  disabled boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index staff_single_admin on public.staff_accounts(role) where role='admin';
create table public.staff_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  staff_id uuid not null references public.staff_accounts(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index staff_sessions_staff_idx on public.staff_sessions(staff_id);
create index staff_sessions_expiry_idx on public.staff_sessions(expires_at);
create table public.staff_login_limits (
  key_hash text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now()
);
create index staff_login_limits_window_idx on public.staff_login_limits(window_started_at);

create function public.staff_login_guard(p_key_hash text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
  delete from public.staff_login_limits where window_started_at < now()-interval '1 day';
  insert into public.staff_login_limits(key_hash,attempts) values(p_key_hash,1)
  on conflict(key_hash) do update set
    attempts=case when staff_login_limits.window_started_at < now()-interval '15 minutes' then 1 else staff_login_limits.attempts+1 end,
    window_started_at=case when staff_login_limits.window_started_at < now()-interval '15 minutes' then now() else staff_login_limits.window_started_at end
  returning attempts into n;
  return n <= 8;
end $$;

create function public.valid_course_quiz(p_quiz jsonb) returns boolean
language plpgsql immutable security invoker set search_path='' as $$
declare q jsonb; o jsonb; ids text[] := '{}'; option_ids text[];
begin
  if jsonb_typeof(p_quiz) <> 'array' or jsonb_array_length(p_quiz) not between 1 and 20 then return false; end if;
  for q in select value from jsonb_array_elements(p_quiz) loop
    if coalesce(q->>'id','')='' or q->>'id'=any(ids) then return false; end if;
    ids := array_append(ids,q->>'id');
    if coalesce(q#>>'{prompt,ru}','')='' or coalesce(q#>>'{prompt,en}','')=''
      or coalesce(q#>>'{explanation,ru}','')='' or coalesce(q#>>'{explanation,en}','')=''
      or jsonb_typeof(q->'options')<>'array' or jsonb_array_length(q->'options')<>4 then return false; end if;
    option_ids := '{}';
    for o in select value from jsonb_array_elements(q->'options') loop
      if coalesce(o->>'id','')='' or o->>'id'=any(option_ids) or coalesce(o#>>'{text,ru}','')='' or coalesce(o#>>'{text,en}','')='' then return false; end if;
      option_ids := array_append(option_ids,o->>'id');
    end loop;
    if not coalesce(q->>'correct_option_id'=any(option_ids),false) then return false; end if;
  end loop;
  return true;
exception when others then return false;
end $$;

create table public.course_lessons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,64}$'),
  position integer not null default 0 check (position between 0 and 10000),
  duration_minutes integer not null check (duration_minutes between 1 and 240),
  published boolean not null default false,
  version integer not null default 1 check (version>0),
  content jsonb not null check (jsonb_typeof(content->'ru')='object' and jsonb_typeof(content->'en')='object'),
  quiz jsonb not null check (public.valid_course_quiz(quiz)),
  updated_by uuid references public.staff_accounts(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index course_lessons_updated_by_idx on public.course_lessons(updated_by);
create table public.course_progress (
  learner_hash text not null check (learner_hash ~ '^[a-f0-9]{64}$'),
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  read_at timestamptz not null default now(),
  score integer,
  total integer,
  passed boolean not null default false,
  lesson_version integer not null,
  primary key(learner_hash,lesson_id)
);
create index course_progress_lesson_idx on public.course_progress(lesson_id);
create table public.course_attempts (
  id uuid primary key default gen_random_uuid(),
  learner_hash text not null check (learner_hash ~ '^[a-f0-9]{64}$'),
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  lesson_version integer not null,
  answers jsonb not null,
  score integer not null,
  total integer not null,
  created_at timestamptz not null default now()
);
create index course_attempts_learner_idx on public.course_attempts(learner_hash,lesson_id,created_at desc);
create index course_attempts_lesson_idx on public.course_attempts(lesson_id);

create function public.submit_course_quiz(p_learner_hash text,p_lesson_id uuid,p_version integer,p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare l public.course_lessons%rowtype; q jsonb; answer_id text; score integer:=0; total integer; feedback jsonb:='[]'; correct boolean;
begin
  select * into l from public.course_lessons where id=p_lesson_id and published for share;
  if not found then raise exception 'Урок не найден.' using errcode='P0002'; end if;
  if l.version<>p_version then raise exception 'Урок изменился. Обновите страницу.' using errcode='40001'; end if;
  total:=jsonb_array_length(l.quiz);
  if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>total then raise exception 'Ответьте на все вопросы.'; end if;
  for q in select value from jsonb_array_elements(l.quiz) loop
    if (select count(*) from jsonb_array_elements(p_answers) a where a->>'question_id'=q->>'id')<>1 then raise exception 'Некорректные ответы.'; end if;
    select a->>'option_id' into answer_id from jsonb_array_elements(p_answers) a where a->>'question_id'=q->>'id';
    if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=answer_id) then raise exception 'Неизвестный вариант ответа.'; end if;
    correct:=answer_id=q->>'correct_option_id';
    if correct then score:=score+1; end if;
    feedback:=feedback||jsonb_build_array(jsonb_build_object('question_id',q->>'id','correct',correct,'correct_option_id',q->>'correct_option_id','explanation',q->'explanation'));
  end loop;
  insert into public.course_attempts(learner_hash,lesson_id,lesson_version,answers,score,total) values(p_learner_hash,l.id,l.version,p_answers,score,total);
  insert into public.course_progress(learner_hash,lesson_id,lesson_version,score,total,passed) values(p_learner_hash,l.id,l.version,score,total,score=total)
  on conflict(learner_hash,lesson_id) do update set lesson_version=excluded.lesson_version,score=excluded.score,total=excluded.total,passed=excluded.passed;
  return jsonb_build_object('score',score,'total',total,'passed',score=total,'feedback',feedback);
end $$;

alter table public.staff_accounts enable row level security;
alter table public.staff_sessions enable row level security;
alter table public.staff_login_limits enable row level security;
alter table public.course_lessons enable row level security;
alter table public.course_progress enable row level security;
alter table public.course_attempts enable row level security;
revoke all on public.staff_accounts,public.staff_sessions,public.staff_login_limits,public.course_lessons,public.course_progress,public.course_attempts from public,anon,authenticated;
grant all on public.staff_accounts,public.staff_sessions,public.staff_login_limits,public.course_lessons,public.course_progress,public.course_attempts to service_role;
revoke all on function public.staff_login_guard(text),public.valid_course_quiz(jsonb),public.submit_course_quiz(text,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.staff_login_guard(text),public.valid_course_quiz(jsonb),public.submit_course_quiz(text,uuid,integer,jsonb) to service_role;


create or replace function public.submit_course_quiz(p_learner_hash text,p_lesson_id uuid,p_version integer,p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare l public.course_lessons%rowtype; q jsonb; answer_id text; score integer:=0; total integer; feedback jsonb:='[]'; correct boolean;
begin
  select * into l from public.course_lessons where id=p_lesson_id and published for share;
  if not found then raise exception 'Урок не найден.' using errcode='P0002'; end if;
  if l.version<>p_version then raise exception 'Урок изменился. Обновите страницу.' using errcode='P0409'; end if;
  total:=jsonb_array_length(l.quiz);
  if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>total then raise exception 'Ответьте на все вопросы.'; end if;
  for q in select value from jsonb_array_elements(l.quiz) loop
    if (select count(*) from jsonb_array_elements(p_answers) a where a->>'question_id'=q->>'id')<>1 then raise exception 'Некорректные ответы.'; end if;
    select a->>'option_id' into answer_id from jsonb_array_elements(p_answers) a where a->>'question_id'=q->>'id';
    if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=answer_id) then raise exception 'Неизвестный вариант ответа.'; end if;
    correct:=answer_id=q->>'correct_option_id';
    if correct then score:=score+1; end if;
    feedback:=feedback||jsonb_build_array(jsonb_build_object('question_id',q->>'id','correct',correct,'correct_option_id',q->>'correct_option_id','explanation',q->'explanation'));
  end loop;
  insert into public.course_attempts(learner_hash,lesson_id,lesson_version,answers,score,total) values(p_learner_hash,l.id,l.version,p_answers,score,total);
  insert into public.course_progress(learner_hash,lesson_id,lesson_version,score,total,passed) values(p_learner_hash,l.id,l.version,score,total,score=total)
  on conflict(learner_hash,lesson_id) do update set lesson_version=excluded.lesson_version,score=excluded.score,total=excluded.total,passed=excluded.passed;
  return jsonb_build_object('score',score,'total',total,'passed',score=total,'feedback',feedback);
end $$;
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

create or replace function public.get_authenticated_live_state(
  p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null,
  p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null,
  p_asset text default null,p_quantity numeric default null,p_stop numeric default null,
  p_expected_price numeric default null,p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare auth jsonb; username text; result jsonb;
begin
  select u.username into username from public.app_users u
    join public.app_sessions s on s.user_id=u.id
    where s.token_hash=p_token_hash and s.expires_at>now() for update of u;
  if not found then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  auth:=public.get_app_session(p_token_hash,true);
  if auth is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  begin
    result:=public.get_live_state(username,p_scenario_id,p_prices,p_volumes,25000,p_action,p_session_id,p_candle_ticks,p_asset,p_quantity,p_stop,p_expected_price,p_trade_id);
  exception when serialization_failure then
    raise exception '%',sqlerrm using errcode='P0409';
  end;
  return result||jsonb_build_object('session_renewed',auth->'session_renewed');
end $$;

-- Staff password rotation
-- Service-only operations: serialise login with password rotation on the account row.
create function public.create_staff_session(
  p_staff_id uuid, p_password_hash text, p_token_hash text
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.staff_accounts
    where id=p_staff_id and not disabled and password_hash=p_password_hash for update;
  if not found then return false; end if;
  insert into public.staff_sessions(token_hash,staff_id,expires_at)
    values(p_token_hash,p_staff_id,now()+interval '8 hours');
  return true;
end $$;

create function public.change_staff_password(
  p_token_hash text, p_expected_hash text, p_new_hash text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare account_id uuid;
begin
  select a.id into account_id from public.staff_accounts a
    join public.staff_sessions s on s.staff_id=a.id
    where s.token_hash=p_token_hash and s.expires_at>now() and not a.disabled
      and a.password_hash=p_expected_hash for update of a;
  if not found then return false; end if;
  -- Recheck after acquiring the account lock: another rotation may have revoked this session.
  perform 1 from public.staff_sessions
    where token_hash=p_token_hash and staff_id=account_id and expires_at>now() for update;
  if not found then return false; end if;
  if p_new_hash is null or p_new_hash !~ '^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$'
    or p_new_hash=p_expected_hash then raise exception 'Invalid password hash'; end if;
  update public.staff_accounts set password_hash=p_new_hash where id=account_id;
  delete from public.staff_sessions where staff_id=account_id;
  return true;
end $$;

revoke all on function public.create_staff_session(uuid,text,text) from public,anon,authenticated;
revoke all on function public.change_staff_password(text,text,text) from public,anon,authenticated;
grant execute on function public.create_staff_session(uuid,text,text) to service_role;
grant execute on function public.change_staff_password(text,text,text) to service_role;
create table public.request_rate_limits (
  key_hash text primary key,
  window_started_at timestamptz not null,
  hits integer not null check (hits > 0)
);
alter table public.request_rate_limits enable row level security;
revoke all on public.request_rate_limits from public,anon,authenticated;
grant all on public.request_rate_limits to service_role;
create function public.take_request_slot(p_key text,p_limit integer,p_seconds integer default 60)
returns boolean language plpgsql security invoker set search_path='' as $$
declare hits integer;
begin
  if p_limit not between 1 and 1000 or p_seconds not between 1 and 3600 or length(p_key)>128 then raise exception 'invalid rate limit'; end if;
  delete from public.request_rate_limits where window_started_at < now()-interval '1 day';
  insert into public.request_rate_limits as limits(key_hash,window_started_at,hits)
  values(p_key,clock_timestamp(),1)
  on conflict(key_hash) do update set
    hits=case when limits.window_started_at <= clock_timestamp()-make_interval(secs=>p_seconds) then 1 else limits.hits+1 end,
    window_started_at=case when limits.window_started_at <= clock_timestamp()-make_interval(secs=>p_seconds) then clock_timestamp() else limits.window_started_at end
  returning limits.hits into hits;
  return hits<=p_limit;
end $$;
revoke all on function public.take_request_slot(text,integer,integer) from public,anon,authenticated;
grant execute on function public.take_request_slot(text,integer,integer) to service_role;
alter function public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid) rename to get_authenticated_live_state_core;
create function public.get_authenticated_live_state(
  p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null,
  p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null,
  p_asset text default null,p_quantity numeric default null,p_stop numeric default null,
  p_expected_price numeric default null,p_trade_id uuid default null,p_rate_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if p_rate_key is not null and not public.take_request_slot('trades:'||p_rate_key,30,60) then
    return jsonb_build_object('api_error','Слишком много запросов. Повторите через минуту.','api_status',429);
  end if;
  begin
    result:=public.get_authenticated_live_state_core(p_token_hash,p_scenario_id,p_prices,p_volumes,p_action,p_session_id,p_candle_ticks,p_asset,p_quantity,p_stop,p_expected_price,p_trade_id);
    return result;
  exception when others then
    return jsonb_build_object('api_error',sqlerrm,'api_code',sqlstate,'api_status',case when sqlstate='P0401' then 401 when sqlstate in ('P0409','40001','P0002') then 409 else 400 end);
  end;
end $$;
revoke all on function public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text) from public,anon,authenticated;
grant execute on function public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text) to service_role;

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(name) between 2 and 80),
  email text not null check(length(email) between 3 and 254),
  message text not null check(length(message) between 20 and 5000),
  processed boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '30 days'
);
create index contact_messages_created_idx on public.contact_messages(created_at desc);
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from public,anon,authenticated;
grant all on public.contact_messages to service_role;

alter table public.course_progress add column practice_completed_at timestamptz;
alter table public.trades add column lesson_id uuid references public.course_lessons(id) on delete set null;
alter table public.trades add column lesson_version integer;
alter table public.trades add column entry_reason text check(length(entry_reason)<=1000);
create index trades_lesson_user_idx on public.trades(user_id,lesson_id) where lesson_id is not null;
create table public.course_identity_claims (
  legacy_hash text primary key check(legacy_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references public.app_users(id) on delete cascade
);
alter table public.course_identity_claims enable row level security;
revoke all on public.course_identity_claims from public,anon,authenticated;
grant all on public.course_identity_claims to service_role;
create function public.claim_course_progress(p_user_id uuid,p_legacy_hash text)
returns void language plpgsql security invoker set search_path='' as $$
declare owner uuid; target text;
begin
  insert into public.course_identity_claims values(p_legacy_hash,p_user_id) on conflict do nothing;
  select user_id into owner from public.course_identity_claims where legacy_hash=p_legacy_hash;
  if owner<>p_user_id then return; end if;
  target:=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex');
  insert into public.course_progress(learner_hash,lesson_id,lesson_version,read_at,score,total,passed)
    select target,lesson_id,lesson_version,read_at,score,total,passed from public.course_progress where learner_hash=p_legacy_hash
    on conflict(learner_hash,lesson_id) do nothing;
end $$;
create function public.can_access_course_lesson(p_user_id uuid,p_lesson_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.course_lessons target where target.id=p_lesson_id and target.published and not exists(
    select 1 from public.course_lessons earlier left join public.course_progress progress on
      progress.lesson_id=earlier.id and progress.learner_hash=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex')
    where earlier.published and (earlier.position,earlier.slug)<(target.position,target.slug)
      and (progress.lesson_version is distinct from earlier.version or progress.passed is distinct from true or progress.practice_completed_at is null)
  ));
$$;
create function public.invalidate_course_practice() returns trigger language plpgsql set search_path='' as $$
begin
  if new.lesson_version is distinct from old.lesson_version or not new.passed then new.practice_completed_at:=null; end if;
  return new;
end $$;
create trigger course_practice_version before update on public.course_progress for each row execute function public.invalidate_course_practice();
create function public.get_learning_live_state(
  p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null,
  p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null,
  p_asset text default null,p_quantity numeric default null,p_stop numeric default null,
  p_expected_price numeric default null,p_trade_id uuid default null,p_rate_key text default null,
  p_lesson_id uuid default null,p_entry_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; uid uuid; learner text; lesson public.course_lessons%rowtype;
begin
  select user_id into uid from public.app_sessions where token_hash=p_token_hash and expires_at>now();
  if not found then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  learner:=encode(extensions.digest('user:'||uid::text,'sha256'),'hex');
  if p_action in ('buy','sell') and p_lesson_id is not null then
    select * into lesson from public.course_lessons where id=p_lesson_id for share;
    if not public.can_access_course_lesson(uid,p_lesson_id) or not exists(select 1 from public.course_progress where learner_hash=learner and lesson_id=p_lesson_id and lesson_version=lesson.version and passed) then
      raise exception 'Сначала пройдите тест и предыдущие этапы.' using errcode='P0403';
    end if;
    if p_stop is null or length(trim(coalesce(p_entry_reason,''))) not between 10 and 1000 then
      raise exception 'Для практики задайте стоп и запишите план сделки от 10 до 1000 символов.';
    end if;
  end if;
  result:=public.get_authenticated_live_state(p_token_hash,p_scenario_id,p_prices,p_volumes,p_action,p_session_id,p_candle_ticks,p_asset,p_quantity,p_stop,p_expected_price,p_trade_id,p_rate_key);
  if result ? 'api_error' then return result; end if;
  if p_action in ('buy','sell') and p_lesson_id is not null then
    if (result->'trade'->>'risk_percent')::numeric>3 then raise exception 'Для практики риск должен быть не выше 3%%.'; end if;
    update public.trades set lesson_id=p_lesson_id,lesson_version=lesson.version,entry_reason=trim(p_entry_reason) where id=(result->'trade'->>'id')::uuid and user_id=uid;
  end if;
  update public.course_progress progress set practice_completed_at=clock_timestamp()
  where progress.learner_hash=learner and progress.passed and progress.practice_completed_at is null
    and exists(select 1 from public.trades trade join public.course_lessons course on course.id=trade.lesson_id
      where trade.user_id=uid and trade.lesson_id=progress.lesson_id and trade.lesson_version=progress.lesson_version
        and course.version=progress.lesson_version and trade.status='closed' and trade.stop_loss is not null
        and trade.risk_percent<=3 and length(trade.entry_reason)>=10);
  return result||jsonb_build_object('practice_completed',exists(select 1 from public.course_progress where learner_hash=learner and lesson_id=p_lesson_id and practice_completed_at is not null));
end $$;
revoke all on function public.claim_course_progress(uuid,text),public.can_access_course_lesson(uuid,uuid),public.invalidate_course_practice(),public.get_learning_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_course_progress(uuid,text),public.can_access_course_lesson(uuid,uuid),public.get_learning_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text,uuid,text) to service_role;

create table public.course_remediation (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  lesson_version integer not null,
  topic text not null,
  mistake_round integer not null check(mistake_round>0),
  review jsonb not null,
  tasks jsonb not null check(public.valid_course_quiz(tasks)),
  answers jsonb,
  result jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index course_remediation_user_idx on public.course_remediation(user_id,created_at desc);
alter table public.course_remediation enable row level security;
revoke all on public.course_remediation from public,anon,authenticated;
grant all on public.course_remediation to service_role;
create function public.grade_learning_answers(p_quiz jsonb,p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare question jsonb; answer text; score integer:=0; feedback jsonb:='[]';
begin
  if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>jsonb_array_length(p_quiz)
    or (select count(distinct value->>'question_id') from jsonb_array_elements(p_answers))<>jsonb_array_length(p_quiz) then raise exception 'Ответьте на все вопросы.'; end if;
  for question in select value from jsonb_array_elements(p_quiz) loop
    select value->>'option_id' into answer from jsonb_array_elements(p_answers) where value->>'question_id'=question->>'id';
    if answer is null or not exists(select 1 from jsonb_array_elements(question->'options') where value->>'id'=answer) then raise exception 'Проверьте варианты ответов.'; end if;
    if answer=question->>'correct_option_id' then score:=score+1; end if;
    feedback:=feedback||jsonb_build_array(jsonb_build_object('question_id',question->>'id','correct',answer=question->>'correct_option_id','explanation',question->'explanation'));
  end loop;
  return jsonb_build_object('score',score,'total',jsonb_array_length(p_quiz),'feedback',feedback);
end $$;
create function public.submit_course_remediation(p_user_id uuid,p_id uuid,p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare task public.course_remediation%rowtype; grade jsonb;
begin
  select * into task from public.course_remediation where id=p_id and user_id=p_user_id for update;
  if not found then raise exception 'Задание не найдено.' using errcode='P0002'; end if;
  if task.completed_at is not null then return task.result; end if;
  grade:=public.grade_learning_answers(task.tasks,p_answers);
  update public.course_remediation set answers=p_answers,result=grade,completed_at=clock_timestamp() where id=task.id;
  return grade;
end $$;
revoke all on function public.grade_learning_answers(jsonb,jsonb),public.submit_course_remediation(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.grade_learning_answers(jsonb,jsonb),public.submit_course_remediation(uuid,uuid,jsonb) to service_role;


alter table public.trades
  add column fee_entry numeric not null default 0 check(fee_entry>=0),
  add column fee_exit numeric not null default 0 check(fee_exit>=0),
  add column quoted_entry_price numeric,
  add column quoted_exit_price numeric,
  add column gross_pnl numeric,
  add column execution_model text not null default 'legacy',
  add column spread_bps numeric not null default 0,
  add column slippage_entry_bps numeric not null default 0,
  add column slippage_exit_bps numeric not null default 0;

create or replace function public.close_trade(p_user_id uuid,p_trade_id uuid,p_exit numeric)
returns public.trades language plpgsql security definer set search_path='' as $$
declare owner uuid; account public.app_users%rowtype; trade public.trades%rowtype;
  quoted numeric:=p_exit; fee numeric:=0; slip numeric:=0; pnl numeric; cash numeric; gross numeric;
begin
  if p_exit is null or p_exit::text in ('NaN','Infinity','-Infinity') or p_exit<=0 then raise exception 'exit price must be positive'; end if;
  select user_id into owner from public.trades where id=p_trade_id;
  if not found or owner<>p_user_id then raise exception 'trade not found' using errcode='P0002'; end if;
  select * into account from public.app_users where id=p_user_id for update;
  select * into trade from public.trades where id=p_trade_id and user_id=p_user_id for update;
  if trade.status<>'open' then raise exception 'trade is not open'; end if;
  if trade.execution_model='crypto-practice-v1' then
    slip:=round(get_byte(extensions.gen_random_bytes(1),0)::numeric/255*2,4);
    p_exit:=round(p_exit*(1+case when trade.side='buy' then -1 else 1 end*(trade.spread_bps/2+slip)/10000),8);
    fee:=round(p_exit*trade.quantity*0.001,2);
  end if;
  cash:=round(p_exit*trade.quantity,2)*case when trade.side='buy' then 1 else -1 end-fee;
  if trade.execution_model='crypto-practice-v1' then
    pnl:=(round(p_exit*trade.quantity,2)-round(trade.entry_price*trade.quantity,2))*case when trade.side='buy' then 1 else -1 end-trade.fee_entry-fee;
  else
    pnl:=round((p_exit-trade.entry_price)*trade.quantity*case when trade.side='buy' then 1 else -1 end,2);
  end if;
  gross:=round((quoted-coalesce(trade.quoted_entry_price,trade.entry_price))*trade.quantity*case when trade.side='buy' then 1 else -1 end,2);
  if account.balance+cash<0 then raise exception 'insufficient funds to close position'; end if;
  update public.trades set status='closed',exit_price=p_exit,quoted_exit_price=quoted,fee_exit=fee,slippage_exit_bps=slip,realized_pnl=pnl,gross_pnl=gross,closed_at=now() where id=p_trade_id returning * into trade;
  update public.app_users set balance=balance+cash,updated_at=now() where id=p_user_id returning * into account;
  update public.simulation_sessions set current_balance=account.balance,updated_at=now() where id=trade.session_id;
  return trade;
end $$;
create or replace function public.get_live_state(
  p_username text, p_scenario_id text,
  p_prices jsonb default null, p_volumes jsonb default null, p_initial_balance numeric default 25000,
  p_action text default 'get', p_session_id uuid default null, p_candle_ticks integer default null,
  p_asset text default null, p_quantity numeric default null, p_stop numeric default null,
  p_expected_price numeric default null, p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.app_users%rowtype; s public.simulation_sessions%rowtype; t public.trades%rowtype;
  v_now timestamptz := clock_timestamp(); tick integer; price numeric; balance numeric; cash numeric; risk numeric; execution_price numeric; fee numeric; slip numeric; liquidity numeric;
  segment jsonb; segments jsonb; start_tick integer; start_index integer; current_index integer;
  closed jsonb; forming jsonb; all_trades jsonb; result_trade jsonb; changed boolean := false;
begin
  if p_action not in ('get','pause','resume','speed','restart','buy','sell','close') then raise exception 'Неизвестное действие.'; end if;
  if p_scenario_id not in ('uptrend-basics','false-breakout','panic-selloff') then raise exception 'Сценарий не найден.'; end if;
  select * into u from public.app_users where username = p_username for update;
  if not found then
    insert into public.app_users(username,password_hash,balance,role)
    values(p_username, extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf')),p_initial_balance,'user')
    on conflict (username) do nothing;
    select * into u from public.app_users where username = p_username for update;
  end if;
  v_now := clock_timestamp();
  select * into s from public.simulation_sessions where user_id = u.id and scenario_id = p_scenario_id and status = 'active' for update;
  if found then
    if p_session_id is not null and s.id <> p_session_id and p_action <> 'get' then
      raise exception 'Сеанс изменился. Повторите действие.' using errcode = '40001';
    end if;
    s := public.process_live_session(u.id, s.id, v_now);
    tick := public.live_tick(s,v_now);
    price := (s.price_path ->> tick)::numeric;
    if p_action = 'restart' then
      for t in select * from public.trades where session_id = s.id and status = 'open' order by side, created_at, id loop
        perform public.close_trade(u.id,t.id,price);
      end loop;
      update public.simulation_sessions set status = 'completed', updated_at = v_now where id = s.id;
      s := null;
    end if;
  elsif p_action not in ('get','restart') then
    raise exception 'Сеанс изменился. Обновите экран.' using errcode = '40001';
  end if;
  if s.id is null then
    if p_prices is null or p_volumes is null then raise exception 'Требуется новый путь.' using errcode = 'P0002'; end if;
    if jsonb_typeof(p_prices) <> 'array' or jsonb_array_length(p_prices) <> 1800
      or jsonb_typeof(p_volumes) <> 'array' or jsonb_array_length(p_volumes) <> 1800 then raise exception 'Некорректный путь.'; end if;
    if exists(select 1 from jsonb_array_elements_text(p_prices) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity'))
      or exists(select 1 from jsonb_array_elements_text(p_volumes) x where x::numeric <= 0 or x::numeric::text in ('NaN','Infinity','-Infinity')) then raise exception 'Некорректные тики.'; end if;
    select a.balance into balance from public.app_users a where id = u.id;
    insert into public.simulation_sessions(user_id,scenario_id,starting_balance,current_balance,market_source,price_path,volume_path,path_started_at)
    values(u.id,p_scenario_id,balance,balance,'random',p_prices,p_volumes,v_now) returning * into s;
    changed := true;
  end if;
  tick := public.live_tick(s,v_now);
  price := (s.price_path ->> tick)::numeric;
  select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
  current_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
  if p_action = 'pause' and s.path_paused_at is null then
    update public.simulation_sessions set path_paused_at = v_now where id = s.id returning * into s;
  elsif p_action = 'resume' and s.path_paused_at is not null then
    update public.simulation_sessions set path_paused_seconds = path_paused_seconds + extract(epoch from (v_now-path_paused_at)),
      path_paused_at = null where id = s.id returning * into s;
  elsif p_action = 'speed' then
    if p_candle_ticks is null or p_candle_ticks not in (1,3,5,15) then raise exception 'Выберите 1, 3, 5 или 15 секунд.'; end if;
    select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
    start_tick := (segment->>'start_tick')::integer + ((tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer)*(segment->>'candle_ticks')::integer;
    start_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
    select coalesce(jsonb_agg(x order by (x->>'start_tick')::integer),'[]') into segments from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer < start_tick;
    segments := segments || jsonb_build_array(jsonb_build_object('start_tick',start_tick,'start_index',start_index,'candle_ticks',p_candle_ticks));
    update public.simulation_sessions set candle_ticks = p_candle_ticks, candle_segments = segments where id = s.id returning * into s;
  elsif p_action in ('buy','sell') then
    if tick >= jsonb_array_length(s.price_path)-1 then raise exception 'Сеанс завершён.' using errcode = '40001'; end if;
    if p_expected_price is null or p_expected_price <= 0 or p_expected_price::text in ('NaN','Infinity','-Infinity')
      or abs(price-p_expected_price)/price > 0.005 then raise exception 'Цена изменилась, повторите.' using errcode = '40001'; end if;
    if p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity < 0.01 or p_quantity > 1000000000 then raise exception 'Размер позиции должен быть не меньше 0.01.'; end if;
    if p_stop is not null and (p_stop::text in ('NaN','Infinity','-Infinity') or p_stop <= 0
      or (p_action='buy' and p_stop >= price) or (p_action='sell' and p_stop <= price)) then raise exception 'Стоп-лосс должен быть по правильную сторону цены входа.'; end if;
    select a.balance into balance from public.app_users a where id=u.id;
    liquidity:=greatest(0.01,(s.volume_path->>tick)::numeric*0.1);
    if p_quantity>liquidity then raise exception 'Превышен учебный лимит ликвидности. Уменьшите количество.'; end if;
    if price*p_quantity>50000 then raise exception 'Учебный лимит номинала — $50 000.'; end if;
    slip:=round(get_byte(extensions.gen_random_bytes(1),0)::numeric/255*2,4);
    execution_price:=round(price*(1+case when p_action='buy' then 1 else -1 end*(2+slip)/10000),8);
    cash := round(execution_price*p_quantity,2);
    fee:=round(cash*0.001,2);
    if cash+fee > balance then raise exception 'Недостаточно средств: нужно $%, доступно $%.',cash+fee,balance using errcode = 'P0001'; end if;
    risk := case when balance > 0 then (coalesce(abs(execution_price-p_stop)*p_quantity,execution_price*p_quantity)+fee+coalesce(round(p_stop*p_quantity*0.001,2),fee))/balance*100 else 0 end;
    insert into public.trades(user_id,session_id,scenario_id,asset_symbol,side,entry_price,quantity,stop_loss,risk_percent,entry_candle_index,quoted_entry_price,fee_entry,execution_model,spread_bps,slippage_entry_bps)
    values(u.id,s.id,p_scenario_id,p_asset,p_action,execution_price,p_quantity,p_stop,risk,current_index,price,fee,'crypto-practice-v1',4,slip) returning * into t;
    update public.app_users as account set balance=account.balance+case when p_action='buy' then -cash else cash end-fee, updated_at=v_now where id=u.id;
    result_trade := to_jsonb(t);
  elsif p_action = 'close' then
    select * into t from public.trades where id=p_trade_id and user_id=u.id and session_id=s.id;
    if not found then raise exception 'Позиция не найдена.'; end if;
    if t.status='open' then t := public.close_trade(u.id,t.id,price); end if;
    result_trade := to_jsonb(t);
  end if;
  select x into segment from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer <= tick order by (x->>'start_tick')::integer desc limit 1;
  current_index := (segment->>'start_index')::integer + (tick-(segment->>'start_tick')::integer)/(segment->>'candle_ticks')::integer;
  with ticks as (
    select k, (s.price_path->>k)::numeric p,(s.volume_path->>k)::numeric v,
      (seg->>'start_index')::integer+(k-(seg->>'start_tick')::integer)/(seg->>'candle_ticks')::integer idx
    from generate_series(0,tick) k
    cross join lateral (select x seg from jsonb_array_elements(s.candle_segments) x where (x->>'start_tick')::integer<=k order by (x->>'start_tick')::integer desc limit 1) z
  ), aggregates as (
    select idx,min(k) first_tick,max(p) h,min(p) l,(array_agg(p order by k desc))[1] c,sum(v) volume from ticks group by idx
  ), bars as (
    select idx,first_tick,opening o,greatest(h,opening) h,least(l,opening) l,c,volume
    from aggregates cross join lateral (select (s.price_path->>greatest(0,first_tick-1))::numeric opening) boundary
  ), candles as (
    select idx,jsonb_build_object('time',to_char(s.path_started_at+first_tick*interval '1 second','HH24:MI:SS'),
      'tick',first_tick,'open',o,'high',h,'low',l,'close',c,'volume',volume) candle from bars where idx >= current_index-119
  ) select coalesce(jsonb_agg(candle order by idx) filter(where idx<current_index),'[]'),
      (jsonb_agg(candle order by idx desc)->0) into closed,forming from candles;
  select coalesce(jsonb_agg(to_jsonb(tr) order by tr.created_at desc,tr.id),'[]') into all_trades from public.trades tr
    where tr.user_id=u.id and tr.scenario_id=p_scenario_id and (u.demo_reset_at is null or tr.created_at>u.demo_reset_at);
  select a.balance into balance from public.app_users a where id=u.id;
  update public.simulation_sessions set current_candle_index=current_index,current_balance=balance where id=s.id;
  return jsonb_build_object('session_id',s.id,'scenario_id',p_scenario_id,'candle_index',current_index,
    'execution_terms',jsonb_build_object('fee_rate',0.001,'spread_bps',4,'max_slippage_bps',2,'liquidity_quantity',greatest(0.01,(s.volume_path->>tick)::numeric*0.1),'max_notional',50000),'current_price',price,'current_tick',tick,'total_ticks',jsonb_array_length(s.price_path),
    'total_candles',(segment->>'start_index')::integer+ceil((jsonb_array_length(s.price_path)-(segment->>'start_tick')::integer)::numeric/s.candle_ticks),
    'closed_candles',closed,'forming_candle',forming,'candles',closed||jsonb_build_array(forming),
    'trades',all_trades,'open_trades',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(all_trades) x where x->>'status'='open'),
    'balance',balance,'market_source','random','snapshot_at',v_now,'paused',s.path_paused_at is not null,
    'candle_ticks',s.candle_ticks,'status',case when tick>=jsonb_array_length(s.price_path)-1 then 'completed' else 'active' end,
    'trade',result_trade,'restarted',changed);
end $$;

create table public.learning_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  kind text not null check(kind in ('pre','post')),
  questions jsonb not null check(public.valid_course_quiz(questions)),
  answers jsonb,
  result jsonb,
  metrics jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(user_id,kind)
);
alter table public.learning_assessments enable row level security;
revoke all on public.learning_assessments from public,anon,authenticated;
grant all on public.learning_assessments to service_role;
create or replace function public.can_access_course_lesson(p_user_id uuid,p_lesson_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.learning_assessments where user_id=p_user_id and kind='pre' and completed_at is not null)
    and exists(select 1 from public.course_lessons target where target.id=p_lesson_id and target.published and not exists(
    select 1 from public.course_lessons earlier left join public.course_progress progress on
      progress.lesson_id=earlier.id and progress.learner_hash=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex')
    where earlier.published and (earlier.position,earlier.slug)<(target.position,target.slug)
      and (progress.lesson_version is distinct from earlier.version or progress.passed is distinct from true or progress.practice_completed_at is null)
  ));
$$;
create function public.get_learning_assessment(p_user_id uuid,p_kind text,p_questions jsonb)
returns public.learning_assessments language plpgsql security invoker set search_path='' as $$
declare assessment public.learning_assessments%rowtype;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found or p_kind not in ('pre','post') then raise exception 'Проверьте вид теста.'; end if;
  if p_kind='post' and (not exists(select 1 from public.course_lessons where published) or exists(
    select 1 from public.course_lessons course left join public.course_progress progress on course.id=progress.lesson_id
      and progress.learner_hash=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex')
    where course.published and (progress.lesson_version is distinct from course.version or progress.passed is distinct from true or progress.practice_completed_at is null)
  )) then raise exception 'Финальный тест откроется после завершения всех этапов.' using errcode='P0403'; end if;
  select * into assessment from public.learning_assessments where user_id=p_user_id and kind=p_kind;
  if found then return assessment; end if;
  if not public.valid_course_quiz(p_questions) or jsonb_array_length(p_questions)<>6 then raise exception 'Некорректный набор вопросов.'; end if;
  insert into public.learning_assessments(user_id,kind,questions) values(p_user_id,p_kind,p_questions) returning * into assessment;
  return assessment;
end $$;
create function public.submit_learning_assessment(p_user_id uuid,p_kind text,p_answers jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare assessment public.learning_assessments%rowtype; grade jsonb; since timestamptz; v_metrics jsonb;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  select * into assessment from public.learning_assessments where user_id=p_user_id and kind=p_kind for update;
  if not found then raise exception 'Сначала откройте тест.' using errcode='P0002'; end if;
  if assessment.completed_at is not null then return assessment.result; end if;
  if p_kind='post' then
    perform public.get_learning_assessment(p_user_id,p_kind,assessment.questions);
    select completed_at into since from public.learning_assessments where user_id=p_user_id and kind='pre';
  end if;
  grade:=public.grade_learning_answers(assessment.questions,p_answers);
  select jsonb_build_object('trade_count',count(*),'average_notional',round(avg(entry_price*quantity),2),
    'stop_usage_percent',round(100.0*count(*) filter(where stop_loss is not null)/nullif(count(*),0),2))
    into v_metrics from public.trades where user_id=p_user_id and (since is null or created_at>=since);
  update public.learning_assessments set answers=p_answers,result=grade,metrics=v_metrics,completed_at=clock_timestamp() where id=assessment.id;
  return grade;
end $$;
revoke all on function public.get_learning_assessment(uuid,text,jsonb),public.submit_learning_assessment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.get_learning_assessment(uuid,text,jsonb),public.submit_learning_assessment(uuid,text,jsonb) to service_role;

create function public.register_app_session(p_username text,p_password text,p_token_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account jsonb;
begin
  if p_username is null or char_length(trim(p_username)) not between 2 and 32
    or p_username !~ '^[[:alnum:]_-]+$'
    or p_password is null or char_length(p_password)<8 or octet_length(p_password)>72
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Проверьте логин и пароль регистрации.' using errcode='22023';
  end if;
  account:=public.create_app_user(lower(trim(p_username)),p_password,25000,'user');
  insert into public.app_sessions(user_id,token_hash,expires_at)
    values((account->>'id')::uuid,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',account);
end $$;
revoke all on function public.register_app_session(text,text,text) from public,anon,authenticated;
grant execute on function public.register_app_session(text,text,text) to service_role;

-- Restrict public signup only; existing accounts and staff authentication stay unchanged.
create or replace function public.register_app_session(p_username text,p_password text,p_token_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account jsonb;
begin
  if p_username is null
    or trim(p_username) collate "C" !~ '^[A-Za-z0-9_-]{2,32}$'
    or p_password is null or char_length(p_password) not between 8 and 72
    or p_password collate "C" ~ '[^!-~]'
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Проверьте логин и пароль регистрации.' using errcode='22023';
  end if;
  account:=public.create_app_user(lower(trim(p_username)),p_password,25000,'user');
  insert into public.app_sessions(user_id,token_hash,expires_at)
    values((account->>'id')::uuid,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',account);
end $$;
revoke all on function public.register_app_session(text,text,text) from public,anon,authenticated;
grant execute on function public.register_app_session(text,text,text) to service_role;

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

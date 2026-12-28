-- TradeMind schema snapshot; for a NEW and empty Supabase project only.
-- Snapshot through: 20261222152805
-- Use node scripts/prepare-schema.mjs to add later migrations; do NOT replay older files.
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
create table public.user_stats (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  total_trades integer not null default 0,
  winning_trades integer not null default 0,
  total_pnl numeric not null default 0,
  lessons_completed integer not null default 0,
  tests_passed integer not null default 0,
  last_active_date date,
  created_at timestamptz not null default now()
);
create table public.user_achievements (
  user_id uuid not null references public.app_users(id) on delete cascade,
  achievement_id text not null check(achievement_id in ('first_login','first_lesson','first_test','first_trade_success','trades_10','trades_50','streak_7','streak_30','lessons_3','tests_5')),
  unlocked_at timestamptz not null default now(),
  primary key(user_id,achievement_id)
);
create table public.user_daily_rewards (
  user_id uuid not null references public.app_users(id) on delete cascade,
  day_number integer not null check(day_number in (1,7,30)),
  reward_type text not null check(reward_type in ('chart_frame','demo_balance','scenario')),
  unlocked_at timestamptz not null default now(),
  primary key(user_id,day_number)
);
create table public.user_streak (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  current_streak integer not null default 0 check(current_streak>=0),
  best_streak integer not null default 0 check(best_streak>=current_streak),
  last_active_date date
);
alter table public.user_stats enable row level security;
alter table public.user_achievements enable row level security;
alter table public.user_daily_rewards enable row level security;
alter table public.user_streak enable row level security;
revoke all on public.user_stats,public.user_achievements,public.user_daily_rewards,public.user_streak from public,anon,authenticated;
grant all on public.user_stats,public.user_achievements,public.user_daily_rewards,public.user_streak to service_role;

create function public.refresh_account_stats(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare learner text:=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex');
begin
  insert into public.user_stats(user_id,total_trades,winning_trades,total_pnl,lessons_completed,tests_passed)
  select p_user_id,
    (select count(*) from public.trades where user_id=p_user_id and status<>'cancelled'),
    (select count(*) from public.trades where user_id=p_user_id and status='closed' and realized_pnl>0),
    (select coalesce(sum(realized_pnl),0) from public.trades where user_id=p_user_id and status='closed'),
    (select count(*) from public.course_progress where learner_hash=learner and read_at is not null),
    (select count(*) from public.course_attempts where learner_hash=learner and total>0 and score=total)
  on conflict(user_id) do update set total_trades=excluded.total_trades,winning_trades=excluded.winning_trades,total_pnl=excluded.total_pnl,lessons_completed=excluded.lessons_completed,tests_passed=excluded.tests_passed;
end $$;

create function public.get_account_dashboard(p_token_hash text,p_days integer default 7)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity->'user' is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_days not in (1,7,30,31) or p_days is null then raise exception 'Некорректный диапазон.' using errcode='22023'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  perform public.refresh_account_stats(uid);
  select jsonb_build_object('user',identity->'user','stats',to_jsonb(s)-'user_id',
    'streak',coalesce((select to_jsonb(st)-'user_id' from public.user_streak st where st.user_id=uid),'{"current_streak":0,"best_streak":0,"last_active_date":null}'::jsonb),
    'achievements',coalesce((select jsonb_agg(to_jsonb(a)-'user_id' order by a.unlocked_at) from public.user_achievements a where a.user_id=uid),'[]'::jsonb),
    'daily_rewards',coalesce((select jsonb_agg(to_jsonb(r)-'user_id' order by r.day_number) from public.user_daily_rewards r where r.user_id=uid),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.day) from (
      select day::date::text as day,coalesce(sum(t.realized_pnl),0) as pnl,count(t.id) as trades
      from generate_series((now() at time zone 'UTC')::date-(p_days-1),(now() at time zone 'UTC')::date,interval '1 day') day
      left join public.trades t on t.user_id=uid and t.status='closed' and (t.closed_at at time zone 'UTC')::date=day::date group by day
    ) h),'[]'::jsonb)) into result from public.user_stats s where s.user_id=uid;
  return result;
end $$;
revoke all on function public.refresh_account_stats(uuid),public.get_account_dashboard(text,integer) from public,anon,authenticated;
grant execute on function public.refresh_account_stats(uuid),public.get_account_dashboard(text,integer) to service_role;

create function public.unlock_account_achievements(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare s public.user_stats%rowtype; streak integer;
begin
  select * into s from public.user_stats where user_id=p_user_id;
  if not found then return; end if;
  select best_streak into streak from public.user_streak where user_id=p_user_id;
  insert into public.user_achievements(user_id,achievement_id)
  select p_user_id,id from (values
    ('first_login',s.last_active_date is not null),('first_lesson',s.lessons_completed>=1),
    ('first_test',s.tests_passed>=1),('first_trade_success',s.winning_trades>=1),
    ('trades_10',s.total_trades>=10),('trades_50',s.total_trades>=50),
    ('streak_7',coalesce(streak,0)>=7),('streak_30',coalesce(streak,0)>=30),
    ('lessons_3',s.lessons_completed>=3),('tests_5',s.tests_passed>=5)
  ) as candidates(id,eligible) where eligible on conflict do nothing;
end $$;

create function public.account_stats_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.unlock_account_achievements(new.user_id); return new; end $$;
create trigger account_stats_achievements after insert or update on public.user_stats for each row execute function public.account_stats_changed();

create function public.record_account_activity(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare today date:=(now() at time zone 'UTC')::date; previous public.user_streak%rowtype; n integer;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  select * into previous from public.user_streak where user_id=p_user_id;
  if previous.last_active_date=today then return; end if;
  n:=case when previous.last_active_date=today-1 then previous.current_streak+1 else 1 end;
  insert into public.user_streak(user_id,current_streak,best_streak,last_active_date) values(p_user_id,n,greatest(n,coalesce(previous.best_streak,0)),today)
    on conflict(user_id) do update set current_streak=excluded.current_streak,best_streak=excluded.best_streak,last_active_date=today;
  perform public.refresh_account_stats(p_user_id);
  update public.user_stats set last_active_date=today where user_id=p_user_id;
end $$;

create function public.account_session_activity() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.record_account_activity(new.user_id); return new; end $$;
create trigger account_login_activity after insert on public.app_sessions for each row execute function public.account_session_activity();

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
  if not exists(select 1 from public.user_streak where user_id=u.id and last_active_date=(now() at time zone 'UTC')::date) then
    perform public.record_account_activity(u.id);
    select * into u from public.app_users where id=u.id;
  end if;
  if p_renew and s.expires_at<now()+interval '6 days' then
    update public.app_sessions set expires_at=now()+interval '7 days' where id=s.id and expires_at>now();
    renewed:=found;
  end if;
  return jsonb_build_object('user',jsonb_build_object('id',u.id,'username',u.username,'role',u.role,'balance',u.balance),'session_renewed',renewed);
end $$;
revoke all on function public.unlock_account_achievements(uuid),public.account_stats_changed(),public.record_account_activity(uuid),public.account_session_activity() from public,anon,authenticated;
grant execute on function public.unlock_account_achievements(uuid),public.account_stats_changed(),public.record_account_activity(uuid),public.account_session_activity() to service_role;

create function public.award_account_rewards(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare n integer; added integer;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  select current_streak into n from public.user_streak where user_id=p_user_id and last_active_date=(now() at time zone 'UTC')::date;
  if n is null then return; end if;
  if n>=1 then insert into public.user_daily_rewards(user_id,day_number,reward_type) values(p_user_id,1,'chart_frame') on conflict do nothing; end if;
  if n>=7 then
    insert into public.user_daily_rewards(user_id,day_number,reward_type) values(p_user_id,7,'demo_balance') on conflict do nothing;
    get diagnostics added=row_count;
    if added=1 then update public.app_users set balance=balance+100,updated_at=now() where id=p_user_id; end if;
  end if;
  if n>=30 then insert into public.user_daily_rewards(user_id,day_number,reward_type) values(p_user_id,30,'scenario') on conflict do nothing; end if;
end $$;

create or replace function public.refresh_account_stats(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare learner text:=encode(extensions.digest('user:'||p_user_id::text,'sha256'),'hex');
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  insert into public.user_stats(user_id,total_trades,winning_trades,total_pnl,lessons_completed,tests_passed)
  select p_user_id,
    (select count(*) from public.trades where user_id=p_user_id and status<>'cancelled'),
    (select count(*) from public.trades where user_id=p_user_id and status='closed' and realized_pnl>0),
    (select coalesce(sum(realized_pnl),0) from public.trades where user_id=p_user_id and status='closed'),
    (select count(*) from public.course_progress where learner_hash=learner and read_at is not null),
    (select count(*) from public.course_attempts where learner_hash=learner and total>0 and score=total)
  on conflict(user_id) do update set total_trades=excluded.total_trades,winning_trades=excluded.winning_trades,total_pnl=excluded.total_pnl,lessons_completed=excluded.lessons_completed,tests_passed=excluded.tests_passed;
end $$;
create or replace function public.account_stats_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.unlock_account_achievements(new.user_id); perform public.award_account_rewards(new.user_id); return new; end $$;

create or replace function public.get_authenticated_live_state_core(
  p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null,
  p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null,
  p_asset text default null,p_quantity numeric default null,p_stop numeric default null,
  p_expected_price numeric default null,p_trade_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare auth jsonb; username text; result jsonb;
begin
  select u.username into username from public.app_users u join public.app_sessions s on s.user_id=u.id
    where s.token_hash=p_token_hash and s.expires_at>now() for update of u;
  if not found then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  auth:=public.get_app_session(p_token_hash,true);
  if auth is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_scenario_id='trend-reversal-reward' and not exists(select 1 from public.user_daily_rewards where user_id=(auth->'user'->>'id')::uuid and day_number=30) then
    raise exception 'Сценарий доступен за 30 дней практики подряд.' using errcode='P0403';
  end if;
  begin
    result:=public.get_live_state(username,p_scenario_id,p_prices,p_volumes,25000,p_action,p_session_id,p_candle_ticks,p_asset,p_quantity,p_stop,p_expected_price,p_trade_id);
  exception when serialization_failure then raise exception '%',sqlerrm using errcode='P0409'; end;
  return result||jsonb_build_object('session_renewed',auth->'session_renewed');
end $$;
revoke all on function public.award_account_rewards(uuid) from public,anon,authenticated;
grant execute on function public.award_account_rewards(uuid) to service_role;

create table public.user_preferences (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  currency text not null default 'USD' check(currency in ('USD','EUR','CNY')),
  theme text not null default 'light' check(theme in ('light','dark')),
  date_range text not null default '7D' check(date_range in ('1D','7D','30D','1M')),
  refresh_interval text not null default '1s' check(refresh_interval in ('1s','5s','15s'))
);
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from public,anon,authenticated;
grant all on public.user_preferences to service_role;

create function public.account_preferences(p_token_hash text,p_values jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity->'user' is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  if p_values is not null then
    if jsonb_typeof(p_values)<>'object' or (p_values-'currency'-'theme'-'date_range'-'refresh_interval')<>'{}'::jsonb
      or not (p_values ?& array['currency','theme','date_range','refresh_interval'])
      or p_values->>'currency' is null or p_values->>'currency' not in ('USD','EUR','CNY')
      or p_values->>'theme' is null or p_values->>'theme' not in ('light','dark')
      or p_values->>'date_range' is null or p_values->>'date_range' not in ('1D','7D','30D','1M')
      or p_values->>'refresh_interval' is null or p_values->>'refresh_interval' not in ('1s','5s','15s') then raise exception 'Проверьте настройки аккаунта.' using errcode='22023'; end if;
    insert into public.user_preferences(user_id,currency,theme,date_range,refresh_interval)
    values(uid,p_values->>'currency',p_values->>'theme',p_values->>'date_range',p_values->>'refresh_interval')
    on conflict(user_id) do update set currency=excluded.currency,theme=excluded.theme,date_range=excluded.date_range,refresh_interval=excluded.refresh_interval;
  else insert into public.user_preferences(user_id) values(uid) on conflict do nothing; end if;
  select to_jsonb(p)-'user_id' into result from public.user_preferences p where user_id=uid;
  return result;
end $$;

create or replace function public.get_account_dashboard(p_token_hash text,p_days integer default 7)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity->'user' is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_days not between 1 and 31 or p_days is null then raise exception 'Некорректный диапазон.' using errcode='22023'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  perform public.refresh_account_stats(uid);
  select jsonb_build_object('user',jsonb_build_object('id',u.id,'username',u.username,'role',u.role,'balance',u.balance),'stats',to_jsonb(s)-'user_id',
    'streak',coalesce((select to_jsonb(st)-'user_id' from public.user_streak st where st.user_id=uid),'{"current_streak":0,"best_streak":0,"last_active_date":null}'::jsonb),
    'achievements',coalesce((select jsonb_agg(to_jsonb(a)-'user_id' order by a.unlocked_at) from public.user_achievements a where a.user_id=uid),'[]'::jsonb),
    'daily_rewards',coalesce((select jsonb_agg(to_jsonb(r)-'user_id' order by r.day_number) from public.user_daily_rewards r where r.user_id=uid),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.day) from (
      select day::date::text as day,coalesce(sum(t.realized_pnl),0) as pnl,count(t.id) as trades
      from generate_series((now() at time zone 'UTC')::date-(p_days-1),(now() at time zone 'UTC')::date,interval '1 day') day
      left join public.trades t on t.user_id=uid and t.status='closed' and (t.closed_at at time zone 'UTC')::date=day::date group by day
    ) h),'[]'::jsonb)) into result from public.user_stats s join public.app_users u on u.id=s.user_id where s.user_id=uid;
  return result;
end $$;
revoke all on function public.account_preferences(text,jsonb) from public,anon,authenticated;
grant execute on function public.account_preferences(text,jsonb) to service_role;
alter table public.staff_accounts drop constraint staff_accounts_role_check;
alter table public.staff_accounts add constraint staff_accounts_role_check check(role in ('admin','moderator','organizer','support'));
create function public.manage_staff_account(p_token_hash text,p_target uuid,p_values jsonb default '{}'::jsonb,p_delete boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare actor public.staff_accounts%rowtype; target public.staff_accounts%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('staff-account-management',0));
  select a.* into actor from public.staff_accounts a join public.staff_sessions s on s.staff_id=a.id
    where s.token_hash=p_token_hash and s.expires_at>now() and not a.disabled and a.role='admin' for update of a;
  if not found then raise exception 'Недостаточно прав для этого действия.' using errcode='P0403'; end if;
  if p_values is null or jsonb_typeof(p_values)<>'object' or (p_values-'username'-'password_hash'-'role'-'disabled')<>'{}'::jsonb then raise exception 'Проверьте данные сотрудника.' using errcode='22023'; end if;
  if p_target is null then
    insert into public.staff_accounts(username,password_hash,role) values(p_values->>'username',p_values->>'password_hash',p_values->>'role') returning * into target;
  else
    select * into target from public.staff_accounts where id=p_target for update;
    if not found then raise exception 'Сотрудник не найден.' using errcode='P0002'; end if;
    if target.id=actor.id and (p_delete or coalesce((p_values->>'disabled')::boolean,false) or (p_values ? 'role' and p_values->>'role'<>actor.role)) then
      raise exception 'Нельзя удалить, отключить или понизить собственный аккаунт.' using errcode='P0409';
    end if;
    if target.role='admin' and not target.disabled and (p_delete or coalesce((p_values->>'disabled')::boolean,false) or (p_values ? 'role' and p_values->>'role'<>'admin'))
      and (select count(*) from public.staff_accounts where role='admin' and not disabled)<=1 then raise exception 'Нельзя отключить последнего администратора.' using errcode='P0409'; end if;
    if p_delete then delete from public.staff_accounts where id=p_target; return jsonb_build_object('ok',true); end if;
    update public.staff_accounts set username=coalesce(p_values->>'username',username),password_hash=coalesce(p_values->>'password_hash',password_hash),
      role=coalesce(p_values->>'role',role),disabled=coalesce((p_values->>'disabled')::boolean,disabled) where id=p_target returning * into target;
    if p_values ? 'role' or p_values ? 'password_hash' or target.disabled then delete from public.staff_sessions where staff_id=p_target; end if;
  end if;
  return jsonb_build_object('account',jsonb_build_object('id',target.id,'username',target.username,'role',target.role,'disabled',target.disabled));
end $$;
revoke all on function public.manage_staff_account(text,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.manage_staff_account(text,uuid,jsonb,boolean) to service_role;

drop index public.staff_single_admin;

create index trades_user_closed_profit_idx on public.trades(user_id,closed_at desc) where status='closed';
create function public.get_leaderboard(p_token_hash text,p_page integer default 1)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if public.get_app_session(p_token_hash,false) is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_page is null or p_page not between 1 and 10000 then raise exception 'Проверьте параметры списка.' using errcode='22023'; end if;
  with profits as (
    select user_id,coalesce(sum(realized_pnl),0) as total_pnl,max(closed_at) filter(where realized_pnl>0) as last_profitable_trade_at
    from public.trades where status='closed' group by user_id
  ), ranked as (
    select row_number() over(order by u.balance desc,coalesce(p.total_pnl,0) desc,p.last_profitable_trade_at desc nulls last,u.username,u.id) as rank,
      u.username,u.balance,coalesce(p.total_pnl,0) as total_pnl,p.last_profitable_trade_at
    from public.app_users u left join profits p on p.user_id=u.id
    where u.auth_user_id is null or exists(select 1 from auth.users a where a.id=u.auth_user_id and a.email_confirmed_at is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now()))
  ) select jsonb_build_object('leaders',coalesce((select jsonb_agg(to_jsonb(r) order by r.rank) from (select * from ranked order by rank offset (p_page-1)*20 limit 20) r),'[]'::jsonb),
    'total',(select count(*) from ranked),'page',p_page) into result;
  return result;
end $$;
revoke all on function public.get_leaderboard(text,integer) from public,anon,authenticated;
grant execute on function public.get_leaderboard(text,integer) to service_role;

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(trim(title)) between 3 and 120),
  event_date date not null check(event_date between '2000-01-01'::date and '2100-12-31'::date),
  created_by uuid references public.staff_accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tournaments_date_idx on public.tournaments(event_date,id);
create index tournaments_creator_idx on public.tournaments(created_by);
create table public.tournament_registrations (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.app_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(tournament_id,user_id)
);
create index tournament_registrations_user_idx on public.tournament_registrations(user_id);
alter table public.tournaments enable row level security;
alter table public.tournament_registrations enable row level security;
revoke all on public.tournaments,public.tournament_registrations from public,anon,authenticated;
grant all on public.tournaments,public.tournament_registrations to service_role;

create function public.list_tournaments(p_token_hash text,p_status text default 'active',p_query text default '',p_page integer default 1)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; today date:=(now() at time zone 'UTC')::date; result jsonb;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  if p_status is null or p_status not in ('active','upcoming','past') or p_query is null or length(p_query)>100 or p_page is null or p_page not between 1 and 10000 then raise exception 'Проверьте параметры списка.' using errcode='22023'; end if;
  with filtered as (
    select t.id,t.title,t.event_date,
      (select count(*) from public.tournament_registrations r where r.tournament_id=t.id) as participants,
      exists(select 1 from public.tournament_registrations r where r.tournament_id=t.id and r.user_id=uid) as registered
    from public.tournaments t where position(lower(trim(p_query)) in lower(t.title))>0
      and case p_status when 'active' then t.event_date=today when 'upcoming' then t.event_date>today else t.event_date<today end
  ) select jsonb_build_object('tournaments',coalesce((select jsonb_agg(to_jsonb(r) order by r.event_date,r.id) from (select * from filtered order by event_date,id offset (p_page-1)*12 limit 12) r),'[]'::jsonb),
    'total',(select count(*) from filtered),'page',p_page,'today',today) into result;
  return result;
end $$;

create function public.register_for_tournament(p_token_hash text,p_tournament_id uuid,p_register boolean default true)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; event public.tournaments%rowtype;
begin
  identity:=public.get_app_session(p_token_hash,false);
  if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  uid:=(identity->'user'->>'id')::uuid;
  select * into event from public.tournaments where id=p_tournament_id for share;
  if not found then raise exception 'Турнир не найден.' using errcode='P0002'; end if;
  if p_register is null then raise exception 'Проверьте параметры регистрации.' using errcode='22023'; end if;
  if p_register then
    if event.event_date<(now() at time zone 'UTC')::date then raise exception 'Регистрация на прошедший турнир закрыта.' using errcode='P0409'; end if;
    insert into public.tournament_registrations(tournament_id,user_id) values(event.id,uid) on conflict do nothing;
  else delete from public.tournament_registrations where tournament_id=event.id and user_id=uid; end if;
  return jsonb_build_object('registered',p_register);
end $$;

create function public.manage_tournament(p_token_hash text,p_target uuid,p_title text default null,p_event_date date default null,p_delete boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare actor public.staff_accounts%rowtype; event public.tournaments%rowtype;
begin
  select a.* into actor from public.staff_accounts a join public.staff_sessions s on s.staff_id=a.id
    where s.token_hash=p_token_hash and s.expires_at>now() and not a.disabled and a.role in ('admin','organizer') for share of a;
  if not found then raise exception 'Недостаточно прав для этого действия.' using errcode='P0403'; end if;
  if p_target is null then
    insert into public.tournaments(title,event_date,created_by) values(trim(p_title),p_event_date,actor.id) returning * into event;
  else
    select * into event from public.tournaments where id=p_target for update;
    if not found then raise exception 'Турнир не найден.' using errcode='P0002'; end if;
    if actor.role<>'admin' and event.created_by is distinct from actor.id then raise exception 'Можно изменять только свои турниры.' using errcode='P0403'; end if;
    if p_delete then delete from public.tournaments where id=p_target; return jsonb_build_object('ok',true); end if;
    update public.tournaments set title=trim(p_title),event_date=p_event_date,updated_at=now() where id=p_target returning * into event;
  end if;
  return jsonb_build_object('tournament',jsonb_build_object('id',event.id,'title',event.title,'event_date',event.event_date));
end $$;
revoke all on function public.list_tournaments(text,text,text,integer),public.register_for_tournament(text,uuid,boolean),public.manage_tournament(text,uuid,text,date,boolean) from public,anon,authenticated;
grant execute on function public.list_tournaments(text,text,text,integer),public.register_for_tournament(text,uuid,boolean),public.manage_tournament(text,uuid,text,date,boolean) to service_role;

create schema if not exists app_private;
revoke all on schema app_private from public,anon,authenticated;
grant usage on schema app_private to service_role;
create function app_private.leaderboard_auth_visible(p_id uuid)
returns boolean language sql security definer set search_path='' as $$
  select exists(select 1 from auth.users where id=p_id and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<=now()));
$$;
revoke all on function app_private.leaderboard_auth_visible(uuid) from public,anon,authenticated;
grant execute on function app_private.leaderboard_auth_visible(uuid) to service_role;
create or replace function public.get_leaderboard(p_token_hash text,p_page integer default 1)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if public.get_app_session(p_token_hash,false) is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
  if p_page is null or p_page not between 1 and 10000 then raise exception 'Проверьте параметры списка.' using errcode='22023'; end if;
  with profits as (
    select user_id,coalesce(sum(realized_pnl),0) as total_pnl,max(closed_at) filter(where realized_pnl>0) as last_profitable_trade_at
    from public.trades where status='closed' group by user_id
  ), ranked as (
    select row_number() over(order by u.balance desc,coalesce(p.total_pnl,0) desc,p.last_profitable_trade_at desc nulls last,u.username,u.id) as rank,
      u.username,u.balance,coalesce(p.total_pnl,0) as total_pnl,p.last_profitable_trade_at
    from public.app_users u left join profits p on p.user_id=u.id
    where u.auth_user_id is null or app_private.leaderboard_auth_visible(u.auth_user_id)
  ) select jsonb_build_object('leaders',coalesce((select jsonb_agg(to_jsonb(r) order by r.rank) from (select * from ranked order by rank offset (p_page-1)*20 limit 20) r),'[]'::jsonb),
    'total',(select count(*) from ranked),'page',p_page) into result;
  return result;
end $$;

alter table public.user_daily_rewards add column reward_key text;
update public.user_daily_rewards set reward_key=case day_number when 1 then 'first_login' when 7 then 'streak_7' when 30 then 'streak_30' end;
alter table public.user_daily_rewards alter column reward_key set not null;
alter table public.user_daily_rewards drop constraint user_daily_rewards_pkey;
alter table public.user_daily_rewards alter column day_number drop not null;
alter table public.user_daily_rewards add primary key(user_id,reward_key);
alter table public.user_daily_rewards add constraint user_daily_rewards_key_check check(reward_key in ('first_login','first_lesson','first_test','first_trade_success','trades_10','trades_50','streak_7','streak_30','lessons_3','tests_5'));
alter table public.user_daily_rewards drop constraint user_daily_rewards_reward_type_check;
alter table public.user_daily_rewards add constraint user_daily_rewards_reward_type_check check(reward_type in ('chart_frame','demo_balance','scenario','cosmetic'));
create or replace function public.award_account_rewards(p_user_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare n integer; added integer;
begin
  perform 1 from public.app_users where id=p_user_id for update;
  if not found then return; end if;
  select current_streak into n from public.user_streak where user_id=p_user_id and last_active_date=(now() at time zone 'UTC')::date;
  if n>=1 then insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key) values(p_user_id,1,'chart_frame','first_login') on conflict do nothing; end if;
  if n>=7 then
    insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key) values(p_user_id,7,'demo_balance','streak_7') on conflict do nothing;
    get diagnostics added=row_count;
    if added=1 then update public.app_users set balance=balance+100,updated_at=now() where id=p_user_id; end if;
  end if;
  if n>=30 then insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key) values(p_user_id,30,'scenario','streak_30') on conflict do nothing; end if;
  insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key)
    select p_user_id,null,'cosmetic',achievement_id from public.user_achievements
    where user_id=p_user_id and achievement_id in ('first_lesson','first_test','first_trade_success','trades_10','trades_50','lessons_3','tests_5') on conflict do nothing;
end $$;
create function public.account_achievement_reward() returns trigger
language plpgsql security invoker set search_path='' as $$
begin perform public.award_account_rewards(new.user_id); return new; end $$;
create trigger account_achievement_reward after insert on public.user_achievements for each row execute function public.account_achievement_reward();
insert into public.user_daily_rewards(user_id,day_number,reward_type,reward_key)
  select user_id,null,'cosmetic',achievement_id from public.user_achievements
  where achievement_id in ('first_lesson','first_test','first_trade_success','trades_10','trades_50','lessons_3','tests_5') on conflict do nothing;
revoke all on function public.account_achievement_reward() from public,anon,authenticated;
grant execute on function public.account_achievement_reward() to service_role;

-- Virtual assets only. All writes are server-only and use locked account rows.
create table public.user_notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.app_users(id) on delete cascade,
 kind text not null, data jsonb not null default '{}', dedupe_key text not null,
 created_at timestamptz not null default now(), read_at timestamptz,
 unique(user_id,dedupe_key)
);
create index notifications_user_date_idx on public.user_notifications(user_id,created_at desc,id);
create table public.policy_versions(version text primary key,title text not null,created_at timestamptz not null default now());
create function public.notify_policy_change() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.user_notifications(user_id,kind,data,dedupe_key)
 select id,'policy',jsonb_build_object('title',new.title,'version',new.version),'policy:'||new.version from public.app_users on conflict do nothing;
 return new;
end $$;
create trigger policy_notification after insert on public.policy_versions for each row execute function public.notify_policy_change();
create function public.notify_account_reward() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.user_notifications(user_id,kind,data,dedupe_key) values(new.user_id,'reward',jsonb_build_object('key',new.reward_key,'type',new.reward_type,'amount',case when new.reward_type='demo_balance' then 100 else 0 end),'reward:'||new.reward_key) on conflict do nothing;
 return new;
end $$;
create trigger account_reward_notification after insert on public.user_daily_rewards for each row execute function public.notify_account_reward();

create table public.storage_assets(symbol text primary key,apr numeric(5,2) not null check(apr between 0.1 and 2));
insert into public.storage_assets values('BTC',0.1),('ETH',1.5),('SOL',2),('XMR',0.2),('XRP',0.5),('LTC',0.3),('TON',1.8),('POL',2),('BNB',1),('TRX',1.2);
create table public.asset_quotes(symbol text primary key references public.storage_assets(symbol),price_usd numeric not null check(price_usd>0 and price_usd<1000000000),quoted_at timestamptz not null,provider text not null check(provider='CoinGecko'));
create table public.user_asset_balances (
 user_id uuid not null references public.app_users(id) on delete cascade,symbol text not null references public.storage_assets(symbol),
 available numeric(36,18) not null default 0 check(available>=0),staked numeric(36,18) not null default 0 check(staked>=0),
 accrued_at timestamptz not null default now(),primary key(user_id,symbol)
);
create table public.earn_accruals (
 user_id uuid not null,symbol text not null,day date not null,quantity numeric(48,30) not null default 0 check(quantity>=0),paid_at timestamptz,
 primary key(user_id,symbol,day),foreign key(user_id,symbol) references public.user_asset_balances(user_id,symbol) on delete cascade
);
create table public.storage_transactions (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.app_users(id) on delete cascade,
 symbol text not null references public.storage_assets(symbol),action text not null check(action in ('buy','sell','stake','unstake','earn')),
 quantity numeric(36,18) not null check(quantity>0),price_usd numeric,cash_delta numeric(18,2) not null default 0,
 request_id uuid not null,created_at timestamptz not null default now(),unique(user_id,request_id)
);
create index storage_transactions_user_date_idx on public.storage_transactions(user_id,created_at desc);

-- Caller holds app_users FOR UPDATE before taking a holding lock; this order is shared by cron.
create function public.accrue_storage_earn(p_user uuid,p_symbol text,p_until timestamptz default now()) returns void
language plpgsql security invoker set search_path='' as $$
declare holding public.user_asset_balances%rowtype; cursor_at timestamptz; boundary timestamptz; day_key date; rate numeric; reward record; paid numeric;
begin
 select * into holding from public.user_asset_balances where user_id=p_user and symbol=p_symbol for update;
 if not found then return; end if;
 select apr into rate from public.storage_assets where symbol=p_symbol;
 cursor_at:=holding.accrued_at;
 while cursor_at<p_until loop
  day_key:=(cursor_at at time zone 'UTC')::date;
  boundary:=least(p_until,((day_key+1)::timestamp at time zone 'UTC'));
  if holding.staked>0 then
   insert into public.earn_accruals(user_id,symbol,day,quantity)
   values(p_user,p_symbol,day_key,holding.staked*rate/100*extract(epoch from boundary-cursor_at)/31536000)
   on conflict(user_id,symbol,day) do update set quantity=public.earn_accruals.quantity+excluded.quantity;
  end if;
  cursor_at:=boundary;
 end loop;
 update public.user_asset_balances set accrued_at=greatest(accrued_at,p_until) where user_id=p_user and symbol=p_symbol;
 for reward in select * from public.earn_accruals where user_id=p_user and symbol=p_symbol and day<(p_until at time zone 'UTC')::date and paid_at is null order by day for update loop
  paid:=trunc(reward.quantity,18);
  if paid>0 then
   update public.user_asset_balances set available=available+paid where user_id=p_user and symbol=p_symbol;
   insert into public.storage_transactions(user_id,symbol,action,quantity,request_id) values(p_user,p_symbol,'earn',paid,gen_random_uuid());
   insert into public.user_notifications(user_id,kind,data,dedupe_key) values(p_user,'earn',jsonb_build_object('symbol',p_symbol,'quantity',paid,'day',reward.day),'earn:'||p_symbol||':'||reward.day) on conflict do nothing;
  end if;
  update public.earn_accruals set paid_at=now() where user_id=p_user and symbol=p_symbol and day=reward.day;
 end loop;
end $$;

create function public.storage_state(p_token_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 select jsonb_build_object('balance',(select balance from public.app_users where id=uid),'assets',jsonb_agg(jsonb_build_object(
 'symbol',a.symbol,'apr',a.apr,'price_usd',q.price_usd,'quoted_at',q.quoted_at,'available',coalesce(h.available,0),'staked',coalesce(h.staked,0)) order by a.symbol),
 'quotes_available',bool_and(q.quoted_at>now()-interval '6 minutes' and q.quoted_at<=now()+interval '30 seconds')) into result
 from public.storage_assets a left join public.asset_quotes q on q.symbol=a.symbol left join public.user_asset_balances h on h.symbol=a.symbol and h.user_id=uid;
 return result;
end $$;

create function public.storage_order(p_token_hash text,p_symbol text,p_action text,p_quantity numeric,p_request_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; cash numeric; quote public.asset_quotes%rowtype; holding public.user_asset_balances%rowtype; cost numeric; previous public.storage_transactions%rowtype;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 if p_symbol is null or not exists(select 1 from public.storage_assets where symbol=p_symbol) or p_action is null or p_action not in ('buy','sell','stake','unstake') or p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity<=0 or p_quantity>1000000000000 or p_quantity<>trunc(p_quantity,12) or p_request_id is null then raise exception 'Проверьте монету и количество.' using errcode='22023'; end if;
 select balance into cash from public.app_users where id=uid for update;
 select * into previous from public.storage_transactions where user_id=uid and request_id=p_request_id;
 if found then
  if previous.symbol<>p_symbol or previous.action<>p_action or previous.quantity<>p_quantity then raise exception 'Повторный запрос содержит другие данные.' using errcode='P0409'; end if;
  return public.storage_state(p_token_hash);
 end if;
 insert into public.user_asset_balances(user_id,symbol) values(uid,p_symbol) on conflict do nothing;
 perform public.accrue_storage_earn(uid,p_symbol);
 select * into holding from public.user_asset_balances where user_id=uid and symbol=p_symbol for update;
 if p_action in ('buy','sell') then
  select * into quote from public.asset_quotes where symbol=p_symbol;
  if not found or quote.quoted_at<now()-interval '6 minutes' or quote.quoted_at>now()+interval '30 seconds' then raise exception 'Обновите цены перед сделкой.' using errcode='P0409'; end if;
  cost:=case when p_action='buy' then ceil(p_quantity*quote.price_usd*100)/100 else floor(p_quantity*quote.price_usd*100)/100 end;
  if cost<0.01 then raise exception 'Минимальная сумма — $0.01.' using errcode='22023'; end if;
  if p_action='buy' then
   if cash<cost then raise exception 'Недостаточно средств: нужно $%, доступно $%.',cost,cash using errcode='P0409'; end if;
   update public.app_users set balance=balance-cost where id=uid;
   update public.user_asset_balances set available=available+p_quantity where user_id=uid and symbol=p_symbol;
  else
   if holding.available<p_quantity then raise exception 'Недостаточно монет: доступно % %.',holding.available,p_symbol using errcode='P0409'; end if;
   update public.app_users set balance=balance+cost where id=uid;
   update public.user_asset_balances set available=available-p_quantity where user_id=uid and symbol=p_symbol;
  end if;
 elsif p_action='stake' then
  if holding.available<p_quantity then raise exception 'Недостаточно монет для Earn.' using errcode='P0409'; end if;
  update public.user_asset_balances set available=available-p_quantity,staked=staked+p_quantity where user_id=uid and symbol=p_symbol;
 else
  if holding.staked<p_quantity then raise exception 'Недостаточно монет в Earn.' using errcode='P0409'; end if;
  update public.user_asset_balances set available=available+p_quantity,staked=staked-p_quantity where user_id=uid and symbol=p_symbol;
 end if;
 insert into public.storage_transactions(user_id,symbol,action,quantity,price_usd,cash_delta,request_id)
 values(uid,p_symbol,p_action,p_quantity,quote.price_usd,case when p_action='buy' then -cost when p_action='sell' then cost else 0 end,p_request_id);
 return public.storage_state(p_token_hash);
end $$;

create function public.account_notifications(p_token_hash text,p_read boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 if p_read then update public.user_notifications set read_at=now() where user_id=uid and read_at is null; end if;
 return jsonb_build_object('unread',(select count(*) from public.user_notifications where user_id=uid and read_at is null),'items',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc,n.id) from (select id,kind,data,created_at,read_at from public.user_notifications where user_id=uid order by created_at desc,id limit 30) n),'[]'));
end $$;

create function public.get_page_bootstrap(p_user_hash text,p_staff_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; prefs jsonb; staff jsonb; rewards jsonb;
begin
 if p_user_hash is not null then identity:=public.get_app_session(p_user_hash,false); end if;
 uid:=(identity->'user'->>'id')::uuid;
 if uid is not null then
  select to_jsonb(p)-'user_id'-'updated_at' into prefs from public.user_preferences p where user_id=uid;
  select coalesce(jsonb_agg(to_jsonb(r)-'user_id'),'[]') into rewards from public.user_daily_rewards r where user_id=uid;
 end if;
 if p_staff_hash is not null then
  select jsonb_build_object('id',a.id,'username',a.username,'role',a.role) into staff from public.staff_accounts a join public.staff_sessions s on s.staff_id=a.id where s.token_hash=p_staff_hash and s.expires_at>now() and not a.disabled;
 end if;
 return jsonb_build_object('user',identity->'user','preferences',prefs,'rewards',coalesce(rewards,'[]'),'staff',staff);
end $$;

create function public.change_legacy_password(p_token_hash text,p_current text,p_new text) returns boolean language plpgsql security invoker set search_path='' as $$
declare identity jsonb; account public.app_users%rowtype;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 select * into account from public.app_users where id=(identity->'user'->>'id')::uuid for update;
 if account.auth_user_id is not null then raise exception 'Используйте вход по email.' using errcode='P0409'; end if;
 if p_current is null or length(p_current)>72 or account.password_hash<>extensions.crypt(p_current,account.password_hash) then raise exception 'Неверный текущий пароль.' using errcode='P0403'; end if;
 if p_new is null or length(p_new) not between 8 and 72 or p_new!~'^[!-~]+$' then raise exception 'Пароль: 8–72 символа — латинские буквы, цифры и знаки, без пробелов.' using errcode='22023'; end if;
 update public.app_users set password_hash=extensions.crypt(p_new,extensions.gen_salt('bf')),updated_at=now() where id=account.id;
 delete from public.app_sessions where user_id=account.id;
 return true;
end $$;

-- No anonymous/authenticated access, including direct PostgREST RPC calls.
do $$ declare item text; signature regprocedure; begin
 foreach item in array array['user_notifications','policy_versions','storage_assets','asset_quotes','user_asset_balances','earn_accruals','storage_transactions'] loop
  execute format('alter table public.%I enable row level security',item);
  execute format('revoke all on table public.%I from public,anon,authenticated',item);
  execute format('grant all on table public.%I to service_role',item);
 end loop;
 for signature in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('notify_policy_change','notify_account_reward','accrue_storage_earn','storage_state','storage_order','account_notifications','get_page_bootstrap','change_legacy_password') loop
  execute format('revoke all on function %s from public,anon,authenticated',signature);
  execute format('grant execute on function %s to service_role',signature);
 end loop;
end $$;
-- Tournament rewards are configured as ordered amounts: first item = first place.
alter table public.tournaments add column description text not null default '' check(length(description)<=4000),
 add column participant_limit integer check(participant_limit between 1 and 100000),
 add column prize_type text not null default 'none' check(prize_type in ('none','virtual','external')),
 add column prize_pool numeric(18,2) not null default 0 check(prize_pool>=0 and prize_pool<=1000000000),
 add column prizes jsonb not null default '[]' check(jsonb_typeof(prizes)='array' and jsonb_array_length(prizes)<=100),
 add column settled_at timestamptz;
create table public.tournament_results (
 tournament_id uuid not null references public.tournaments(id) on delete restrict,user_id uuid not null references public.app_users(id) on delete cascade,
 place integer not null check(place>0),pnl numeric not null,prize numeric(18,2) not null default 0 check(prize>=0),paid_at timestamptz,
 primary key(tournament_id,user_id),unique(tournament_id,place)
);
create index tournament_results_user_idx on public.tournament_results(user_id);
alter table public.tournament_results enable row level security;
revoke all on public.tournament_results from public,anon,authenticated;
grant all on public.tournament_results to service_role;

-- Keep old signature for server-side compatibility; all extended edits use this function.
create function public.save_tournament(p_token_hash text,p_target uuid,p_values jsonb,p_delete boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare actor public.staff_accounts%rowtype; event public.tournaments%rowtype; item jsonb; total numeric:=0; pool numeric; cap integer; date_value date; kind text;
begin
 select a.* into actor from public.staff_accounts a join public.staff_sessions s on s.staff_id=a.id where s.token_hash=p_token_hash and s.expires_at>now() and not a.disabled and a.role in ('admin','organizer') for share of a;
 if not found then raise exception 'Недостаточно прав для этого действия.' using errcode='P0403'; end if;
 if p_target is not null then
  select * into event from public.tournaments where id=p_target for update;
  if not found then raise exception 'Турнир не найден.' using errcode='P0002'; end if;
  if actor.role<>'admin' and event.created_by is distinct from actor.id then raise exception 'Можно изменять только свои турниры.' using errcode='P0403'; end if;
  if event.settled_at is not null then raise exception 'Турнир уже завершён.' using errcode='P0409'; end if;
  if p_delete then delete from public.tournaments where id=p_target; return jsonb_build_object('ok',true); end if;
 end if;
 if p_values is null or jsonb_typeof(p_values)<>'object' or length(trim(coalesce(p_values->>'title',''))) not between 3 and 120 or length(coalesce(p_values->>'description',''))>4000 or coalesce(p_values->>'event_date','')!~'^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception 'Проверьте данные турнира.' using errcode='22023'; end if;
 date_value:=(p_values->>'event_date')::date; kind:=coalesce(p_values->>'prize_type','none'); pool:=coalesce((p_values->>'prize_pool')::numeric,0); cap:=(p_values->>'participant_limit')::integer;
 if kind not in ('none','virtual','external') or pool::text in ('NaN','Infinity','-Infinity') or pool<0 or pool>1000000000 or pool<>round(pool,2) or (cap is not null and cap not between 1 and 100000) or jsonb_typeof(coalesce(p_values->'prizes','[]'))<>'array' or jsonb_array_length(coalesce(p_values->'prizes','[]'))>100 then raise exception 'Проверьте призы и количество участников.' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(coalesce(p_values->'prizes','[]')) loop
  if jsonb_typeof(item)<>'number' or item::text!~'^[0-9]+(\.[0-9]{1,2})?$' or item::numeric<=0 then raise exception 'Укажите положительную сумму для каждого призового места.' using errcode='22023'; end if;
  total:=total+item::numeric;
 end loop;
 if total>pool or (kind='none' and (pool<>0 or total<>0)) or (kind<>'none' and (pool<=0 or total<=0)) then raise exception 'Сумма призов должна быть не больше призового пула.' using errcode='22023'; end if;
 if p_target is not null then
  if cap is not null and cap<(select count(*) from public.tournament_registrations where tournament_id=p_target) then raise exception 'Лимит меньше числа зарегистрированных участников.' using errcode='P0409'; end if;
  if event.event_date<=(now() at time zone 'UTC')::date and exists(select 1 from public.tournament_registrations where tournament_id=p_target) and (event.event_date<>date_value or event.prize_type<>kind or event.prize_pool<>pool or event.prizes<>coalesce(p_values->'prizes','[]')) then raise exception 'Нельзя менять призы и дату начавшегося турнира.' using errcode='P0409'; end if;
  update public.tournaments set title=trim(p_values->>'title'),description=coalesce(p_values->>'description',''),event_date=date_value,prize_type=kind,prize_pool=pool,prizes=coalesce(p_values->'prizes','[]'),participant_limit=cap,updated_at=now() where id=p_target returning * into event;
 else
  insert into public.tournaments(title,description,event_date,prize_type,prize_pool,prizes,participant_limit,created_by) values(trim(p_values->>'title'),coalesce(p_values->>'description',''),date_value,kind,pool,coalesce(p_values->'prizes','[]'),cap,actor.id) returning * into event;
 end if;
 return jsonb_build_object('tournament',to_jsonb(event));
end $$;

create or replace function public.manage_tournament(p_token_hash text,p_target uuid,p_title text default null,p_event_date date default null,p_delete boolean default false) returns jsonb language sql security invoker set search_path='' as $$
 select public.save_tournament(p_token_hash,p_target,jsonb_build_object('title',p_title,'event_date',p_event_date),p_delete);
$$;

create or replace function public.register_for_tournament(p_token_hash text,p_tournament_id uuid,p_register boolean default true) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; event public.tournaments%rowtype; registered boolean;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 select * into event from public.tournaments where id=p_tournament_id for update;
 if not found then raise exception 'Турнир не найден.' using errcode='P0002'; end if;
 if p_register is null then raise exception 'Проверьте параметры регистрации.' using errcode='22023'; end if;
 if event.settled_at is not null or event.event_date<(now() at time zone 'UTC')::date then raise exception 'Турнир уже завершён.' using errcode='P0409'; end if;
 select exists(select 1 from public.tournament_registrations where tournament_id=event.id and user_id=uid) into registered;
 if p_register and not registered then
  if event.participant_limit is not null and (select count(*) from public.tournament_registrations where tournament_id=event.id)>=event.participant_limit then raise exception 'Свободных мест нет.' using errcode='P0409'; end if;
  insert into public.tournament_registrations(tournament_id,user_id) values(event.id,uid);
 elsif not p_register then delete from public.tournament_registrations where tournament_id=event.id and user_id=uid;
 end if;
 return jsonb_build_object('registered',p_register);
end $$;

create or replace function public.list_tournaments(p_token_hash text,p_status text default 'active',p_query text default '',p_page integer default 1) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; today date:=(now() at time zone 'UTC')::date; result jsonb;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 if p_status is null or p_status not in ('active','upcoming','past') or p_query is null or length(p_query)>100 or p_page is null or p_page not between 1 and 10000 then raise exception 'Проверьте параметры списка.' using errcode='22023'; end if;
 with filtered as (
 select t.id,t.title,t.description,t.event_date,t.prize_type,t.prize_pool,t.prizes,t.participant_limit,t.settled_at,
 (select count(*) from public.tournament_registrations r where r.tournament_id=t.id) participants,
 exists(select 1 from public.tournament_registrations r where r.tournament_id=t.id and r.user_id=uid) registered,
 coalesce((select jsonb_agg(jsonb_build_object('place',r.place,'username',u.username,'pnl',r.pnl,'prize',r.prize) order by r.place) from public.tournament_results r join public.app_users u on u.id=r.user_id where r.tournament_id=t.id and r.place<=greatest(jsonb_array_length(t.prizes),10)),'[]') results
 from public.tournaments t where position(lower(trim(p_query)) in lower(t.title))>0 and case p_status when 'active' then t.event_date=today when 'upcoming' then t.event_date>today else t.event_date<today end
 ) select jsonb_build_object('tournaments',coalesce((select jsonb_agg(to_jsonb(r) order by r.event_date,r.id) from (select * from filtered order by event_date,id offset (p_page-1)*12 limit 12) r),'[]'),'total',(select count(*) from filtered),'page',p_page,'today',today) into result;
 return result;
end $$;

create function public.settle_tournament(p_id uuid) returns void language plpgsql security invoker set search_path='' as $$
declare event public.tournaments%rowtype; participant record; amount numeric; begins_at timestamptz; ends_at timestamptz;
begin
 select * into event from public.tournaments where id=p_id for update;
 if not found or event.settled_at is not null or event.event_date>=(now() at time zone 'UTC')::date then return; end if;
 begins_at:=event.event_date::timestamp at time zone 'UTC'; ends_at:=(event.event_date+1)::timestamp at time zone 'UTC';
 -- Lock eligible accounts in a stable order before crediting any winner.
 perform u.id from public.app_users u join public.tournament_registrations r on r.user_id=u.id where r.tournament_id=p_id order by u.id for update of u;
 for participant in
  select r.user_id,row_number() over(order by coalesce(sum(t.realized_pnl),0) desc,max(t.closed_at) filter(where t.realized_pnl>0) asc nulls last,r.created_at,r.user_id) place,coalesce(sum(t.realized_pnl),0) pnl
  from public.tournament_registrations r left join public.trades t on t.user_id=r.user_id and t.status='closed' and t.created_at>=greatest(begins_at,r.created_at) and t.created_at<ends_at and t.closed_at>=begins_at and t.closed_at<ends_at
  where r.tournament_id=p_id group by r.user_id,r.created_at
 loop
  amount:=case when event.prize_type='virtual' then coalesce((event.prizes->>(participant.place::integer-1))::numeric,0) else 0 end;
  insert into public.tournament_results(tournament_id,user_id,place,pnl,prize,paid_at) values(p_id,participant.user_id,participant.place,participant.pnl,amount,case when amount>0 then now() else null end);
  if amount>0 then
   update public.app_users set balance=balance+amount where id=participant.user_id;
   insert into public.user_notifications(user_id,kind,data,dedupe_key) values(participant.user_id,'tournament',jsonb_build_object('title',event.title,'place',participant.place,'amount',amount),'tournament:'||p_id) on conflict do nothing;
  end if;
 end loop;
 update public.tournaments set settled_at=now(),updated_at=now() where id=p_id;
end $$;

create function public.settle_daily_economy() returns void language plpgsql security invoker set search_path='' as $$
declare item record;
begin
 -- Serializes overlapping cron/manual retries. User orders take account locks, never tournament locks.
 if not pg_try_advisory_xact_lock(174309821) then return; end if;
 for item in select id from public.tournaments where settled_at is null and event_date<(now() at time zone 'UTC')::date order by event_date,id loop
  perform public.settle_tournament(item.id);
 end loop;
 for item in select distinct user_id from public.user_asset_balances where staked>0 or exists(select 1 from public.earn_accruals e where e.user_id=user_asset_balances.user_id and e.paid_at is null and e.day<(now() at time zone 'UTC')::date) order by user_id loop
  perform id from public.app_users where id=item.user_id for update;
  perform public.accrue_storage_earn(item.user_id,h.symbol,now()) from public.user_asset_balances h where h.user_id=item.user_id order by h.symbol;
 end loop;
end $$;
revoke all on function public.save_tournament(text,uuid,jsonb,boolean),public.settle_tournament(uuid),public.settle_daily_economy() from public,anon,authenticated;
grant execute on function public.save_tournament(text,uuid,jsonb,boolean),public.settle_tournament(uuid),public.settle_daily_economy() to service_role;

create extension if not exists pg_cron;
select cron.schedule('trademind-daily-economy','0 0 * * *','select public.settle_daily_economy()');

-- Use account -> tournament lock order everywhere, including midnight activity and concurrent registrations.
create or replace function public.settle_tournament(p_id uuid) returns void language plpgsql security invoker set search_path='' as $$
declare event public.tournaments%rowtype; participant record; amount numeric; begins_at timestamptz; ends_at timestamptz;
begin
 select * into event from public.tournaments where id=p_id;
 if not found or event.settled_at is not null or event.event_date>=(now() at time zone 'UTC')::date then return; end if;
 perform u.id from public.app_users u join public.tournament_registrations r on r.user_id=u.id where r.tournament_id=p_id order by u.id for update of u;
 select * into event from public.tournaments where id=p_id for update;
 if not found or event.settled_at is not null or event.event_date>=(now() at time zone 'UTC')::date then return; end if;
 begins_at:=event.event_date::timestamp at time zone 'UTC'; ends_at:=(event.event_date+1)::timestamp at time zone 'UTC';
 -- Lock eligible accounts in a stable order before crediting any winner.
 perform u.id from public.app_users u join public.tournament_registrations r on r.user_id=u.id where r.tournament_id=p_id order by u.id for update of u;
 for participant in
  select r.user_id,row_number() over(order by coalesce(sum(t.realized_pnl),0) desc,max(t.closed_at) filter(where t.realized_pnl>0) asc nulls last,r.created_at,r.user_id) place,coalesce(sum(t.realized_pnl),0) pnl
  from public.tournament_registrations r left join public.trades t on t.user_id=r.user_id and t.status='closed' and t.created_at>=greatest(begins_at,r.created_at) and t.created_at<ends_at and t.closed_at>=begins_at and t.closed_at<ends_at
  where r.tournament_id=p_id group by r.user_id,r.created_at
 loop
  amount:=case when event.prize_type='virtual' then coalesce((event.prizes->>(participant.place::integer-1))::numeric,0) else 0 end;
  insert into public.tournament_results(tournament_id,user_id,place,pnl,prize,paid_at) values(p_id,participant.user_id,participant.place,participant.pnl,amount,case when amount>0 then now() else null end);
  if amount>0 then
   update public.app_users set balance=balance+amount where id=participant.user_id;
   insert into public.user_notifications(user_id,kind,data,dedupe_key) values(participant.user_id,'tournament',jsonb_build_object('title',event.title,'place',participant.place,'amount',amount),'tournament:'||p_id) on conflict do nothing;
  end if;
 end loop;
 update public.tournaments set settled_at=now(),updated_at=now() where id=p_id;
end $$;

create or replace function public.settle_daily_economy() returns void language plpgsql security invoker set search_path='' as $$
declare item record;
begin
 -- Serializes overlapping cron/manual retries. User orders take account locks, never tournament locks.
 if not pg_try_advisory_xact_lock(174309821) then return; end if;
 perform u.id from public.app_users u where exists(select 1 from public.tournament_registrations r join public.tournaments t on t.id=r.tournament_id where r.user_id=u.id and t.settled_at is null and t.event_date<(now() at time zone 'UTC')::date) or exists(select 1 from public.user_asset_balances h where h.user_id=u.id) order by u.id for update;
 for item in select id from public.tournaments where settled_at is null and event_date<(now() at time zone 'UTC')::date order by event_date,id loop
  perform public.settle_tournament(item.id);
 end loop;
 for item in select distinct user_id from public.user_asset_balances where staked>0 or exists(select 1 from public.earn_accruals e where e.user_id=user_asset_balances.user_id and e.paid_at is null and e.day<(now() at time zone 'UTC')::date) order by user_id loop
  perform id from public.app_users where id=item.user_id for update;
  perform public.accrue_storage_earn(item.user_id,h.symbol,now()) from public.user_asset_balances h where h.user_id=item.user_id order by h.symbol;
 end loop;
end $$;

create or replace function public.storage_state(p_token_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 select jsonb_build_object('balance',(select balance from public.app_users where id=uid),'assets',jsonb_agg(jsonb_build_object(
 'symbol',a.symbol,'apr',a.apr,'price_usd',q.price_usd,'quoted_at',q.quoted_at,'available',coalesce(h.available,0),'staked',coalesce(h.staked,0)) order by a.symbol),
 'quotes_available',count(q.symbol)=count(*) and bool_and(q.quoted_at>now()-interval '6 minutes' and q.quoted_at<=now()+interval '30 seconds')) into result
 from public.storage_assets a left join public.asset_quotes q on q.symbol=a.symbol left join public.user_asset_balances h on h.symbol=a.symbol and h.user_id=uid;
 return result;
end $$;

create table public.spot_quote_history (
  symbol text not null references public.storage_assets(symbol),
  quoted_at timestamptz not null,
  price_usd numeric not null check (price_usd > 0),
  primary key (symbol, quoted_at)
);
alter table public.spot_quote_history enable row level security;
revoke all on public.spot_quote_history from public, anon, authenticated;
grant select,insert,update on public.spot_quote_history to service_role;

create function public.record_spot_quote() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.spot_quote_history values (new.symbol,new.quoted_at,new.price_usd)
  on conflict (symbol,quoted_at) do update set price_usd=excluded.price_usd;
  return new;
end $$;
revoke all on function public.record_spot_quote() from public,anon,authenticated;
grant execute on function public.record_spot_quote() to service_role;
create trigger record_spot_quote after insert or update on public.asset_quotes
for each row execute function public.record_spot_quote();
insert into public.spot_quote_history select symbol,quoted_at,price_usd from public.asset_quotes;
create index storage_spot_journal_idx on public.storage_transactions(user_id,symbol,created_at desc,id desc)
where action in ('buy','sell');

create table public.teaching_organizations (
  id uuid primary key default gen_random_uuid(), name text not null unique check(length(trim(name)) between 1 and 120),
  seats integer not null check(seats between 0 and 100000)
);
create table public.organization_teachers (
  organization_id uuid references public.teaching_organizations on delete cascade,
  teacher_id uuid references public.app_users on delete cascade, primary key(organization_id,teacher_id)
);
create table public.teaching_classes (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, teacher_id uuid not null,
  name text not null check(length(trim(name)) between 1 and 120),
  invite_code text not null unique default replace(gen_random_uuid()::text,'-',''),
  foreign key (organization_id,teacher_id) references public.organization_teachers on delete cascade
);
create table public.class_members (
  class_id uuid references public.teaching_classes on delete cascade,
  student_id uuid references public.app_users on delete cascade,
  joined_at timestamptz not null default now(), primary key(class_id,student_id)
);
create index class_members_student_idx on public.class_members(student_id);
create table public.class_lessons (
  id uuid primary key default gen_random_uuid(), class_id uuid not null references public.teaching_classes on delete cascade,
  title text not null check(length(trim(title)) between 1 and 160), material text not null check(length(trim(material)) between 1 and 40000),
  questions jsonb not null check(jsonb_array_length(questions) between 1 and 20),
  published boolean not null default false, version integer not null default 1, created_at timestamptz not null default now()
);
create index class_lessons_class_idx on public.class_lessons(class_id);
create table public.class_progress (
  lesson_id uuid references public.class_lessons on delete cascade, version integer not null,
  student_id uuid references public.app_users on delete cascade, read_at timestamptz not null default now(),
  score integer, total integer, primary key(lesson_id,version,student_id)
);
create table public.class_trade_notes (
  class_id uuid not null, student_id uuid not null, trade_id uuid references public.trades on delete cascade,
  note text not null check(length(trim(note)) between 1 and 1000),
  primary key(class_id,trade_id), foreign key(class_id,student_id) references public.class_members on delete cascade
);
create function public.organization_seats_used(p_org uuid) returns integer language sql stable set search_path='' as $$
  select count(distinct m.student_id)::integer from public.class_members m join public.teaching_classes c on c.id=m.class_id where c.organization_id=p_org
$$;
create function public.configure_teaching_organization(p_name text,p_seats integer,p_teacher text) returns void language plpgsql set search_path='' as $$
declare org uuid; teacher uuid;
begin
  insert into public.teaching_organizations(name,seats) values(trim(p_name),p_seats)
  on conflict(name) do update set seats=excluded.seats returning id into org;
  if public.organization_seats_used(org)>p_seats then raise exception 'Лимит меньше числа студентов.' using errcode='P0409'; end if;
  if nullif(trim(p_teacher),'') is not null then
    select id into teacher from public.app_users where username=lower(trim(p_teacher));
    if teacher is null then raise exception 'Аккаунт преподавателя не найден.' using errcode='P0002'; end if;
    insert into public.organization_teachers values(org,teacher) on conflict do nothing;
  end if;
end $$;
create function public.join_teaching_class(p_student uuid,p_code text) returns void language plpgsql set search_path='' as $$
declare room public.teaching_classes%rowtype; capacity integer;
begin
  select * into room from public.teaching_classes where invite_code=trim(p_code);
  if not found then raise exception 'Неверный код класса.' using errcode='P0002'; end if;
  if room.teacher_id=p_student then raise exception 'Вы управляете этим классом.' using errcode='P0409'; end if;
  select seats into capacity from public.teaching_organizations where id=room.organization_id for update;
  if not exists(select 1 from public.class_members m join public.teaching_classes c on c.id=m.class_id
    where c.organization_id=room.organization_id and m.student_id=p_student)
    and public.organization_seats_used(room.organization_id)>=capacity then raise exception 'Нет свободных мест.' using errcode='P0409'; end if;
  insert into public.class_members(class_id,student_id) values(room.id,p_student) on conflict do nothing;
end $$;
create function public.teacher_class_report(p_teacher uuid,p_class uuid) returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',c.id,'name',c.name,'invite_code',c.invite_code,
    'students',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'username',u.username,'results',
      (select coalesce(jsonb_agg(jsonb_build_object('title',l.title,'read',p.read_at is not null,'score',p.score,'total',p.total) order by l.created_at),'[]')
       from public.class_lessons l left join public.class_progress p on p.lesson_id=l.id and p.version=l.version and p.student_id=u.id where l.class_id=c.id and l.published)
    ) order by u.username) from public.class_members m join public.app_users u on u.id=m.student_id where m.class_id=c.id),'[]'),
    'lessons',coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at) from public.class_lessons l where l.class_id=c.id),'[]'))
  from public.teaching_classes c where c.teacher_id=p_teacher and c.id=p_class
$$;
create function public.student_class_assignments(p_student uuid) returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'material',l.material,'class_name',c.name,'version',l.version,
    'questions',(select jsonb_agg(q-'correct' order by n) from jsonb_array_elements(l.questions) with ordinality as items(q,n)),
    'score',p.score,'total',p.total) order by c.name,l.created_at),'[]')
  from public.class_members m join public.teaching_classes c on c.id=m.class_id
  join public.class_lessons l on l.class_id=c.id and l.published
  left join public.class_progress p on p.lesson_id=l.id and p.version=l.version and p.student_id=p_student where m.student_id=p_student
$$;
create function public.submit_class_lesson(p_student uuid,p_lesson uuid,p_version integer,p_answers jsonb) returns void language plpgsql set search_path='' as $$
declare lesson public.class_lessons%rowtype; points integer; size integer;
begin
  select l.* into lesson from public.class_lessons l join public.class_members m on l.class_id=m.class_id
    where l.id=p_lesson and l.published and m.student_id=p_student for share of l,m;
  if not found then raise exception 'Урок недоступен.' using errcode='P0403'; end if;
  if lesson.version<>p_version then raise exception 'Урок обновлён.' using errcode='P0409'; end if;
  if p_answers is not null then
    size:=jsonb_array_length(lesson.questions);
    if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>size or exists(
      select 1 from jsonb_array_elements(p_answers) v where v not in ('0'::jsonb,'1'::jsonb,'2'::jsonb,'3'::jsonb)
    ) then raise exception 'Проверьте ответы.' using errcode='22023'; end if;
    select count(*) into points from jsonb_array_elements(lesson.questions) with ordinality as items(q,n)
    where q->'correct'=p_answers->((n-1)::integer);
  end if;
  insert into public.class_progress(lesson_id,version,student_id,score,total) values(lesson.id,lesson.version,p_student,points,size)
    on conflict(lesson_id,version,student_id) do update set score=coalesce(excluded.score,public.class_progress.score),total=coalesce(excluded.total,public.class_progress.total);
end $$;
create function public.save_class_lesson(p_teacher uuid,p_class uuid,p_id uuid,p_version integer,p_title text,p_material text,p_questions jsonb,p_published boolean)
returns void language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.teaching_classes where id=p_class and teacher_id=p_teacher) then raise exception 'Нет доступа к классу.' using errcode='P0403'; end if;
  if p_id is null then
    insert into public.class_lessons(class_id,title,material,questions,published) values(p_class,p_title,p_material,p_questions,p_published);
  else
    update public.class_lessons set title=p_title,material=p_material,questions=p_questions,published=p_published,
      version=version+case when (title,material,questions) is distinct from (p_title,p_material,p_questions) then 1 else 0 end
      where id=p_id and class_id=p_class and version=p_version;
    if not found then raise exception 'Урок недоступен или обновлён.' using errcode='P0409'; end if;
  end if;
end $$;
create function public.save_class_note(p_teacher uuid,p_class uuid,p_trade uuid,p_note text) returns void language plpgsql set search_path='' as $$
begin
  insert into public.class_trade_notes(class_id,student_id,trade_id,note)
  select c.id,m.student_id,t.id,trim(p_note) from public.teaching_classes c join public.class_members m on c.id=m.class_id
    join public.trades t on t.user_id=m.student_id where c.id=p_class and c.teacher_id=p_teacher and t.id=p_trade
  on conflict(class_id,trade_id) do update set note=excluded.note;
  if not found then raise exception 'Сделка недоступна.' using errcode='P0403'; end if;
end $$;
create function public.teacher_student_trades(p_teacher uuid,p_class uuid,p_student uuid,p_offset integer)
returns jsonb language plpgsql stable set search_path='' as $$
begin
  if not exists(select 1 from public.teaching_classes c join public.class_members m on m.class_id=c.id
    where c.id=p_class and c.teacher_id=p_teacher and m.student_id=p_student) then
    raise exception 'Нет доступа к классу.' using errcode='P0403';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(row) order by row.created_at desc,row.id desc),'[]') from (
    select t.id,t.asset_symbol,t.side,t.quantity,t.entry_price,t.exit_price,t.created_at,n.note
    from public.trades t left join public.class_trade_notes n on n.class_id=p_class and n.trade_id=t.id
    where t.user_id=p_student order by t.created_at desc,t.id desc limit 10 offset p_offset
  ) row);
end $$;
do $$ declare item text; func regprocedure; begin
  foreach item in array array['teaching_organizations','organization_teachers','teaching_classes','class_members','class_lessons','class_progress','class_trade_notes'] loop
    execute format('alter table public.%I enable row level security',item);
    execute format('revoke all on public.%I from public,anon,authenticated',item);
    execute format('grant all on public.%I to service_role',item);
  end loop;
  for func in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
    and p.proname in ('organization_seats_used','configure_teaching_organization','join_teaching_class','teacher_class_report','teacher_student_trades','student_class_assignments','submit_class_lesson','save_class_lesson','save_class_note') loop
    execute format('revoke all on function %s from public,anon,authenticated',func);
    execute format('grant execute on function %s to service_role',func);
  end loop;
end $$;

create index trades_open_short_user_idx on public.trades(user_id) where side='sell' and status='open';
create function public.practice_short_reserve(p_user uuid) returns numeric language sql stable set search_path='' as $$
  select coalesce(2*sum(round(entry_price*quantity,2)),0) from public.trades
  where user_id=p_user and side='sell' and status='open'
$$;
create function public.check_practice_collateral() returns trigger language plpgsql set search_path='' as $$
declare cash numeric;
begin
  select balance into cash from public.app_users where id=new.user_id for update;
  cash:=greatest(0,cash-public.practice_short_reserve(new.user_id));
  if cash<round(new.entry_price*new.quantity,2)+coalesce(new.fee_entry,0) then
    raise exception 'Недостаточно свободных USD с учётом маржи.' using errcode='P0409';
  end if;
  return new;
end $$;
create trigger check_practice_collateral before insert on public.trades for each row
when(new.status='open' and new.user_id is not null) execute function public.check_practice_collateral();
revoke all on function public.practice_short_reserve(uuid),public.check_practice_collateral() from public,anon,authenticated;
grant execute on function public.practice_short_reserve(uuid),public.check_practice_collateral() to service_role;

create or replace function public.storage_state(p_token_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; result jsonb;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 select jsonb_build_object('balance',(select balance from public.app_users where id=uid),'short_reserve',public.practice_short_reserve(uid),'assets',jsonb_agg(jsonb_build_object(
 'symbol',a.symbol,'apr',a.apr,'price_usd',q.price_usd,'quoted_at',q.quoted_at,'available',coalesce(h.available,0),'staked',coalesce(h.staked,0)) order by a.symbol),
 'quotes_available',bool_and(coalesce(q.quoted_at>now()-interval '6 minutes' and q.quoted_at<=now()+interval '30 seconds',false))) into result
 from public.storage_assets a left join public.asset_quotes q on q.symbol=a.symbol left join public.user_asset_balances h on h.symbol=a.symbol and h.user_id=uid;
 return result;
end $$;

create or replace function public.storage_order(p_token_hash text,p_symbol text,p_action text,p_quantity numeric,p_request_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare identity jsonb; uid uuid; cash numeric; quote public.asset_quotes%rowtype; holding public.user_asset_balances%rowtype; cost numeric; previous public.storage_transactions%rowtype;
begin
 identity:=public.get_app_session(p_token_hash,false);
 if identity is null then raise exception 'Требуется вход в систему.' using errcode='P0401'; end if;
 uid:=(identity->'user'->>'id')::uuid;
 if p_symbol is null or not exists(select 1 from public.storage_assets where symbol=p_symbol) or p_action is null or p_action not in ('buy','sell','stake','unstake') or p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity<=0 or p_quantity>1000000000000 or p_quantity<>trunc(p_quantity,12) or p_request_id is null then raise exception 'Проверьте монету и количество.' using errcode='22023'; end if;
 select balance into cash from public.app_users where id=uid for update;
 select * into previous from public.storage_transactions where user_id=uid and request_id=p_request_id;
 if found then
  if previous.symbol<>p_symbol or previous.action<>p_action or previous.quantity<>p_quantity then raise exception 'Повторный запрос содержит другие данные.' using errcode='P0409'; end if;
  return public.storage_state(p_token_hash);
 end if;
 insert into public.user_asset_balances(user_id,symbol) values(uid,p_symbol) on conflict do nothing;
 perform public.accrue_storage_earn(uid,p_symbol);
 select * into holding from public.user_asset_balances where user_id=uid and symbol=p_symbol for update;
 if p_action in ('buy','sell') then
  select * into quote from public.asset_quotes where symbol=p_symbol;
  if not found or quote.quoted_at<now()-interval '6 minutes' or quote.quoted_at>now()+interval '30 seconds' then raise exception 'Обновите цены перед сделкой.' using errcode='P0409'; end if;
  cost:=case when p_action='buy' then ceil(p_quantity*quote.price_usd*100)/100 else floor(p_quantity*quote.price_usd*100)/100 end;
  if cost<0.01 then raise exception 'Минимальная сумма — $0.01.' using errcode='22023'; end if;
  if p_action='buy' then
   cash:=greatest(0,cash-public.practice_short_reserve(uid));
   if cash<cost then raise exception 'Недостаточно средств: нужно $%, доступно $%.',cost,cash using errcode='P0409'; end if;
   update public.app_users set balance=balance-cost where id=uid;
   update public.user_asset_balances set available=available+p_quantity where user_id=uid and symbol=p_symbol;
  else
   if holding.available<p_quantity then raise exception 'Недостаточно монет: доступно % %.',holding.available,p_symbol using errcode='P0409'; end if;
   update public.app_users set balance=balance+cost where id=uid;
   update public.user_asset_balances set available=available-p_quantity where user_id=uid and symbol=p_symbol;
  end if;
 elsif p_action='stake' then
  if holding.available<p_quantity then raise exception 'Недостаточно монет для Earn.' using errcode='P0409'; end if;
  update public.user_asset_balances set available=available-p_quantity,staked=staked+p_quantity where user_id=uid and symbol=p_symbol;
 else
  if holding.staked<p_quantity then raise exception 'Недостаточно монет в Earn.' using errcode='P0409'; end if;
  update public.user_asset_balances set available=available+p_quantity,staked=staked-p_quantity where user_id=uid and symbol=p_symbol;
 end if;
 insert into public.storage_transactions(user_id,symbol,action,quantity,price_usd,cash_delta,request_id)
 values(uid,p_symbol,p_action,p_quantity,quote.price_usd,case when p_action='buy' then -cost when p_action='sell' then cost else 0 end,p_request_id);
 return public.storage_state(p_token_hash);
end $$;

create function public.create_organization_teacher(p_org uuid,p_username text,p_password text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare account uuid;
begin
  perform 1 from public.teaching_organizations where id=p_org for key share;
  if not found then raise exception 'Организация не найдена.' using errcode='P0002'; end if;
  account := (public.create_app_user(p_username,p_password,25000,'user')->>'id')::uuid;
  insert into public.organization_teachers(organization_id,teacher_id) values(p_org,account);
  return account;
end $$;
revoke all on function public.create_organization_teacher(uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_organization_teacher(uuid,text,text) to service_role;

-- BEGIN included migration: 20261221000100_telegram_link.sql
create table public.telegram_chats (
  telegram_id bigint primary key,
  user_id uuid unique references public.app_users(id) on delete cascade,
  message_id bigint not null,
  code_hash text unique,
  expires_at timestamptz not null
);
alter table public.telegram_chats enable row level security;
revoke all on public.telegram_chats from public, anon, authenticated;
grant select,insert,update,delete on public.telegram_chats to service_role;

create function public.telegram_issue(p_chat bigint, p_message bigint, p_hash text)
returns boolean language sql set search_path = public as $$
  with issued as (
    insert into telegram_chats as c (telegram_id,message_id,code_hash,expires_at)
    values (p_chat,p_message,p_hash,now()+interval '10 minutes')
    on conflict (telegram_id) do update set
      message_id=excluded.message_id, code_hash=excluded.code_hash, expires_at=excluded.expires_at
    where c.user_id is null and c.message_id < excluded.message_id
    returning 1
  ) select exists(select from issued)
$$;
create function public.telegram_confirm(p_user uuid,p_hash text)
returns boolean language plpgsql set search_path = public as $$
begin
  update telegram_chats set user_id=p_user, code_hash=null
  where code_hash=p_hash and expires_at>clock_timestamp() and user_id is null;
  return found;
exception when unique_violation then return false;
end
$$;
revoke all on function public.telegram_issue(bigint,bigint,text), public.telegram_confirm(uuid,text) from public, anon, authenticated;
grant execute on function public.telegram_issue(bigint,bigint,text), public.telegram_confirm(uuid,text) to service_role;

alter table public.telegram_chats
  add column weekly boolean not null default false,
  add column alerts boolean not null default false,
  add column tournaments boolean not null default false,
  add column tracked text[] not null default '{}';

create table public.telegram_delivery (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  chat bigint not null references public.telegram_chats(telegram_id) on delete cascade,
  kind text not null, event text not null, body text not null,
  created_at timestamptz not null default now(), next_try timestamptz default now(),
  unique(user_id,kind,event)
);
alter table public.telegram_delivery enable row level security;
revoke all on public.telegram_delivery from public,anon,authenticated;
grant all on public.telegram_delivery to service_role;

create function public.telegram_reset_link() returns trigger language plpgsql set search_path=public as $$
begin
  if new.user_id is distinct from old.user_id then
    new.weekly=false; new.alerts=false; new.tournaments=false; new.tracked='{}';
  end if;
  delete from telegram_delivery where chat=old.telegram_id and next_try is not null and
    (new.user_id is distinct from old.user_id or
     (kind='weekly' and not new.weekly) or (kind='alerts' and not new.alerts) or
     (kind='tournaments' and not new.tournaments));
  return new;
end $$;
create trigger telegram_reset before update on public.telegram_chats for each row execute function public.telegram_reset_link();

create function public.telegram_new_tournament() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into telegram_delivery(user_id,chat,kind,event,body)
    select user_id,telegram_id,'tournaments',new.id::text,'Новый турнир: '||new.title||' · '||new.event_date
    from telegram_chats where user_id is not null and tournaments;
  return new;
end $$;
create trigger telegram_tournament after insert on public.tournaments for each row execute function public.telegram_new_tournament();

create function public.telegram_market_events() returns void language plpgsql set search_path=public as $$
declare
  today date := (now() at time zone 'UTC')::date;
begin
  with assets as (
    select c.user_id,c.telegram_id,c.weekly,c.alerts,a.symbol from telegram_chats c
    cross join lateral (
      select unnest(c.tracked) symbol union select b.symbol from user_asset_balances b
      where b.user_id=c.user_id and (b.available>0 or b.staked>0)
    ) a where c.user_id is not null and (c.weekly or c.alerts)
  ), changes as (
    select a.*,100*(p.price_usd/d.price_usd-1) daily,round(100*(p.price_usd/w.price_usd-1),2) weekly_pct
    from assets a join asset_quotes p on p.symbol=a.symbol
    left join lateral (select price_usd from spot_quote_history h where h.symbol=p.symbol
      and h.quoted_at between p.quoted_at-interval '24 hours 10 minutes' and p.quoted_at-interval '24 hours'
      order by h.quoted_at desc limit 1) d on true
    left join lateral (select price_usd from spot_quote_history h where h.symbol=p.symbol
      and h.quoted_at between p.quoted_at-interval '7 days 10 minutes' and p.quoted_at-interval '7 days'
      order by h.quoted_at desc limit 1) w on true
    where p.quoted_at between now()-interval '6 minutes' and now()+interval '30 seconds'
  )
  insert into telegram_delivery(user_id,chat,kind,event,body)
    select user_id,telegram_id,'alerts',today||':'||symbol,symbol||' за сутки: '||round(daily,2)||'%'
    from changes where alerts and abs(daily)>=5
    union all
    select user_id,telegram_id,'weekly',today::text,'Изменение цен за неделю:'||chr(10)||
      string_agg(symbol||'  '||weekly_pct||'%',chr(10) order by symbol)
    from changes where weekly and weekly_pct is not null and extract(isodow from today)=1
      and extract(hour from now() at time zone 'UTC')=9
    group by user_id,telegram_id
    on conflict do nothing;
  delete from telegram_delivery where created_at<now()-interval '30 days';
end $$;

create function public.telegram_claim() returns setof public.telegram_delivery language sql set search_path=public as $$
  with candidates as (
    select d.id from telegram_delivery d join telegram_chats c on c.telegram_id=d.chat and c.user_id=d.user_id
    where d.next_try<=now() and case d.kind when 'weekly' then c.weekly when 'alerts' then c.alerts else c.tournaments end
    order by d.id limit 10 for update of d skip locked
  ) update telegram_delivery d set next_try=now()+interval '5 minutes'
    from candidates where d.id=candidates.id returning d.*
$$;
revoke all on function public.telegram_market_events(),public.telegram_claim(),public.telegram_new_tournament(),public.telegram_reset_link() from public,anon,authenticated;
grant execute on function public.telegram_market_events(),public.telegram_claim() to service_role;
-- END included migration: 20261221000100_telegram_link.sql

-- BEGIN included migration: 20261222000100_storage_minimum.sql
-- Recheck the execution quote atomically if it changed after the API preview.
-- Existing trades and retries keep their original settlement.
alter table public.storage_transactions
  add constraint storage_buy_minimum check (
    action <> 'buy' or (price_usd is not null and price_usd * quantity >= 0.01)
  ) not valid;
-- END included migration: 20261222000100_storage_minimum.sql

-- BEGIN included migration: 20261222152805_isolated_class_practice.sql
-- Personal trades and historical notes are intentionally left in place.
-- Only class positions can be reviewed or annotated by teachers from now on.
create table public.class_wallets (
  class_id uuid not null references public.teaching_classes on delete cascade,
  student_id uuid not null references public.app_users on delete cascade,
  available numeric(18,2) not null default 25000 check(available >= 0),
  primary key (class_id, student_id)
);
create table public.class_positions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null,
  student_id uuid not null,
  request_id uuid not null,
  asset_symbol text not null references public.storage_assets(symbol),
  side text not null check (side in ('buy','sell')),
  quantity numeric(24,12) not null check(quantity>0),
  entry_price numeric not null check(entry_price>0),
  collateral numeric(18,2) not null check(collateral>0),
  exit_price numeric check(exit_price>0),
  realized_pnl numeric(18,2),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  note text check(length(trim(note)) between 1 and 1000),
  unique(class_id,student_id,request_id),
  foreign key (class_id,student_id) references public.class_wallets on delete cascade,
  check((exit_price is null)=(closed_at is null) and (closed_at is null)=(realized_pnl is null))
);
create index class_positions_history on public.class_positions(class_id,student_id,created_at desc,id desc);
alter table public.class_wallets enable row level security;
alter table public.class_positions enable row level security;
revoke all on public.class_wallets,public.class_positions from public,anon,authenticated;
grant select,insert,update on public.class_wallets,public.class_positions to service_role;

create function public.class_progress_summary(p_student uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'name',c.name,'available',coalesce(w.available,25000),
    'lessons',progress.assigned,'read',progress.opened,'submitted',progress.submitted,
    'trades',positions.total,'reserved',positions.reserved,'result',positions.result
  ) order by c.name,c.id),'[]')
  from public.class_members m join public.teaching_classes c on c.id=m.class_id
  left join public.class_wallets w on w.class_id=m.class_id and w.student_id=m.student_id
  cross join lateral (
    select count(*) assigned,count(p.read_at) opened,count(p.score) submitted
    from public.class_lessons l left join public.class_progress p
      on p.lesson_id=l.id and p.version=l.version and p.student_id=m.student_id
    where l.published and l.class_id=m.class_id
  ) progress
  cross join lateral (
    select count(*) total,coalesce(sum(collateral) filter(where closed_at is null),0) reserved,
      coalesce(sum(realized_pnl),0) result
    from public.class_positions t where t.class_id=m.class_id and t.student_id=m.student_id
  ) positions
  where m.student_id=p_student
$$;

create function public.class_practice_state(p_student uuid,p_class uuid,p_offset integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.class_members where class_id=p_class and student_id=p_student) then
    raise exception 'Нет доступа к классу.' using errcode='P0403';
  end if;
  return jsonb_build_object(
    'available',coalesce((select available from public.class_wallets where class_id=p_class and student_id=p_student),25000),
    'quotes',(select jsonb_agg(jsonb_build_object('symbol',a.symbol,'price_usd',q.price_usd,'quoted_at',q.quoted_at) order by a.symbol)
      from public.storage_assets a left join public.asset_quotes q on q.symbol=a.symbol),
    'count',(select count(*) from public.class_positions where class_id=p_class and student_id=p_student),
    'positions',coalesce((select jsonb_agg(to_jsonb(t) order by t.closed_at is null desc,t.created_at desc,t.id desc)
      from (select id,asset_symbol,side,quantity,entry_price,exit_price,collateral,realized_pnl,created_at,closed_at,note
        from public.class_positions where class_id=p_class and student_id=p_student
        order by closed_at is null desc,created_at desc,id desc limit 10 offset p_offset) t),'[]')
  );
end $$;

-- Full notional is reserved on both sides. A short cannot lose more than its collateral.
create function public.class_practice_order(p_student uuid,p_class uuid,p_action text,p_trade uuid,
  p_symbol text,p_quantity numeric,p_request uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare pos public.class_positions%rowtype; cash numeric; price numeric; cost numeric; pnl numeric;
begin
  perform 1 from public.class_members where class_id=p_class and student_id=p_student for share;
  if not found then raise exception 'Нет доступа к классу.' using errcode='P0403'; end if;
  insert into public.class_wallets(class_id,student_id) values(p_class,p_student) on conflict do nothing;
  select available into cash from public.class_wallets where class_id=p_class and student_id=p_student for update;
  if p_action='close' then
    select * into pos from public.class_positions where id=p_trade and class_id=p_class and student_id=p_student for update;
    if not found then raise exception 'Сделка недоступна.' using errcode='P0403'; end if;
    if pos.closed_at is not null then return public.class_practice_state(p_student,p_class,0); end if;
    p_symbol:=pos.asset_symbol;
  else
    if p_action is null or p_action not in ('buy','sell') or p_request is null or p_symbol is null
       or p_quantity is null or p_quantity<=0 or p_quantity>=1000000000000 or trunc(p_quantity,12)<>p_quantity then
      raise exception 'Проверьте монету и количество.' using errcode='22023';
    end if;
    select * into pos from public.class_positions where class_id=p_class and student_id=p_student and request_id=p_request;
    if found then
      if (pos.asset_symbol,pos.side,pos.quantity) is distinct from (p_symbol,p_action,p_quantity) then
        raise exception 'Повторный запрос содержит другие данные.' using errcode='P0409';
      end if;
      return public.class_practice_state(p_student,p_class,0);
    end if;
  end if;
  select price_usd into price from public.asset_quotes where symbol=p_symbol
    and quoted_at between clock_timestamp()-interval '6 minutes' and clock_timestamp()+interval '30 seconds';
  if not found then raise exception 'Обновите цены перед сделкой.' using errcode='P0409'; end if;
  if p_action='close' then
    pnl:=greatest(-pos.collateral,round((price-pos.entry_price)*pos.quantity*(case when pos.side='buy' then 1 else -1 end),2));
    update public.class_positions set exit_price=price,closed_at=now(),realized_pnl=pnl where id=pos.id;
    cash:=cash+pos.collateral+pnl;
  else
    if price*p_quantity<0.01 then raise exception 'Минимальная сумма — $0.01.' using errcode='22023'; end if;
    cost:=ceil(price*p_quantity*100)/100;
    if cost>cash then raise exception 'Недостаточно средств для покупки.' using errcode='P0409'; end if;
    insert into public.class_positions(class_id,student_id,request_id,asset_symbol,side,quantity,entry_price,collateral)
      values(p_class,p_student,p_request,p_symbol,p_action,p_quantity,price,cost);
    cash:=cash-cost;
  end if;
  update public.class_wallets set available=cash where class_id=p_class and student_id=p_student;
  return public.class_practice_state(p_student,p_class,0);
end $$;

create or replace function public.teacher_student_trades(p_teacher uuid,p_class uuid,p_student uuid,p_offset integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.teaching_classes c join public.class_members m on m.class_id=c.id
    where c.id=p_class and c.teacher_id=p_teacher and m.student_id=p_student) then
    raise exception 'Нет доступа к классу.' using errcode='P0403';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(row) order by row.created_at desc,row.id desc),'[]') from (
    select id,asset_symbol,side,quantity,entry_price,exit_price,created_at,note,realized_pnl
    from public.class_positions where class_id=p_class and student_id=p_student
    order by created_at desc,id desc limit 10 offset p_offset
  ) row);
end $$;

create or replace function public.save_class_note(p_teacher uuid,p_class uuid,p_trade uuid,p_note text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.class_positions t set note=trim(p_note)
    from public.teaching_classes c join public.class_members m on m.class_id=c.id
    where t.id=p_trade and t.class_id=p_class and c.id=p_class and c.teacher_id=p_teacher and t.student_id=m.student_id;
  if not found then raise exception 'Сделка недоступна.' using errcode='P0403'; end if;
end $$;

create or replace function public.submit_class_lesson(p_student uuid,p_lesson uuid,p_version integer,p_answers jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare lesson public.class_lessons%rowtype; points integer; size integer;
begin
  select l.* into lesson from public.class_lessons l join public.class_members m on l.class_id=m.class_id
    where l.id=p_lesson and l.published and m.student_id=p_student for share of l,m;
  if not found then raise exception 'Урок недоступен.' using errcode='P0403'; end if;
  if lesson.version<>p_version then raise exception 'Урок обновлён.' using errcode='P0409'; end if;
  if p_answers is null then
    insert into public.class_progress(lesson_id,version,student_id) values(p_lesson,p_version,p_student) on conflict do nothing;
    return;
  end if;
  size:=jsonb_array_length(lesson.questions);
  if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>size or exists(
    select 1 from jsonb_array_elements(p_answers) v where v not in ('0'::jsonb,'1'::jsonb,'2'::jsonb,'3'::jsonb)
  ) then raise exception 'Проверьте ответы.' using errcode='22023'; end if;
  select count(*) into points from jsonb_array_elements(lesson.questions) with ordinality as items(q,n)
    where q->'correct'=p_answers->((n-1)::integer);
  insert into public.class_progress as progress(lesson_id,version,student_id,score,total)
    values(p_lesson,p_version,p_student,points,size)
    on conflict(lesson_id,version,student_id) do update set score=excluded.score,total=excluded.total
      where progress.score is null;
  if not found then raise exception 'Тест уже сдан.' using errcode='P0409'; end if;
end $$;

revoke all on function public.class_progress_summary(uuid),public.class_practice_state(uuid,uuid,integer),
  public.class_practice_order(uuid,uuid,text,uuid,text,numeric,uuid) from public,anon,authenticated;
grant execute on function public.class_progress_summary(uuid),public.class_practice_state(uuid,uuid,integer),
  public.class_practice_order(uuid,uuid,text,uuid,text,numeric,uuid) to service_role;
-- END included migration: 20261222152805_isolated_class_practice.sql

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

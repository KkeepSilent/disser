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

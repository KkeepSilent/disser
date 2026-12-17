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


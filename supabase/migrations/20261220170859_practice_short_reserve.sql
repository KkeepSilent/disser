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

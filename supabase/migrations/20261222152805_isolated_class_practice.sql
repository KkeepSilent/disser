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

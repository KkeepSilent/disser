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

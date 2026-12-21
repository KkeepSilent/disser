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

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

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

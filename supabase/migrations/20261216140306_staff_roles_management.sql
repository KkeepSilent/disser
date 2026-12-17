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

create function public.create_organization_teacher(p_org uuid,p_username text,p_password text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare account uuid;
begin
  perform 1 from public.teaching_organizations where id=p_org for key share;
  if not found then raise exception 'Организация не найдена.' using errcode='P0002'; end if;
  account := (public.create_app_user(p_username,p_password,25000,'user')->>'id')::uuid;
  insert into public.organization_teachers(organization_id,teacher_id) values(p_org,account);
  return account;
end $$;
revoke all on function public.create_organization_teacher(uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_organization_teacher(uuid,text,text) to service_role;

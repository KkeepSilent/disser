create function public.register_app_session(p_username text,p_password text,p_token_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account jsonb;
begin
  if p_username is null or char_length(trim(p_username)) not between 2 and 32
    or p_username !~ '^[[:alnum:]_-]+$'
    or p_password is null or char_length(p_password)<8 or octet_length(p_password)>72
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Проверьте логин и пароль регистрации.' using errcode='22023';
  end if;
  account:=public.create_app_user(lower(trim(p_username)),p_password,25000,'user');
  insert into public.app_sessions(user_id,token_hash,expires_at)
    values((account->>'id')::uuid,p_token_hash,now()+interval '7 days');
  return jsonb_build_object('user',account);
end $$;
revoke all on function public.register_app_session(text,text,text) from public,anon,authenticated;
grant execute on function public.register_app_session(text,text,text) to service_role;

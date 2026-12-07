-- Service-only operations: serialise login with password rotation on the account row.
create function public.create_staff_session(
  p_staff_id uuid, p_password_hash text, p_token_hash text
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.staff_accounts
    where id=p_staff_id and not disabled and password_hash=p_password_hash for update;
  if not found then return false; end if;
  insert into public.staff_sessions(token_hash,staff_id,expires_at)
    values(p_token_hash,p_staff_id,now()+interval '8 hours');
  return true;
end $$;

create function public.change_staff_password(
  p_token_hash text, p_expected_hash text, p_new_hash text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare account_id uuid;
begin
  select a.id into account_id from public.staff_accounts a
    join public.staff_sessions s on s.staff_id=a.id
    where s.token_hash=p_token_hash and s.expires_at>now() and not a.disabled
      and a.password_hash=p_expected_hash for update of a;
  if not found then return false; end if;
  -- Recheck after acquiring the account lock: another rotation may have revoked this session.
  perform 1 from public.staff_sessions
    where token_hash=p_token_hash and staff_id=account_id and expires_at>now() for update;
  if not found then return false; end if;
  if p_new_hash is null or p_new_hash !~ '^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$'
    or p_new_hash=p_expected_hash then raise exception 'Invalid password hash'; end if;
  update public.staff_accounts set password_hash=p_new_hash where id=account_id;
  delete from public.staff_sessions where staff_id=account_id;
  return true;
end $$;

revoke all on function public.create_staff_session(uuid,text,text) from public,anon,authenticated;
revoke all on function public.change_staff_password(text,text,text) from public,anon,authenticated;
grant execute on function public.create_staff_session(uuid,text,text) to service_role;
grant execute on function public.change_staff_password(text,text,text) to service_role;

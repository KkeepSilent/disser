-- Concurrent refreshes must not regress the authoritative provider timestamp.
create function public.reject_older_asset_quote() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.quoted_at < old.quoted_at then return null; end if;
  return new;
end $$;
revoke all on function public.reject_older_asset_quote() from public, anon, authenticated;
grant execute on function public.reject_older_asset_quote() to service_role;
create trigger reject_older_asset_quote before update on public.asset_quotes
for each row execute function public.reject_older_asset_quote();

-- Recheck the exact claimed delivery and opt-in atomically before an outbound request.
-- A stale worker cannot send a reclaimed job or complete somebody else's lease.
create function public.telegram_delivery_live(p_id bigint, p_lease timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists (
    select 1 from public.telegram_delivery d join public.telegram_chats c
      on c.telegram_id=d.chat and c.user_id=d.user_id
    where d.id=p_id and d.next_try=p_lease and d.next_try>now()
      and case d.kind when 'weekly' then c.weekly when 'alerts' then c.alerts when 'tournaments' then c.tournaments else false end
  )
$$;
revoke all on function public.telegram_delivery_live(bigint,timestamptz) from public,anon,authenticated;
grant execute on function public.telegram_delivery_live(bigint,timestamptz) to service_role;

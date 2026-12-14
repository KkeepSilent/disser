create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(name) between 2 and 80),
  email text not null check(length(email) between 3 and 254),
  message text not null check(length(message) between 20 and 5000),
  processed boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '30 days'
);
create index contact_messages_created_idx on public.contact_messages(created_at desc);
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from public,anon,authenticated;
grant all on public.contact_messages to service_role;

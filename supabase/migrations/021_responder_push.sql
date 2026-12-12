begin;

create table if not exists public.responder_push_subscriptions (
  id text primary key check (length(id) = 64),
  audience text not null check (length(audience) = 64),
  payload text not null check (length(payload) <= 8192),
  expires_at timestamptz not null
);

create index if not exists responder_push_active
  on public.responder_push_subscriptions (audience, expires_at);

create table if not exists public.responder_push_reports (
  sos_event_id uuid primary key references public.sos_events(id) on delete cascade,
  audience text not null check (length(audience) = 64),
  attempted integer not null check (attempted >= 0),
  accepted integer check (accepted between 0 and attempted),
  created_at timestamptz not null default now()
);

create index if not exists responder_push_recent
  on public.responder_push_reports (audience, created_at desc);

alter table public.responder_push_subscriptions enable row level security;
alter table public.responder_push_reports enable row level security;

revoke all on public.responder_push_subscriptions, public.responder_push_reports
  from public, anon, authenticated;
grant select, insert, update, delete on public.responder_push_subscriptions to service_role;
grant select, insert, update on public.responder_push_reports to service_role;

notify pgrst, 'reload schema';
commit;

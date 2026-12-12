begin;
create table public.sentinel_reports(
 run_id text primary key check(length(run_id) between 1 and 90),
 created_at timestamptz not null default now(),
 kind text not null check(kind in ('manual','scheduled','daily')),
 status text not null check(status in ('healthy','warning','failed','unconfigured','unverified')),
 duration_ms integer not null check(duration_ms>=0),
 checks jsonb not null check(jsonb_typeof(checks)='object')
);
create index sentinel_recent on public.sentinel_reports(created_at desc);
alter table public.sentinel_reports enable row level security;
revoke all on public.sentinel_reports from public,anon,authenticated;
grant select,insert on public.sentinel_reports to service_role;

create function public.sentinel_summary(p_test_device text default null)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
select jsonb_build_object(
 'accounts',(select count(*) from trekkers where role='user' and is_active),
 'devices',(select count(*) from devices where is_active),
 'openCases',(select count(*) from sos_events where status in ('new','acknowledged','in_progress')),
 'missingOwners',(select count(*) from devices d left join trekkers t on t.id=d.trekker_id where d.is_active and d.trekker_id is not null and t.id is null),
 'incompleteCases',(select count(*) from sos_events s where s.created_at<now()-interval '5 minutes' and s.status in ('new','acknowledged','in_progress') and (s.rescue_url is null or not exists(select 1 from case_events c where c.sos_event_id=s.id))),
 'pendingAlerts',(select count(*) from sos_events where sms_status in ('pending','queued') and created_at<now()-interval '5 minutes'),
 'failedAlerts',(select count(*) from sms_attempts where status='failed' and created_at>now()-interval '72 hours'),
 'staleTestDevice',case when p_test_device is null then null else not exists(select 1 from devices where id=p_test_device and is_active and last_seen_at>now()-interval '72 hours') end,
 'delayedSamples',(select count(*) from sensor_readings where created_at>now()-interval '72 hours' and created_at-captured_at>interval '5 minutes'),
 'delayedFixes',(select count(*) from locations where created_at>now()-interval '72 hours' and created_at-captured_at>interval '5 minutes'),
 'invalidReports',(select count(*) from sentinel_reports where created_at>now()+interval '1 minute' or checks='{}'::jsonb),
 'reports',(select count(*) from sentinel_reports),
 'symptomReports',(select count(*) from symptom_reports where created_at>now()-interval '72 hours')
);
$$;
revoke all on function public.sentinel_summary(text) from public,anon,authenticated;
grant execute on function public.sentinel_summary(text) to service_role;
commit;

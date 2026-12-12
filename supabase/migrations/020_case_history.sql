begin;

insert into public.case_events (sos_event_id, event_type, created_at, actor)
select s.id, 'case_created', s.created_at, 'Imported from original SOS timestamp'
from public.sos_events s
where s.created_at < now() - interval '7 days'
  and not exists (select 1 from public.case_events e where e.sos_event_id = s.id);

commit;

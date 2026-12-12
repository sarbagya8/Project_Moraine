begin;

create index if not exists sos_open_by_trekker on public.sos_events (trekker_id, created_at desc)
 where status in ('new','acknowledged','in_progress');

create table public.sos_receipts (
 trekker_id text not null,
 request_id text not null,
 sos_event_id uuid not null references public.sos_events(id) on delete cascade,
 primary key(trekker_id,request_id)
);
create index sos_receipts_by_event on public.sos_receipts(sos_event_id);
alter table public.sos_receipts enable row level security;
revoke all on public.sos_receipts from public,anon,authenticated;
grant select,insert on public.sos_receipts to service_role;

create or replace function public.create_sos_event_if_allowed(
 p_trekker_id text,p_source text,p_cooldown_seconds integer,p_request_id text default null
) returns table(event_id uuid,is_duplicate boolean)
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 found_id uuid;
begin
 if p_cooldown_seconds not between 10 and 3600 or p_source not in ('physical_button','web_button','manual','demo') then
   raise exception 'Invalid SOS parameters';
 end if;
 perform pg_advisory_xact_lock(hashtext(p_trekker_id));
 select sos_event_id into found_id from public.sos_receipts
 where trekker_id=p_trekker_id and request_id=p_request_id;
 if found_id is not null then
   return query select found_id,true;
   return;
 end if;
 select id into found_id from public.sos_events
 where trekker_id=p_trekker_id and request_id=p_request_id;
 if found_id is null then
   select id into found_id from public.sos_events where trekker_id=p_trekker_id
   and created_at > now() - make_interval(secs => p_cooldown_seconds)
   and status in ('new','acknowledged','in_progress') order by created_at desc limit 1;
 end if;
 if found_id is not null then
   if p_request_id is not null then
     insert into public.sos_receipts values(p_trekker_id,p_request_id,found_id);
   end if;
   return query select found_id,true;
   return;
 end if;
 insert into public.sos_events (trekker_id,source,request_id,status)
 values(p_trekker_id,p_source,p_request_id,'new') returning id into found_id;
 return query select found_id,false;
end;
$$;

create or replace function public.record_case_lifecycle() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='INSERT' then
   insert into public.case_events(sos_event_id,event_type,status) values(new.id,'case_created',new.status);
 elsif old.status is distinct from new.status then
   insert into public.case_events(sos_event_id,event_type,status,actor)
   values(new.id,'status_changed',new.status,nullif(current_setting('moraine.actor',true),''));
 end if;
 return new;
end;
$$;

create function public.change_case(p_id uuid,p_expected text,p_next text,p_note text,p_actor text)
returns table(id uuid,status text,acknowledged_at timestamptz,in_progress_at timestamptz,resolved_at timestamptz)
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if p_expected is null or p_next is null or p_expected in ('resolved','cancelled') or not (
  p_expected=p_next or
  (p_expected='new' and p_next in ('acknowledged','cancelled')) or
  (p_expected='acknowledged' and p_next in ('in_progress','resolved','cancelled')) or
  (p_expected='in_progress' and p_next in ('resolved','cancelled'))
 ) then raise exception 'Invalid transition'; end if;
 perform set_config('moraine.actor',p_actor,true);
 return query update public.sos_events as s set
  status=p_next,
  acknowledged_at=case when p_next='acknowledged' then coalesce(s.acknowledged_at,now()) else s.acknowledged_at end,
  in_progress_at=case when p_next='in_progress' then coalesce(s.in_progress_at,now()) else s.in_progress_at end,
  resolved_at=case when p_next in ('resolved','cancelled') then now() else null end
 where s.id=p_id and s.status=p_expected
 returning s.id,s.status,s.acknowledged_at,s.in_progress_at,s.resolved_at;
 if found and nullif(btrim(p_note),'') is not null then
  insert into public.case_events(sos_event_id,event_type,note,actor)
  values(p_id,'responder_note',btrim(p_note),p_actor);
 end if;
end;
$$;

create function public.record_whatsapp_status(p_reference text,p_status text,p_at timestamptz,p_error text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 target public.sms_attempts%rowtype;
 ranks text[]:=array['pending','queued','accepted','sent','failed','delivered','read'];
begin
 if p_status not in ('sent','failed','delivered','read') then return false; end if;
 select * into target from public.sms_attempts where provider_reference=p_reference limit 1;
 if not found then
   if exists (select 1 from public.sms_attempts where status in ('pending','queued')
    and provider_reference is null and created_at>now()-interval '2 minutes') then return null; end if;
   return false;
 end if;
 perform 1 from public.sos_events where id=target.sos_event_id for update;
 update public.sms_attempts set status=p_status,
 sent_at=case when p_status='sent' then p_at else sent_at end,
 failed_at=case when p_status='failed' then p_at else failed_at end,
 delivered_at=case when p_status='delivered' then p_at else delivered_at end,
 read_at=case when p_status='read' then p_at else read_at end,
 error_message=case when p_status='failed' then left(p_error,300) else null end
 where id=target.id and array_position(ranks,status)<array_position(ranks,p_status);
 if not found then return false;end if;
 update public.sos_events set sms_status=p_status
 where id=target.sos_event_id and
 (p_status in ('delivered','read') or target.id=(select a.id from public.sms_attempts a where a.sos_event_id=target.sos_event_id order by a.created_at desc,a.id desc limit 1))
 and array_position(ranks,sms_status)<array_position(ranks,p_status);
 return true;
end;
$$;

create table public.passport_grants (
 sos_event_id uuid primary key references public.sos_events(id) on delete cascade,
 token_hash text unique not null check(length(token_hash)=64),
 expires_at timestamptz not null default (now()+interval '1 hour'),
 revoked_at timestamptz
);
alter table public.passport_grants enable row level security;
revoke all on public.passport_grants from public,anon,authenticated;
grant select,insert,update on public.passport_grants to service_role;

revoke all on function public.record_case_lifecycle() from public,anon,authenticated;
revoke all on function public.change_case(uuid,text,text,text,text),public.record_whatsapp_status(text,text,timestamptz,text),public.create_sos_event_if_allowed(text,text,integer,text) from public,anon,authenticated;
grant execute on function public.record_case_lifecycle() to service_role;
grant execute on function public.change_case(uuid,text,text,text,text),public.record_whatsapp_status(text,text,timestamptz,text),public.create_sos_event_if_allowed(text,text,integer,text) to service_role;
commit;

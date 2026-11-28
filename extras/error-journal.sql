create table if not exists smart_desk.error_receipts(event_id text primary key,recorded_at timestamptz not null default now());
alter table smart_desk.error_receipts enable row level security;
revoke all on smart_desk.error_receipts from public;
create or replace function smart_desk.record_incident(eid text,tid uuid,details jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if eid !~ '^[0-9a-f]{64}$' then raise exception 'Invalid event id'; end if;
 insert into smart_desk.error_receipts(event_id) values(eid) on conflict do nothing;
 if not found then return; end if;
 if tid is not null then perform smart_desk.defer_ticket(tid,'Грешка в триажа; необходим е служител.',details->>'execution'); end if;
 perform smart_desk.process_ticket('error',tid,details);
end $$;
revoke all on function smart_desk.record_incident(text,uuid,jsonb) from public;
grant execute on function smart_desk.record_incident(text,uuid,jsonb) to ssd_exam_runtime;

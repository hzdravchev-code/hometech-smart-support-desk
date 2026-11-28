create function smart_desk.defer_ticket(tid uuid, note text, exec text) returns void language sql security definer set search_path='' as $$ update public.ssd_tickets set status='Manual review',status_reason=left(note,320),execution_id=exec where id=tid and status='New' $$;
revoke all on function smart_desk.defer_ticket(uuid,text,text) from public,anon,authenticated;
grant execute on function smart_desk.defer_ticket(uuid,text,text) to ssd_exam_runtime;

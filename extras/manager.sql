create table smart_desk.manager_access(staff_id uuid primary key references smart_desk.staff(user_id));
revoke all on smart_desk.manager_access from public;
create function smart_desk.manager_facts(actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select from smart_desk.manager_access where staff_id=actor) then raise insufficient_privilege;end if;
 with scope as(select * from public.ssd_tickets), opened as(select * from scope where status in('New','Manual review','Waiting for approval','Approved')),
 unclosed as(select id,department,status,created_at from opened where urgency='High' order by created_at desc limit 30)
 select jsonb_build_object('as_of',(now() at time zone 'Europe/Sofia')::date,'all_tickets',(select count(*) from scope),
 'refund_requests_this_week',(select count(*) from scope where refund_requested is true and created_at >= date_trunc('week',now() at time zone 'Europe/Sofia') at time zone 'Europe/Sofia'),
 'open_high_total',(select count(*) from opened where urgency='High'),
 'open_high_latest_30',coalesce((select jsonb_agg(jsonb_build_object('ticket',id,'department',department,'status',status) order by created_at desc) from unclosed),'[]')) into result;
 return result;
end $$;
revoke all on function smart_desk.manager_facts(uuid) from public;

grant execute on function smart_desk.manager_facts(uuid) to ssd_exam_insights;
create table smart_desk.manager_requests(id uuid primary key, actor uuid not null references smart_desk.manager_access(staff_id),sid uuid not null,created_at timestamptz not null default now());
grant insert, select on smart_desk.manager_requests to ssd_exam_runtime;
grant select on smart_desk.manager_access to ssd_exam_runtime;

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

alter table smart_desk.manager_access enable row level security;
insert into smart_desk.manager_access(staff_id) select s.user_id from smart_desk.staff s join auth.users u on u.id=s.user_id where u.email='review@example.invalid';
create schema ssd_exam_chat;
revoke all on schema ssd_exam_chat from public,anon,authenticated;
grant usage,create on schema ssd_exam_chat to ssd_exam_runtime;
grant execute on function smart_desk.manager_facts(uuid) to ssd_exam_runtime;
revoke all on function smart_desk.manager_facts(uuid) from anon,authenticated;
create table smart_desk.manager_jobs (
 id uuid primary key,actor uuid not null references smart_desk.manager_access(staff_id),
 session_id uuid not null,created_at timestamptz not null default now(),question text not null,
 state text not null default 'pending',answer text, claimed_at timestamptz
);
alter table smart_desk.manager_jobs enable row level security;
revoke all on smart_desk.manager_jobs from public,anon,authenticated;
create function smart_desk.is_manager() returns boolean language sql stable security definer set search_path='' as $$ select exists(select from smart_desk.manager_access where staff_id=auth.uid()) $$;
create function smart_desk.manager_submit(rid uuid,sid uuid,q text) returns int language plpgsql security definer set search_path='' as $$
declare actor_id uuid := auth.uid(); old smart_desk.manager_jobs;
begin
 if not exists(select from smart_desk.manager_access where staff_id=actor_id) then return 403;end if;
 if length(trim(q)) not between 1 and 900 or sid is null or rid is null then return 400;end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_id::text,0));
 select * into old from smart_desk.manager_jobs where id=rid;
 if found then return case when old.actor=actor_id and old.session_id=sid and old.question=trim(q) then 202 else 409 end;end if;
 if exists(select from smart_desk.manager_jobs where actor=actor_id and session_id=sid and state in('pending','running') and created_at>now()-interval '2 minutes') then return 409;end if;
 if (select count(*) from smart_desk.manager_jobs where actor=actor_id and created_at>now()-interval '1 minute')>=6 then return 429;end if;
 insert into smart_desk.manager_jobs(id,actor,session_id,question) values(rid,actor_id,sid,trim(q));perform pg_notify('ssd_manager_jobs','ready');return 202;
end $$;
create function smart_desk.manager_result(rid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('state',case when state in('pending','running') and created_at<now()-interval '2 minutes' then 'error' else state end,'answer',answer) from smart_desk.manager_jobs where id=rid and actor=auth.uid() and smart_desk.is_manager()
$$;
create function smart_desk.take_manager_job() returns table(id uuid,actor uuid,session_id uuid,question text) language sql security definer set search_path='' as $$
 with pick as(select j.id from smart_desk.manager_jobs j join smart_desk.manager_access a on a.staff_id=j.actor where j.state='pending' and j.created_at>now()-interval '90 seconds' order by j.created_at limit 1 for update of j skip locked)
 update smart_desk.manager_jobs j set state='running',claimed_at=now() from pick where j.id=pick.id returning j.id,j.actor,j.session_id,j.question
$$;
create function smart_desk.finish_manager_job(rid uuid,reply text) returns void language sql security definer set search_path='' as $$
 update smart_desk.manager_jobs set state=case when nullif(trim(reply),'') is null then 'error' else 'done' end,answer=nullif(left(trim(reply),4800),'') where id=rid and state='running';
$$;
revoke all on function smart_desk.is_manager(),smart_desk.manager_submit(uuid,uuid,text),smart_desk.manager_result(uuid),smart_desk.take_manager_job(),smart_desk.finish_manager_job(uuid,text) from public,anon,authenticated;
grant execute on function smart_desk.is_manager(),smart_desk.manager_submit(uuid,uuid,text),smart_desk.manager_result(uuid) to ssd_vercel_web;
grant execute on function smart_desk.take_manager_job(),smart_desk.finish_manager_job(uuid,text) to ssd_exam_runtime;

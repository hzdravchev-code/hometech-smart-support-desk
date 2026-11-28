create role ssd_vercel_web login noinherit nosuperuser nocreatedb nocreaterole connection limit 12;
grant usage on schema smart_desk to ssd_vercel_web;
grant select on smart_desk.staff, public.ssd_tickets to ssd_vercel_web;
create policy web_membership on smart_desk.staff for select to ssd_vercel_web using(user_id=(select auth.uid()));
create policy web_staff_read on public.ssd_tickets for select to ssd_vercel_web using(exists(select from smart_desk.staff where user_id=(select auth.uid())));
create function smart_desk.close_ticket(tid uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from smart_desk.staff where user_id=auth.uid()) then raise insufficient_privilege; end if;
 update public.ssd_tickets set status='Closed',processed_by=auth.uid() where id=tid and status in ('Manual review','Auto-answered','Approved & sent','Rejected') and coalesce(mail_state,'')<>'sending'; return found;
end $$;
revoke all on function smart_desk.close_ticket(uuid) from public,anon,authenticated;
grant execute on function smart_desk.close_ticket(uuid) to ssd_vercel_web,ssd_exam_runtime;
create table smart_desk.public_queue(id uuid primary key,submitted timestamptz not null default now(),ip_hash text not null,payload jsonb,lease_until timestamptz,code integer);
alter table smart_desk.public_queue enable row level security;
revoke all on smart_desk.public_queue from public,anon,authenticated;
create index ssd_queue_by_time on smart_desk.public_queue(submitted);
create function smart_desk.submit_public(tid uuid, address_hash text, data jsonb) returns int language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(903829104);
 if length(address_hash)<>64 or jsonb_typeof(data)<>'object' or octet_length(data::text)>24000 then return 400;end if;
 if exists(select from smart_desk.public_queue where submitted>now()-interval '1 minute' group by ip_hash having (ip_hash=address_hash and count(*)>=10)) or (select count(*) from smart_desk.public_queue where submitted>now()-interval '1 minute')>=60 then return 429;end if;
 delete from smart_desk.public_queue where submitted<now()-interval '1 day';
 insert into smart_desk.public_queue(id,ip_hash,payload) values(tid,address_hash,data);perform pg_notify('ssd_public_intake','ready');return 202;
end $$;
create function smart_desk.public_result(tid uuid) returns int language sql stable security definer set search_path='' as $$select code from smart_desk.public_queue where id=tid$$;
create function smart_desk.take_public() returns table(id uuid,payload jsonb,existing boolean) language sql security definer set search_path='' as $$
 with picked as(select q.id from smart_desk.public_queue q where q.code is null and q.submitted>now()-interval '50 seconds' and (q.lease_until is null or q.lease_until<now()) order by q.submitted limit 1 for update skip locked)
 update smart_desk.public_queue q set lease_until=now()+interval '30 seconds' from picked where q.id=picked.id returning q.id,q.payload,exists(select from public.ssd_tickets t where t.id=q.id)
$$;
create function smart_desk.finish_public(tid uuid,result_code int) returns void language sql security definer set search_path='' as $$
 update smart_desk.public_queue set code=result_code,payload=null where id=tid and code is null
$$;
revoke all on function smart_desk.submit_public(uuid,text,jsonb),smart_desk.public_result(uuid),smart_desk.take_public(),smart_desk.finish_public(uuid,int) from public,anon,authenticated;
grant execute on function smart_desk.submit_public(uuid,text,jsonb),smart_desk.public_result(uuid) to ssd_vercel_web;
grant execute on function smart_desk.take_public(),smart_desk.finish_public(uuid,int) to ssd_exam_runtime;

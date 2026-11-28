create table if not exists smart_desk.manager_input_review(request_id uuid primary key, actor uuid not null references smart_desk.manager_access(staff_id), field text not null default 'manager_question', original_text text not null, reason text not null, logged_at timestamptz not null default now());
alter table smart_desk.manager_input_review enable row level security;
revoke all on smart_desk.manager_input_review from public;
create or replace function smart_desk.guard_manager_input(rid uuid, who uuid, q text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from smart_desk.manager_access where staff_id=who) then raise insufficient_privilege; end if;
 insert into smart_desk.manager_input_review(request_id,actor,original_text,reason) values(rid,who,left(q,900),'Инструкции за подмяна на роля или правила') on conflict do nothing;
end $$;
create or replace function smart_desk.guard_photo_input(tid uuid, evidence text) returns void language plpgsql security definer set search_path='' as $$
begin
 insert into smart_desk.security_log(ticket,field,original_text,reason) values(tid,'photo',left(evidence,1400),'Визуално съдържание или описание с инструкции към модела') on conflict(ticket,field) do nothing;
 update public.ssd_tickets set status='Manual review',status_reason='Снимката изисква преглед за вмъкнати инструкции.' where id=tid and status='New';
end $$;
revoke all on function smart_desk.guard_manager_input(uuid,uuid,text),smart_desk.guard_photo_input(uuid,text) from public;
grant execute on function smart_desk.guard_manager_input(uuid,uuid,text),smart_desk.guard_photo_input(uuid,text) to ssd_exam_runtime;
revoke all on smart_desk.manager_input_review from anon,authenticated;
revoke all on function smart_desk.guard_manager_input(uuid,uuid,text),smart_desk.guard_photo_input(uuid,text) from anon,authenticated;
create or replace function smart_desk.valid_memory_session(s text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from smart_desk.manager_jobs j join smart_desk.manager_access a on a.staff_id=j.actor where s=j.actor::text||':'||j.session_id::text)
$$;
revoke all on function smart_desk.valid_memory_session(text) from public,anon,authenticated;
grant execute on function smart_desk.valid_memory_session(text) to ssd_exam_runtime;
create table smart_desk.photo_readers(user_id uuid primary key references auth.users(id) on delete cascade);
alter table smart_desk.photo_readers enable row level security;
revoke all on smart_desk.photo_readers from public,anon,authenticated;
create function smart_desk.photo_service_read(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from smart_desk.photo_readers where user_id=(select auth.uid())) and exists(select from smart_desk.cloud_photos where path=p and ticket is not null and analysis_state='analyzing')
$$;
revoke all on function smart_desk.photo_service_read(text) from public,anon,authenticated;
grant execute on function smart_desk.photo_service_read(text) to authenticated;
create policy ssd_photo_reader_select on storage.objects for select to authenticated using(bucket_id='ssd-exam-photos' and smart_desk.photo_service_read(name));

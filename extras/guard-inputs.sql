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

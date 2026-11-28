create schema if not exists ssd_chat authorization ssd_exam_insights;
create table if not exists ssd_chat.manager_messages(id serial primary key,session_id text not null,message jsonb not null);
create index if not exists manager_memory_session on ssd_chat.manager_messages(session_id,id);
alter table ssd_chat.manager_messages enable row level security;
alter table ssd_chat.manager_messages force row level security;
revoke all on ssd_chat.manager_messages from public;
create or replace function smart_desk.valid_manager_conversation(s text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from smart_desk.manager_requests r join smart_desk.manager_access m on m.staff_id=r.actor where r.actor::text=split_part(s,':',1) and r.sid::text=split_part(s,':',2) and s=r.actor::text||':'||r.sid::text)
$$;
revoke all on function smart_desk.valid_manager_conversation(text) from public;
grant execute on function smart_desk.valid_manager_conversation(text) to ssd_exam_insights;
grant select,insert,delete on ssd_chat.manager_messages to ssd_exam_insights;
grant usage on sequence ssd_chat.manager_messages_id_seq to ssd_exam_insights;
drop policy if exists manager_session on ssd_chat.manager_messages;
create policy manager_session on ssd_chat.manager_messages to ssd_exam_insights using(smart_desk.valid_manager_conversation(session_id)) with check(smart_desk.valid_manager_conversation(session_id));

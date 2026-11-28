-- Apply as the dedicated chat table owner after supabase-security.sql.
alter table ssd_exam_chat.manager_messages enable row level security;
alter table ssd_exam_chat.manager_messages force row level security;
revoke all on ssd_exam_chat.manager_messages from public,anon,authenticated;
create policy manager_history_runtime on ssd_exam_chat.manager_messages to ssd_exam_runtime using(smart_desk.valid_memory_session(session_id)) with check(smart_desk.valid_memory_session(session_id));

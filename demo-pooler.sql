create role ssd_exam_runtime login nosuperuser nocreatedb nocreaterole noinherit connection limit 5;
grant usage on schema smart_desk to ssd_exam_runtime;
grant execute on function smart_desk.intake(uuid,text,text,text,text) to ssd_exam_runtime;
grant select on smart_desk.staff,public.ssd_tickets to ssd_exam_runtime;
create policy desk_staff_check on smart_desk.staff for select to ssd_exam_runtime using(user_id=(select auth.uid()));
create policy desk_verified_read on public.ssd_tickets for select to ssd_exam_runtime using(exists(select from smart_desk.staff where user_id=(select auth.uid())));

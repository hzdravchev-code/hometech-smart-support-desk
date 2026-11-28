alter table public.ssd_tickets add column processed_by_contact text;
create function smart_desk.audit_test_review() returns trigger language plpgsql set search_path='' as $$ begin
 if old.test_mail and old.status='Waiting for approval' and new.reviewed_at is not null and old.reviewed_at is null then
 new.processed_by_contact='review@example.invalid';
 if new.status='Rejected' and new.final_reply is null then
 new.final_reply=case when new.language='de' then 'Nach Prüfung können wir Ihrem Antrag nicht zustimmen. Ihr HomeTech-Supportteam' else 'След преглед от служител искането ви е отказано. Екипът по поддръжка на HomeTech' end;end if;end if;return new;end $$;
revoke all on function smart_desk.audit_test_review() from public,anon,authenticated;
create trigger ssd_review_audit before update of reviewed_at on public.ssd_tickets for each row execute function smart_desk.audit_test_review();

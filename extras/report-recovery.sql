alter table smart_desk.daily_reports add column if not exists delivery_state text not null default 'reserved' check(delivery_state in ('reserved','sending','unknown','accepted','retry_ready')), add column if not exists reconciliation text;
update smart_desk.daily_reports set delivery_state='accepted' where sent_at is not null and delivery_state<>'accepted';
create or replace function smart_desk.report_job(run_id text, requested date) returns setof jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb;
begin
 if requested is null then return query select * from smart_desk.claim_daily_report(run_id); return; end if;
 update smart_desk.daily_reports set execution=run_id,delivery_state='reserved',started_at=now()
 where period=requested and delivery_state='retry_ready' and sent_at is null returning facts into payload;
 if found then return next payload; end if;
end $$;
create or replace function smart_desk.begin_report(day date, run_id text) returns setof date language sql security definer set search_path='' as $$
 update smart_desk.daily_reports set delivery_state='sending' where period=day and execution=run_id and delivery_state='reserved' and sent_at is null returning period
$$;
create or replace function smart_desk.report_unknown(day date, run_id text) returns void language sql security definer set search_path='' as $$
 update smart_desk.daily_reports set delivery_state='unknown' where period=day and execution=run_id and delivery_state='sending' and sent_at is null
$$;
create or replace function smart_desk.accept_daily_report(day date, run_id text, mid text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if nullif(trim(mid),'') is null then raise exception 'Missing SMTP receipt'; end if;
 update smart_desk.daily_reports set delivery_state='accepted',sent_at=now(),smtp_id=left(mid,512)
 where period=day and execution=run_id and delivery_state='sending';
 if found then return true; end if;
 if exists(select from smart_desk.daily_reports where period=day and execution=run_id and delivery_state='accepted' and smtp_id=left(mid,512)) then return true; end if;
 raise exception 'Report state requires reconciliation';
end $$;
create or replace function smart_desk.reconcile_report(day date, previous_run text, delivered boolean, reference text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if delivered is null or nullif(trim(reference),'') is null then raise exception 'Operator confirmation required'; end if;
 update smart_desk.daily_reports set reconciliation=left(reference,512),delivery_state=case when delivered then 'accepted' else 'retry_ready' end,sent_at=case when delivered then now() end,smtp_id=case when delivered then left(reference,512) end
 where period=day and execution=previous_run and delivery_state in ('reserved','sending','unknown') and sent_at is null;
 return found;
end $$;
revoke all on function smart_desk.report_job(text,date),smart_desk.begin_report(date,text),smart_desk.report_unknown(date,text),smart_desk.accept_daily_report(date,text,text),smart_desk.reconcile_report(date,text,boolean,text) from public;
grant execute on function smart_desk.report_job(text,date),smart_desk.begin_report(date,text),smart_desk.report_unknown(date,text),smart_desk.accept_daily_report(date,text,text) to ssd_exam_insights;

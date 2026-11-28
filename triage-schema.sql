alter table public.ssd_tickets add column confidence numeric, add column rule text, add column source_ids int[], add column execution_id text, add column test_mail boolean not null default false, add column mail_state text, add column review_comment text, add column reviewed_at timestamptz;
create table smart_desk.kb_documents(id int primary key,section text not null,content text not null,source text not null,embedding extensions.vector(768) not null);
create table smart_desk.security_log(id bigint generated always as identity primary key,ticket uuid not null references public.ssd_tickets,logged_at timestamptz default now(),field text not null,original_text text not null,reason text not null,unique(ticket,field));
create table smart_desk.error_log(id bigint generated always as identity primary key,ticket uuid,logged_at timestamptz default now(),workflow text,node text,message text,execution text);
alter table smart_desk.kb_documents enable row level security;
alter table smart_desk.security_log enable row level security;
alter table smart_desk.error_log enable row level security;
revoke all on smart_desk.kb_documents,smart_desk.security_log,smart_desk.error_log from public,anon,authenticated;
grant select,insert,update on smart_desk.kb_documents to ssd_exam_runtime;
create policy runtime_kb on smart_desk.kb_documents to ssd_exam_runtime using(true) with check(true);
create function smart_desk.process_ticket(op text, tid uuid, d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.ssd_tickets; o smart_desk.orders; result jsonb;
begin
 if op='error' then insert into smart_desk.error_log(ticket,workflow,node,message,execution) values(tid,d->>'workflow',d->>'node',left(d->>'message',600),d->>'execution');return '{}'::jsonb; end if;
 select * into strict t from public.ssd_tickets where id=tid for update;
 select * into strict o from smart_desk.orders where order_number=t.order_number;
 if op='context' then
 return jsonb_build_object('message',t.message,'buyer',split_part(o.customer_name,' ',1),'product',o.product,'ticket',tid,'age',(timezone('Europe/Sofia',t.created_at)::date-o.purchase_date),'inWarranty',timezone('Europe/Sofia',t.created_at)::date <= (o.purchase_date+interval '24 months')::date,'amount',o.amount_eur,'status',t.status);
 elsif op='test' and t.status='New' then update public.ssd_tickets set test_mail=true where id=tid;
 elsif op='guard' and t.status='New' then
 insert into smart_desk.security_log(ticket,field,original_text,reason) values(tid,'message',t.message,d->>'reason') on conflict do nothing;
 update public.ssd_tickets set status='Manual review',rule='Injection',status_reason=d->>'reason',execution_id=d->>'execution' where id=tid;
 elsif op='finish' and t.status='New' then
 update public.ssd_tickets set status=d->>'status',rule=d->>'rule',status_reason=d->>'reason',sentiment=d->>'sentiment',sentiment_score=(d->>'strength')::numeric,confidence=(d->>'confidence')::numeric,language=d->>'language',urgency=d->>'urgency',department=d->>'department',summary=d->>'summary',draft_reply=d->>'reply',final_reply=case when d->>'status' in ('Auto-answered','Rejected') then d->>'reply' end,refund_requested=(d->>'refund')::boolean,refund_amount=case when (d->>'refund')::boolean then o.amount_eur end,source_ids=array(select jsonb_array_elements_text(d->'sources')::int),execution_id=d->>'execution' where id=tid;
 elsif op='review' and t.status='Waiting for approval' and t.mail_state='approval requested' and t.test_mail and d->>'decision' in ('Одобри','Откажи') then
 update public.ssd_tickets set status=case when d->>'decision'='Откажи' then 'Rejected' else 'Approved' end,final_reply=coalesce(nullif(trim(d->>'edited'),''),case when d->>'decision'='Одобри' then t.draft_reply end),review_comment=d->>'comment',reviewed_at=now(),mail_state=null where id=tid;
 elsif op='claim' and t.test_mail and t.mail_state is null and t.status in ('Auto-answered','Waiting for approval','Approved','Rejected') and (t.status='Waiting for approval' or t.final_reply is not null) then
 update public.ssd_tickets set mail_state=case when t.status='Waiting for approval' then 'approval requested' else 'sending' end where id=tid;
 return jsonb_build_object('send',true,'wait',t.status='Waiting for approval','ticket',tid,'reply',coalesce(t.final_reply,t.draft_reply),'reason',t.status_reason);
 elsif op='sent' and t.mail_state='sending' then update public.ssd_tickets set mail_state='SMTP accepted',status=case when status='Approved' then 'Approved & sent' else status end where id=tid;
 end if;return jsonb_build_object('ticket',tid,'send',false);
end $$;
revoke all on function smart_desk.process_ticket(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function smart_desk.process_ticket(text,uuid,jsonb) to ssd_exam_runtime;

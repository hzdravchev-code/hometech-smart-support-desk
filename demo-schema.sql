create schema smart_desk;
revoke all on schema smart_desk from public,anon,authenticated;
create table smart_desk.orders (order_number text primary key,customer_name text not null,customer_email text not null, product text not null,purchase_date date not null,amount_eur numeric(12,2) not null,delivery_status text not null);
create table smart_desk.staff(user_id uuid primary key references auth.users(id) on delete cascade);
create table smart_desk.ingest_config (digest text primary key);
create table public.ssd_tickets (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),order_number text not null references smart_desk.orders,customer_name text not null, customer_email text not null, message text not null,
 status text not null default 'New', department text, urgency text, language text, sentiment text, sentiment_score numeric, summary text, draft_reply text, final_reply text, refund_requested boolean, refund_amount numeric(12,2), status_reason text, processed_by uuid references auth.users);
alter table smart_desk.orders enable row level security;
alter table smart_desk.staff enable row level security;
alter table smart_desk.ingest_config enable row level security;
alter table public.ssd_tickets enable row level security;
revoke all on public.ssd_tickets from public,anon,authenticated;
grant usage on schema smart_desk to authenticated,anon;
revoke all on all tables in schema smart_desk from public,anon,authenticated;
grant select on smart_desk.staff to authenticated;
create policy self on smart_desk.staff for select to authenticated using(user_id=(select auth.uid()));
grant select on public.ssd_tickets to authenticated;
create policy staff_read on public.ssd_tickets for select to authenticated using(exists(select 1 from smart_desk.staff where user_id=(select auth.uid())));
alter publication supabase_realtime add table public.ssd_tickets;
create function smart_desk.intake(ticket_id uuid, buyer text, email text, order_ref text, body text) returns jsonb language plpgsql security definer set search_path='' as $$
declare ord smart_desk.orders; saved public.ssd_tickets;
begin
 if not exists(select 1 from smart_desk.ingest_config where digest=encode(extensions.digest(current_setting('request.headers',true)::jsonb->>'x-desk-ingest','sha256'),'hex')) then raise insufficient_privilege; end if;
 if ticket_id is null or coalesce(length(trim(buyer)),0) not between 1 and 100 or coalesce(length(trim(body)),0) not between 1 and 4000 or coalesce(length(email),0) not between 3 and 254 then return jsonb_build_object('code',400); end if;
 select * into ord from smart_desk.orders o where o.order_number=upper(trim(order_ref)) and lower(o.customer_email)=lower(trim(email));
 if not found then return jsonb_build_object('code',422); end if;
 insert into public.ssd_tickets(id,order_number,customer_name,customer_email,message) values(ticket_id,ord.order_number,trim(buyer),ord.customer_email,trim(body)) on conflict (id) do nothing;
 select * into saved from public.ssd_tickets where id=ticket_id;
 if (saved.order_number,saved.customer_name,saved.message) is distinct from (ord.order_number,trim(buyer),trim(body)) then return jsonb_build_object('code',409); end if;
 return jsonb_build_object('code',201,'ticket',ticket_id);
end $$;
revoke all on function smart_desk.intake(uuid,text,text,text,text) from public,authenticated,anon;
grant execute on function smart_desk.intake(uuid,text,text,text,text) to anon;
create function public.ssd_intake(ticket_id uuid,buyer text,email text,order_ref text,body text) returns jsonb language sql security invoker set search_path='' as $$ select smart_desk.intake(ticket_id,buyer,email,order_ref,body) $$;
revoke all on function public.ssd_intake(uuid,text,text,text,text) from public,authenticated,anon;
grant execute on function public.ssd_intake(uuid,text,text,text,text) to anon;
insert into smart_desk.orders values
('HT-90001','Мария Петрова','buyer706585@example.invalid','HT Plug Mini (2 бр.)',current_date-5,39.80,'Доставена'),
('HT-90002','Георги Иванов','buyer285624@example.invalid','HT Cam Outdoor',current_date-12,149,'Доставена'),
('HT-90003','Елена Димитрова','buyer695366@example.invalid','HT Thermo 2',current_date-45,129,'Доставена'),
('HT-90004','Николай Стоянов','buyer731191@example.invalid','HT Hub + 3 сензора',(current_date-interval '30 months')::date,199,'Доставена'),
('HT-90005','Anna Schmidt','buyer523613@example.invalid','HT Cam Indoor',current_date-3,59,'В движение'),
('HT-90006','Иван Колев','buyer207603@example.invalid','HT Plug Mini',current_date-20,19.90,'Доставена'),
('HT-90007','Десислава Маринова','buyer437309@example.invalid','HT Thermo 2',current_date-8,129,'Доставена'),
('HT-90008','Петър Георгиев','buyer257732@example.invalid','HT Hub',current_date-2,89,'Неизпратена');

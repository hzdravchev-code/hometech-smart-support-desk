create table smart_desk.extra_rate (
  scope text not null,
  address text not null,
  minute timestamptz not null,
  hits integer not null,
  primary key (scope,address,minute)
);
alter table smart_desk.extra_rate enable row level security;
revoke all on smart_desk.extra_rate from public;

create function smart_desk.extra_allow(action text, address text, max_hits integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare slot timestamptz := date_trunc('minute',clock_timestamp()); total integer;
begin
  if address is null or address !~ '^[0-9a-f]{64}$' then return false; end if;
  delete from smart_desk.extra_rate r where r.minute < slot - interval '2 minutes';
  insert into smart_desk.extra_rate values(action,address,slot,1)
    on conflict on constraint extra_rate_pkey do update set hits=smart_desk.extra_rate.hits+1
    returning hits into total;
  return total<=max_hits;
end $$;
revoke all on function smart_desk.extra_allow(text,text,integer) from public;

create function smart_desk.track_ticket(tid uuid, contact text, address_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t record;
begin
  if not smart_desk.extra_allow('tracking',address_hash,20) then return jsonb_build_object('code',429); end if;
  select status, case when mail_state='SMTP accepted' then final_reply end as reply
    into t from public.ssd_tickets where id=tid and lower(customer_email)=lower(trim(contact));
  if not found then return jsonb_build_object('code',404); end if;
  return jsonb_build_object('code',200,'status',t.status,'reply',t.reply);
end $$;
revoke all on function smart_desk.track_ticket(uuid,text,text) from public;
grant execute on function smart_desk.track_ticket(uuid,text,text) to ssd_exam_runtime;
do $$begin
  if exists(select from pg_roles where rolname='ssd_vercel_web') then
    execute 'grant execute on function smart_desk.track_ticket(uuid,text,text) to ssd_vercel_web';
  end if;
end$$;

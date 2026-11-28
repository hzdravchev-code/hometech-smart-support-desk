create table smart_desk.staff_reply_dispatch (
  ticket uuid primary key references public.ssd_tickets(id),
  request_key uuid not null unique,
  staff_id uuid not null references smart_desk.staff(user_id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  message_id text,
  execution text
);
alter table smart_desk.staff_reply_dispatch enable row level security;
revoke all on smart_desk.staff_reply_dispatch from public;

create function smart_desk.reserve_staff_reply(tid uuid, operator_id uuid, edited text, req uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.ssd_tickets; receipt smart_desk.staff_reply_dispatch;
begin
  if not exists(select from smart_desk.staff where user_id=operator_id and enabled) then
    return jsonb_build_object('code',403);
  end if;
  if req is null or edited is null or length(trim(edited)) not between 1 and 3000 then
    return jsonb_build_object('code',400);
  end if;
  select * into t from public.ssd_tickets where id=tid for update;
  if not found then return jsonb_build_object('code',404); end if;
  select * into receipt from smart_desk.staff_reply_dispatch where ticket=tid;
  if found then
    if receipt.request_key=req and receipt.staff_id=operator_id and t.final_reply=trim(edited) then
      return jsonb_build_object('code',case when receipt.accepted_at is null then 202 else 200 end,'accepted',receipt.accepted_at is not null);
    end if;
    return jsonb_build_object('code',409);
  end if;
  if not t.test_mail or t.draft_reply is null or t.status not in ('Manual review','Waiting for approval')
     or coalesce(t.mail_state,'') not in ('','approval requested') then return jsonb_build_object('code',409); end if;
  insert into smart_desk.staff_reply_dispatch(ticket,request_key,staff_id) values(tid,req,operator_id);
  update public.ssd_tickets set status='Approved',final_reply=trim(edited),processed_by=operator_id,
    reviewed_at=now(),mail_state='sending' where id=tid;
  return jsonb_build_object('code',200,'send',true,'ticket',tid,'request',req,'reply',trim(edited));
exception when unique_violation then return jsonb_build_object('code',409);
end $$;

create function smart_desk.accept_staff_reply(tid uuid, req uuid, mid text, run text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.ssd_tickets; receipt smart_desk.staff_reply_dispatch;
begin
  if coalesce(length(trim(mid)),0) not between 1 and 512 then return jsonb_build_object('code',400); end if;
  select * into t from public.ssd_tickets where id=tid for update;
  select * into receipt from smart_desk.staff_reply_dispatch where ticket=tid and request_key=req for update;
  if not found then return jsonb_build_object('code',409); end if;
  if receipt.accepted_at is not null then return jsonb_build_object('code',200,'accepted',true); end if;
  if t.status<>'Approved' or t.mail_state is distinct from 'sending' then return jsonb_build_object('code',409); end if;
  update smart_desk.staff_reply_dispatch set accepted_at=now(),message_id=mid,execution=left(run,40) where ticket=tid;
  update public.ssd_tickets set status='Approved & sent',mail_state='SMTP accepted',
    processed_by_contact='Служител от таблото' where id=tid;
  return jsonb_build_object('code',200,'accepted',true);
end $$;
revoke all on function smart_desk.reserve_staff_reply(uuid,uuid,text,uuid),smart_desk.accept_staff_reply(uuid,uuid,text,text) from public;
grant execute on function smart_desk.reserve_staff_reply(uuid,uuid,text,uuid),smart_desk.accept_staff_reply(uuid,uuid,text,text) to ssd_exam_runtime;

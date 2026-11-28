create table smart_desk.cloud_photos (path text primary key, order_ref text not null references smart_desk.orders(order_number), mime text not null, bytes int not null check(bytes between 1 and 5242880), created_at timestamptz default now() not null, ticket uuid unique, description text, analysis_state text not null default 'new');
alter table smart_desk.cloud_photos enable row level security;
revoke all on smart_desk.cloud_photos from public,anon,authenticated;
grant select,update(description,analysis_state) on smart_desk.cloud_photos to ssd_exam_runtime;
create policy ssd_photo_runtime on smart_desk.cloud_photos to ssd_exam_runtime using(true) with check(true);
grant select on smart_desk.cloud_photos to ssd_vercel_web;
create policy ssd_photo_dashboard on smart_desk.cloud_photos for select to ssd_vercel_web using(ticket is not null and exists(select from smart_desk.staff where user_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('ssd-exam-photos','ssd-exam-photos',false,5242880,array['image/png','image/jpeg','image/webp']);
create function smart_desk.reserve_cloud_photo(p text,ord text,contact text,m text,n int,peer text) returns int language plpgsql security definer set search_path='' as $$
begin
 if not smart_desk.extra_allow('photo-reserve',peer,10) then return 429;end if;
 if not exists(select from smart_desk.orders where lower(order_number)=lower(trim(ord)) and lower(customer_email)=lower(trim(contact))) then return 422;end if;
 if n not between 1 and 5242880 or m not in ('image/png','image/jpeg','image/webp') then return 400;end if;
 insert into smart_desk.cloud_photos(path,order_ref,mime,bytes) values(p,upper(trim(ord)),m,n);return 201;
end $$;
create function smart_desk.photo_upload_allowed(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from smart_desk.cloud_photos where path=p and ticket is null and created_at>now()-interval '15 minutes')
$$;
create function smart_desk.photo_staff_read(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from smart_desk.staff where user_id=(select auth.uid())) and exists(select from smart_desk.cloud_photos where path=p and ticket is not null)
$$;
create policy ssd_reserved_insert on storage.objects for insert to anon with check(bucket_id='ssd-exam-photos' and smart_desk.photo_upload_allowed(name));
create policy ssd_staff_photo_select on storage.objects for select to authenticated using(bucket_id='ssd-exam-photos' and smart_desk.photo_staff_read(name));
create function smart_desk.submit_photo_ticket(tid uuid,peer text,data jsonb,p text) returns int language plpgsql security definer set search_path='' as $$
declare rc int; ph smart_desk.cloud_photos;
begin
 select * into ph from smart_desk.cloud_photos where path=p and ticket is null and created_at>now()-interval '30 minutes' for update;
 if not found or not exists(select from smart_desk.orders where order_number=ph.order_ref and lower(order_number)=lower(data->>'order_ref') and lower(customer_email)=lower(trim(data->>'email'))) or not exists(select from storage.objects where bucket_id='ssd-exam-photos' and name=p and metadata->>'mimetype'=ph.mime and (metadata->>'size')::bigint=ph.bytes) then return 422;end if;
 rc=smart_desk.submit_public(tid,peer,data||jsonb_build_object('photo_path',p));
 if rc=202 then update smart_desk.cloud_photos set ticket=tid where path=p;end if;
 return rc;
end $$;
revoke all on function smart_desk.reserve_cloud_photo(text,text,text,text,int,text),smart_desk.photo_upload_allowed(text),smart_desk.photo_staff_read(text),smart_desk.submit_photo_ticket(uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function smart_desk.reserve_cloud_photo(text,text,text,text,int,text),smart_desk.submit_photo_ticket(uuid,text,jsonb,text) to ssd_vercel_web;
grant execute on function smart_desk.photo_upload_allowed(text) to anon;
grant execute on function smart_desk.photo_staff_read(text) to authenticated;

create table smart_desk.photos(
 path text primary key, order_number text not null references smart_desk.orders,
 mime text not null, bytes integer not null check(bytes between 1 and 5242880),
 created_at timestamptz not null default now(),ticket uuid unique, state text not null default 'new',
 description text, analyzed_at timestamptz
);
create index photos_pending on smart_desk.photos(created_at) where ticket is null;
revoke all on smart_desk.photos from public;
grant select,update(ticket,state,description,analyzed_at),delete on smart_desk.photos to ssd_exam_runtime;
create function smart_desk.new_photo(p text,ord text,contact text,m text,n int) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from smart_desk.orders where lower(order_number)=lower(trim(ord)) and lower(customer_email)=lower(trim(contact))) or n not between 1 and 5242880 or m not in ('image/jpeg','image/png','image/webp') then return false; end if;
 insert into smart_desk.photos(path,order_number,mime,bytes) values(p,upper(trim(ord)),m,n);
 return true;
end $$;
create function smart_desk.bind_photo(p text,ord text,contact text,tid uuid) returns boolean language sql security definer set search_path='' as $$
with bound as (update smart_desk.photos a set ticket=tid where path=p and ticket is null and state='uploaded' and created_at>now()-interval '30 minutes' and lower(order_number)=lower(trim(ord)) and exists(select from smart_desk.orders o where o.order_number=a.order_number and lower(o.customer_email)=lower(trim(contact))) returning 1) select exists(select from bound)
$$;
revoke all on function smart_desk.new_photo(text,text,text,text,int),smart_desk.bind_photo(text,text,text,uuid) from public;
grant execute on function smart_desk.new_photo(text,text,text,text,int),smart_desk.bind_photo(text,text,text,uuid) to ssd_exam_runtime;

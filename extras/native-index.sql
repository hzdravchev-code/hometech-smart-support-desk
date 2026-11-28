create table if not exists smart_desk.handbook_manifest(id integer primary key, section text not null, content text not null, unique(section,content));
alter table smart_desk.handbook_manifest enable row level security;
revoke all on smart_desk.handbook_manifest from public;
create or replace function smart_desk.stage_handbook(docs jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if jsonb_typeof(docs)<>'array' or jsonb_array_length(docs) not between 1 and 100 then raise exception 'Invalid handbook'; end if;
 insert into smart_desk.handbook_manifest(id,section,content)
 select x.id,x.section,x.content from jsonb_to_recordset(docs) x(id int,section text,content text)
 on conflict(id) do update set section=excluded.section,content=excluded.content
 where (handbook_manifest.section,handbook_manifest.content) is distinct from (excluded.section,excluded.content);
end $$;
revoke all on function smart_desk.stage_handbook(jsonb) from public;
grant execute on function smart_desk.stage_handbook(jsonb) to ssd_exam_runtime;
create or replace view smart_desk.kb_native_vectors with (security_invoker=true) as select lpad(to_hex(id),32,'0')::uuid id,section||E'\n'||content as text,embedding,jsonb_build_object('source_id',id) metadata from smart_desk.kb_documents;
create or replace function smart_desk.store_handbook_vector() returns trigger language plpgsql security definer set search_path='' as $$
declare doc smart_desk.handbook_manifest;
begin
 select * into strict doc from smart_desk.handbook_manifest where section||E'\n'||content=new.text;
 if extensions.vector_dims(new.embedding)<>768 then raise exception 'Invalid handbook dimension'; end if;
 insert into smart_desk.kb_documents(id,section,content,source,embedding) values(doc.id,doc.section,doc.content,'HomeTech · Приложение А',new.embedding)
 on conflict(id) do update set section=excluded.section,content=excluded.content,source=excluded.source,embedding=excluded.embedding
 where (kb_documents.section,kb_documents.content) is distinct from (excluded.section,excluded.content);
 new.id=lpad(to_hex(doc.id),32,'0')::uuid;
 return new;
end $$;
revoke all on function smart_desk.store_handbook_vector() from public;
drop trigger if exists canonical_handbook_write on smart_desk.kb_native_vectors;
create trigger canonical_handbook_write instead of insert on smart_desk.kb_native_vectors for each row execute function smart_desk.store_handbook_vector();
revoke all on smart_desk.kb_native_vectors from public;
grant insert,select(id) on smart_desk.kb_native_vectors to ssd_exam_runtime;

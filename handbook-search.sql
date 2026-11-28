create function smart_desk.search_handbook(query_embedding text) returns table(id int,section text,content text) language sql stable security definer set search_path='' as $$select d.id,d.section,d.content from smart_desk.kb_documents d order by d.embedding operator(extensions.<=>) query_embedding::extensions.vector limit 5$$;
revoke all on function smart_desk.search_handbook(text) from public,anon,authenticated;
grant execute on function smart_desk.search_handbook(text) to ssd_exam_runtime;

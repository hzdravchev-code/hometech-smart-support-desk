"""Build the A1 migration from the reviewed main-release SQL functions and fixtures."""
from pathlib import Path
import sys

base, out = (Path(p) for p in sys.argv[1:])
def read(name):
    return (base/name).read_text(encoding="utf-8-sig")

core = read("demo-schema.sql")
triage = read("triage-schema.sql")
def segment(value, start, end):
    return start + value.split(start,1)[1].split(end,1)[0]

table = segment(core,"create table public.ssd_tickets (","alter table smart_desk.orders").replace("references auth.users","references smart_desk.staff(user_id)")
intake = segment(core,"create function smart_desk.intake(","revoke all on function smart_desk.intake").replace("extensions.digest","extensions.digest")
process = segment(triage,"create function smart_desk.process_ticket(","revoke all on function smart_desk.process_ticket")
columns = triage.splitlines()[0]
logs = segment(triage,"create table smart_desk.security_log(","alter table smart_desk.kb_documents")
search = read("handbook-search.sql").split("revoke all")[0]
defer = read("defer-ticket.sql").split("revoke all")[0]
audit = read("review-audit.sql")
audit = audit.replace("from public,anon,authenticated","from public")
audit = audit.replace("'review@example.invalid'","'Оператор на тестовата поща'")
seeds = "insert into smart_desk.orders values"+core.split("insert into smart_desk.orders values",1)[1]
# Use the actual, fixed exam date when the source is the live fixture.
prefix = """\\set ON_ERROR_STOP on
BEGIN;
CREATE TABLE smart_desk.ingest_config (digest text PRIMARY KEY);
"""
suffix = """
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA smart_desk FROM PUBLIC;
GRANT CONNECT ON DATABASE smart_support TO ssd_exam_runtime;
GRANT USAGE ON SCHEMA smart_desk,extensions TO ssd_exam_runtime;
GRANT SELECT,INSERT,UPDATE ON smart_desk.kb_documents TO ssd_exam_runtime;
GRANT SELECT ON smart_desk.staff,public.ssd_tickets TO ssd_exam_runtime;
GRANT SELECT,INSERT,DELETE ON smart_desk.staff_sessions TO ssd_exam_runtime;
GRANT SELECT,INSERT ON smart_desk.agent_memory TO ssd_exam_runtime;
GRANT USAGE ON SEQUENCE smart_desk.agent_memory_id_seq TO ssd_exam_runtime;
GRANT UPDATE(status,processed_by) ON public.ssd_tickets TO ssd_exam_runtime;
GRANT EXECUTE ON FUNCTION smart_desk.intake(uuid,text,text,text,text),smart_desk.process_ticket(text,uuid,jsonb),smart_desk.search_handbook(text),smart_desk.defer_ticket(uuid,text,text) TO ssd_exam_runtime;
CREATE FUNCTION smart_desk.desk_changed() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN PERFORM pg_notify('ssd_changed','update'); RETURN NULL; END $$;
CREATE TRIGGER desk_changed AFTER INSERT OR UPDATE ON public.ssd_tickets FOR EACH STATEMENT EXECUTE FUNCTION smart_desk.desk_changed();
COMMIT;
"""
tracking = read("extras/tracking.sql")
staff_reply = read("extras/staff-reply.sql")
addons = [read("extras/"+n+".sql") for n in ("photo","manager","daily-report","guard-inputs","report-recovery","error-journal","native-index","a1-memory")]
roles = """CREATE ROLE ssd_exam_insights NOLOGIN;
GRANT USAGE ON SCHEMA smart_desk TO ssd_exam_insights;"""
native_grant = "GRANT INSERT,SELECT(id) ON smart_desk.kb_native_vectors TO ssd_exam_insights;"
out.write_text("\n".join([prefix,table,intake,columns,logs,process,search,defer,audit,seeds,tracking,staff_reply,suffix,roles,*addons,native_grant]),encoding="utf-8",newline="\n")

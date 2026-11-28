#!/bin/sh
set -eu
umask 077

cd "${SSD_INSTALL_DIR:-/opt/smart-support-full}"
test "$(stat -c '%a' .env)" = 600
set -a; . ./.env; set +a
docker compose exec -T -e SSD_RUNTIME_PASSWORD -e SSD_N8N_DB_PASSWORD db psql -qX -v ON_ERROR_STOP=1 -U ssd_owner -d smart_support <<'SQL'
\getenv rt SSD_RUNTIME_PASSWORD
\getenv wf SSD_N8N_DB_PASSWORD
select format('create role ssd_exam_runtime login nosuperuser nocreatedb nocreaterole connection limit 12 password %L', :'rt') where not exists (select from pg_roles where rolname='ssd_exam_runtime') \gexec
select format('create role ssd_workflows login nosuperuser nocreatedb nocreaterole password %L', :'wf') where not exists (select from pg_roles where rolname='ssd_workflows') \gexec
select 'create database n8n_bonus owner ssd_workflows' where not exists (select from pg_database where datname='n8n_bonus') \gexec
revoke connect,temporary on database n8n_bonus from public;
SQL
if [ "$(docker compose exec -T db psql -X -At -U ssd_owner -d smart_support -c "select to_regclass('public.ssd_tickets') is null")" = t ]; then docker compose exec -T db psql -qX -v ON_ERROR_STOP=1 -U ssd_owner -d smart_support < migrate.sql; fi
docker compose exec -T -e DESK_INGEST_SECRET -e STAFF_INITIAL_PASSWORD db psql -qX -v ON_ERROR_STOP=1 -U ssd_owner -d smart_support <<'SQL'
\getenv key DESK_INGEST_SECRET
\getenv staff STAFF_INITIAL_PASSWORD
insert into smart_desk.ingest_config values(encode(extensions.digest(:'key','sha256'),'hex')) on conflict do nothing;
insert into smart_desk.staff(email,password_hash) select 'reviewer@hometech.invalid',extensions.crypt(:'staff',extensions.gen_salt('bf',11)) where not exists(select from smart_desk.staff where email='reviewer@hometech.invalid');
create or replace function smart_desk.keep_case_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status is distinct from old.status then insert into smart_desk.agent_memory(session_id,message) values(new.id,jsonb_build_object('status',new.status,'rule',new.rule,'summary',new.summary));end if;
 return null;
end $$;
revoke all on function smart_desk.keep_case_history() from public;
create or replace trigger ssd_case_history after update of status on public.ssd_tickets for each row execute function smart_desk.keep_case_history();
SQL
docker compose up -d --wait --wait-timeout 180 app n8n

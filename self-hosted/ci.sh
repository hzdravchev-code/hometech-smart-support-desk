#!/bin/bash
set -euo pipefail
umask 077
out=$(mktemp -d)
python3 self-hosted/materialize.py . "$out"
cp self-hosted/audit-check.mjs self-hosted/check-budget.mjs "$out/"
chmod 0644 "$out/init.sql"
docker build -t smart-support-ci:check "$out"
docker run --rm --network none --entrypoint node smart-support-ci:check audit-check.mjs
docker run --rm --network none -e SSD_GEMINI_LIMIT=999 --entrypoint node smart-support-ci:check check-budget.mjs
export COMPOSE_PROJECT_NAME=ssd_ci
export SSD_APP_IMAGE=smart-support-ci:check
export SSD_N8N_HOST=n8n.example.invalid SSD_APP_HOST=desk.example.invalid
for key in SSD_DB_OWNER_PASSWORD SSD_RUNTIME_PASSWORD SSD_N8N_DB_PASSWORD DESK_WEBHOOK_SECRET DESK_INGEST_SECRET DESK_RELAY_SECRET N8N_ENCRYPTION_KEY; do
  export "$key=$(openssl rand -hex 24)"
done
compose=(docker compose -p ssd_ci -f "$out/compose.yaml")
cleanup(){ "${compose[@]}" down -v >/dev/null; }
trap cleanup EXIT
"${compose[@]}" up -d --wait db
"${compose[@]}" exec -T -e SSD_RUNTIME_PASSWORD db psql -X -q -v ON_ERROR_STOP=1 -U ssd_owner -d smart_support <<'SQL'
\getenv rt SSD_RUNTIME_PASSWORD
create user ssd_exam_runtime;
select format('alter role ssd_exam_runtime password %L', :'rt') \gexec
SQL
"${compose[@]}" exec -T db psql -Xq -v ON_ERROR_STOP=1 -U ssd_owner -d smart_support < "$out/migrate.sql"
if ! "${compose[@]}" up --no-deps -d --wait --wait-timeout 90 app; then
  "${compose[@]}" logs --tail 35 app
  exit 1
fi
"${compose[@]}" exec -T app node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {injection} from './policy.mjs';
import {remaining} from './meter.mjs';
assert.equal(injection('Question about delivery'), false);
assert.equal(remaining(), 0);
for (const [path, code] of [['/healthz',200],['/',200],['/staff',303],['/api/inbox',401]]) {
  const response = await fetch('http://127.0.0.1:3000'+path,{redirect:'manual'});
  assert.equal(response.status, code, path);
}
const invalid = await fetch('http://127.0.0.1:3000/api/tickets',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
assert.equal(invalid.status,400);
JS

#!/usr/bin/env bash
# Synthetic only. No published ports, volumes, remote URLs or project credentials.
set -euo pipefail
cd "$(dirname "$0")/../.."
db="m10-db-$$"
auth="m10-auth-$$"
pg_image="postgres:17@sha256:0d938e975177bef9f1f61f3f9dbcf2e0aa0a139568f66d3415ed8892eb97f6ac"
auth_image="supabase/gotrue:v2.199.0@sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f"
docker run -d --name "$db" --network none -e POSTGRES_HOST_AUTH_METHOD=trust "$pg_image" >/dev/null
trap 'docker rm -f "$db" >/dev/null' EXIT
for ((i=0;i<60;i++)); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
sql(){ docker exec -i "$db" psql -XqAt -U postgres -v ON_ERROR_STOP=1 -d "$1"; }
sql postgres <<'SQL'
create role supabase_auth_admin login;
create schema auth authorization supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth, public;
create database recovered template postgres;
SQL
start_auth(){
  docker run -d --name "$auth" --network "container:$db" \
    -e GOTRUE_API_HOST=127.0.0.1 -e GOTRUE_API_PORT=9999 \
    -e API_EXTERNAL_URL=http://127.0.0.1:9999 -e GOTRUE_SITE_URL=http://127.0.0.1:9999 \
    -e GOTRUE_DB_DRIVER=postgres \
    -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:5432/$1?sslmode=disable" \
    -e GOTRUE_JWT_SECRET=synthetic-local-only-signing-fixture-0000 \
    -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true "$auth_image" >/dev/null
  trap 'docker rm -f "$auth" "$db" >/dev/null' EXIT
  for ((i=0;i<45;i++)); do
    if docker exec "$auth" wget -Y off -T 3 -qO- http://127.0.0.1:9999/health >/dev/null 2>&1; then return; fi
    sleep 1
  done
  return 1
}
post(){
  docker exec -i "$auth" sh -ec '
    umask 077
    cat >/tmp/synthetic.json
    wget -Y off -T 5 -qO- --header "Content-Type: application/json" --post-file /tmp/synthetic.json "http://127.0.0.1:9999/$1"
  ' sh "$1" | node -e '
    const r=JSON.parse(require("fs").readFileSync(0));
    if(!r.access_token || !r.user?.id || !r.user.user_metadata.age_declaration.affirmed) process.exit(1);
    console.log(r.user.id)'
}
fixture='{"email":"m10@example.com","password":"Dummy-Only-42!","data":{"age_declaration":{"affirmed":true,"version":"2026-12-03-v1"}}}'
start_auth postgres
original=$(post signup <<<"$fixture")
docker rm -f "$auth" >/dev/null
start_auth recovered
test "$(sql recovered <<< 'select count(*) from auth.users')" = 0
docker exec "$db" pg_dump -U postgres --data-only --strict-names -t auth.users -t auth.identities postgres | sql recovered
test "$(sql recovered <<< 'select count(*) from auth.sessions')" = 0
test "$(sql recovered <<< 'select user_id from auth.identities')" = "$original"
test "$(post 'token?grant_type=password' <<<"$fixture")" = "$original"
echo 'PASS GoTrue: restored identity, password login, UUID and age declaration'

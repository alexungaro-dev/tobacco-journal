#!/usr/bin/env bash
# Real Auth HTTP contract, using disposable containers and synthetic accounts only.
set -euo pipefail
cd "$(dirname "$0")/../.."
db="tj-auth-db-$$"
auth="tj-auth-service-$$"
postgres_image="postgres:17@sha256:0d938e975177bef9f1f61f3f9dbcf2e0aa0a139568f66d3415ed8892eb97f6ac"
auth_image="supabase/gotrue:v2.199.0@sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f"
trap 'docker rm -f "$auth" "$db" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$db" --network none -e POSTGRES_HOST_AUTH_METHOD=trust "$postgres_image" >/dev/null
for ((i=0; i<60; i++)); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
sql() { docker exec -i "$db" psql -X -U postgres -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role supabase_auth_admin login;
create schema auth authorization supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth, public;
SQL
sql < supabase/migrations/20261203120100_signup_age_hook.sql

start_auth() {
  docker run -d --name "$auth" --network "container:$db" \
    -e GOTRUE_API_HOST=127.0.0.1 -e GOTRUE_API_PORT=9999 \
    -e API_EXTERNAL_URL=http://127.0.0.1:9999 -e GOTRUE_SITE_URL=http://127.0.0.1:9999 \
    -e GOTRUE_DB_DRIVER=postgres \
    -e 'GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:5432/postgres?sslmode=disable' \
    -e GOTRUE_JWT_SECRET=local-test-only-not-a-real-secret-0000 \
    -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true \
    -e GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=true \
    -e "GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=$1" \
    -e GOTRUE_HOOK_BEFORE_USER_CREATED_URI=pg-functions://postgres/public/tj_before_user_created \
    "$auth_image" >/dev/null
  for ((i=0; i<30; i++)); do
    if docker exec "$auth" wget -Y off -T 3 -qO- http://127.0.0.1:9999/health >/dev/null 2>&1; then return; fi
    sleep 1
  done
  docker logs --tail 15 "$auth"
  return 1
}

post() {
  docker exec "$auth" wget -Y off -T 5 -SO- --header 'Content-Type: application/json' \
    --post-data "$2" "http://127.0.0.1:9999/$1"
}
signup() {
  post signup "{\"email\":\"$1@example.com\",\"password\":\"Isolated-Test-Only-Password!42\",\"data\":$2}"
}
expect_rejected() {
  local response
  if response=$("$@" 2>&1); then
    echo 'Expected signup to fail' >&2
    return 1
  fi
  if ! [[ "$response" == *'400 Bad Request'* ]]; then
    echo 'Signup failed with an unexpected HTTP status' >&2
    return 1
  fi
}

start_auth false
signup existing '{}' >/dev/null 2>&1
docker rm -f "$auth" >/dev/null
start_auth true
expect_rejected signup missing '{}'
expect_rejected signup false '{"age_declaration":{"affirmed":false,"version":"2026-12-03-v1"}}'
expect_rejected signup malformed '{"age_declaration":{"affirmed":"true","version":"2026-12-03-v1"}}'
expect_rejected signup old '{"age_declaration":{"affirmed":true,"version":"old"}}'
expect_rejected post signup '{}'
signup adult '{"given_name":"Éléonore","family_name":"李","age_declaration":{"affirmed":true,"version":"2026-12-03-v1"}}' >/dev/null 2>&1
post 'token?grant_type=password' '{"email":"existing@example.com","password":"Isolated-Test-Only-Password!42"}' >/dev/null 2>&1
actual=$(sql -Atc "select count(*), count(*) filter (where email = 'adult@example.com' and raw_user_meta_data->>'given_name' = 'Éléonore') from auth.users")
test "$actual" = '2|1'
echo 'PASS: actual Supabase Auth HTTP signup, hook activation, denied inserts and existing-user login'

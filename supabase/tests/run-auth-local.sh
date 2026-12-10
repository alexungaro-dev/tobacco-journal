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

# Exercise JWT verification and the hard-delete transaction against the actual
# local GoTrue schema. The Storage schema below remains a disposable stub.
issue_jwt() {
  post 'token?grant_type=password' "{\"email\":\"$1@example.com\",\"password\":\"Isolated-Test-Only-Password!42\"}" 2>/dev/null |
    node -e 'process.stdin.on("data", chunk => chunks.push(chunk)); const chunks = []; process.stdin.on("end", () => { const {access_token} = JSON.parse(Buffer.concat(chunks)); if (!access_token) process.exit(1); process.stdout.write(access_token); });'
}
auth_user() {
  docker exec "$auth" wget -Y off -T 5 -SO- --header "Authorization: Bearer $1" "http://127.0.0.1:9999/user"
}
expect_unauthorized() {
  local response
  if response=$("$@" 2>&1) || ! [[ "$response" =~ (401\ Unauthorized|403\ Forbidden) ]]; then
    echo 'Expected Auth to reject the request' >&2
    exit 1
  fi
}
existing_jwt=$(issue_jwt existing)
adult_jwt=$(issue_jwt adult)
proof_session=$(post 'token?grant_type=password' '{"email":"adult@example.com","password":"Isolated-Test-Only-Password!42"}' 2>/dev/null)
proof_refresh=$(printf '%s' "$proof_session" | node -pe 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).refresh_token')
refreshed_proof=$(post 'token?grant_type=refresh_token' "{\"refresh_token\":\"$proof_refresh\"}" 2>/dev/null)
printf '%s\n' "$adult_jwt" "$proof_session" "$refreshed_proof" | node --input-type=module -e '
  import assert from "node:assert/strict";
  import { readFileSync } from "node:fs";
  const [mainToken, proofSession, refreshedSession] = readFileSync(0, "utf8").trim().split("\n");
  const claims = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  const main = claims(mainToken);
  const proof = claims(JSON.parse(proofSession).access_token);
  const refreshed = claims(JSON.parse(refreshedSession).access_token);
  assert.equal(main.sub, proof.sub);
  assert.ok(main.session_id && proof.session_id);
  assert.notEqual(main.session_id, proof.session_id);
  const passwordTime = (identity) => identity.amr.find(({ method }) => method === "password").timestamp;
  assert.ok(Math.abs(Date.now() / 1000 - passwordTime(proof)) < 60);
  assert.equal(refreshed.session_id, proof.session_id);
  assert.equal(passwordTime(refreshed), passwordTime(proof));
'
echo 'PASS: actual Auth emits distinct password sessions and refresh preserves the password timestamp'
auth_user "$existing_jwt" >/dev/null 2>&1
auth_user "$adult_jwt" >/dev/null 2>&1
expect_unauthorized auth_user ''
expect_unauthorized auth_user "${adult_jwt%.*}.invalid"
expired_jwt=$(printf '%s' "$adult_jwt" | node --input-type=module -e '
  import { readFileSync } from "node:fs";
  import { createHmac } from "node:crypto";
  const [header, payload] = readFileSync(0, "utf8").split(".");
  const claims = { ...JSON.parse(Buffer.from(payload, "base64url")), exp: 1 };
  const message = header + "." + Buffer.from(JSON.stringify(claims)).toString("base64url");
  process.stdout.write(message + "." + createHmac("sha256", "local-test-only-not-a-real-secret-0000").update(message).digest("base64url"));
')
expect_unauthorized auth_user "$expired_jwt"
echo 'PASS: actual Auth rejects missing, expired and invalid JWTs'

sql <<'SQL'
create role service_role nologin;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
SQL
sed -n '/^create schema storage;/,$p' supabase/tests/local-bootstrap.sql | sql
sql -c 'alter table storage.objects add column owner_id text'
for migration in 20261116160000_supabase_foundation 20261118170000_smoking_journal \
  20261118180000_stock_alerts 20261203120000_profile_names 20261210163000_account_deletion; do
  sql < "supabase/migrations/$migration.sql"
done
sql <<'SQL'
insert into public.profiles(id) select id from auth.users;
insert into public.pipes(user_id,id,brand,model)
  select id,'synthetic','Test','Pipe' from public.profiles;
do $$
declare target uuid;
begin
  select id into strict target from auth.users where email='adult@example.com';
  perform public.tj_begin_account_deletion(target);
  if not public.tj_finish_account_deletion(target) then raise exception 'Deletion incomplete'; end if;
  if exists (select 1 from auth.users where id=target)
     or exists (select 1 from auth.identities where user_id=target)
     or exists (select 1 from auth.sessions where user_id=target)
     or exists (select 1 from auth.refresh_tokens where user_id=target::text)
     or exists (select 1 from public.profiles where id=target)
     or exists (select 1 from public.pipes where user_id=target) then
    raise exception 'Deleted account still has active data';
  end if;
  if not exists (
    select 1 from auth.users u join public.pipes p on p.user_id=u.id where u.email='existing@example.com'
  ) then raise exception 'Other account was affected'; end if;
end $$;
SQL
expect_unauthorized auth_user "$adult_jwt"
auth_user "$existing_jwt" >/dev/null 2>&1
echo 'PASS: actual Auth identity and sessions deleted, second account remains authenticated'

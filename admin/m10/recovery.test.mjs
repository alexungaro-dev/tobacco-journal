import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { encode, encrypt, verify } from "./archive.mjs";
import { run, database, matchPhoto } from "./core.mjs";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const photo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const root = new URL("../../supabase/", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8");

test("disaster recovery sintetico, solo socket privato", async (t) => {
  const dir = mkdtempSync("/tmp/tj-dr-");
  const pg = {
    PGHOST: dir,
    PGUSER: "postgres",
    PGDATABASE: "postgres",
    PGPORT: "5432",
  };
  const ctl = (...args) => run("pg_ctl", ["-D", dir + "/db", "-w", ...args]);
  run("initdb", [
    "-D",
    dir + "/db",
    "-U",
    "postgres",
    "-A",
    "trust",
    "--no-locale",
    "-E",
    "UTF8",
  ]);
  ctl("-l", dir + "/log", "-o", "-c listen_addresses='' -k " + dir, "start");
  t.after(() => {
    ctl("stop");
    rmSync(dir, { recursive: true });
  });
  const sql = (input, db = "postgres") =>
    run("psql", ["-XqAtw", "-v", "ON_ERROR_STOP=1"], input, {
      ...pg,
      PGDATABASE: db,
    })
      .toString()
      .trim();
  sql(
    read("tests/local-bootstrap.sql") +
      `
    create role service_role nologin;
    alter table auth.users add column encrypted_password text, add column raw_user_meta_data jsonb;
    create table auth.identities(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users on delete cascade);
    create table auth.sessions(user_id uuid references auth.users on delete cascade);
    create table auth.refresh_tokens(user_id text);
    alter table storage.objects add column owner_id text, add column metadata jsonb;
    create database recovery template postgres;
  `,
  );
  const migrations = readdirSync(new URL("migrations/", root))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => read("migrations/" + f))
    .join("\n");
  sql(migrations);
  sql(`
    insert into auth.users values ('${A}','synthetic-hash','{"age_declaration":{"affirmed":true,"version":"2026-12-03-v1"}}'), ('${B}',null,'{}');
    insert into auth.identities(user_id) select id from auth.users;
    insert into public.profiles(id) select id from auth.users;
    insert into public.pipes(user_id,id,brand,model) select id,'pipe','sample','demo' from auth.users;
    insert into public.media(user_id,pipe_id,object_path,mime_type,size_bytes)
      values ('${A}','pipe','${A}/a.png','image/png',${photo.length});
    insert into storage.objects(bucket_id,name,owner_id,metadata)
      values ('journal-photos','${A}/a.png','${A}','{"mimetype":"image/png","size":${photo.length}}');
    select public.tj_begin_account_deletion('${B}');
  `);
  const snapshot = database({
    ...pg,
    PGOPTIONS: "-c default_transaction_read_only=on -c row_security=off",
  });
  const backup = (db = snapshot, get = async () => [photo]) =>
    encode("staging", "a".repeat(40), db, get);
  if (process.env.M10_INTERACTIVE === "1") {
    // The test archive lives only in this test's disposable directory.
    const path = dir + "/synthetic.age";
    await encrypt(path, backup());
    for (const action of ["verify", "extract"]) {
      const cli = fileURLToPath(new URL("./backup.mjs", import.meta.url));
      assert.equal(
        spawnSync(process.execPath, [cli, action, path], {
          cwd: dir,
          stdio: "inherit",
        }).status,
        0,
      );
    }
    const extracted =
      dir + "/" + readdirSync(dir).find((n) => n.startsWith("review-"));
    assert.deepEqual(readFileSync(extracted + "/0.bin"), photo);
    assert.ok(
      readFileSync(extracted + "/data.sql", "utf8").includes("synthetic-hash"),
    );
  }
  const key = dir + "/identity";
  run("age-keygen", ["-o", key]);
  const recipient = run("age-keygen", ["-y", key]).toString().trim();
  const file = dir + "/test.age";
  await encrypt(file, backup(), recipient);
  const restored = await verify(file, dir, key);
  const data = readFileSync(restored.dir + "/data.sql", "utf8");
  assert.deepEqual(readFileSync(restored.dir + "/0.bin"), photo);
  const pair = JSON.parse(readFileSync(restored.dir + "/links.ndjson"));
  for (const change of [
    (p) => delete p.object,
    (p) => delete p.media,
    (p) => (p.object.owner_id = B),
    (p) => p.object.metadata.size++,
  ]) {
    const copy = structuredClone(pair);
    change(copy);
    assert.throws(() => matchPhoto(copy, ""), /foto/);
  }
  const drain = async (stream) => {
    for await (const chunk of stream) assert.ok(chunk.length);
  };
  await assert.rejects(drain(backup(snapshot, async () => [])), /troncata/);
  let n = 0;
  await assert.rejects(
    drain(
      backup({
        ...snapshot,
        inventory: () => ({ ...snapshot.inventory(), n: n++ }),
      }),
    ),
    /modificata/,
  );
  sql(migrations, "recovery");
  const local = (q) => sql(q, "recovery");
  local(
    "begin; set local session_replication_role=replica;\n" + data + "\ncommit;",
  );
  assert.equal(
    local(`select count(*) from auth.users u join auth.identities i on i.user_id=u.id
    join public.profiles p on p.id=u.id where u.id='${A}' and encrypted_password='synthetic-hash'
    and raw_user_meta_data #>> '{age_declaration,affirmed}'='true'`),
    "1",
  );
  assert.equal(local("select user_id from tj_private.account_deletions"), B);
  const asUser = (id, q) =>
    local(`set role authenticated; set request.jwt.claim.sub='${id}'; ${q}`);
  for (const id of [A, B])
    assert.equal(asUser(id, "select user_id from public.pipes"), id);
  assert.equal(
    asUser(A, "select object_path from public.media"),
    JSON.parse(readFileSync(restored.dir + "/files.ndjson")).path,
  );
  assert.equal(asUser(B, "select count(*) from public.media"), "0");
  // Simulate Storage registering the upload in the disposable stub only.
  local(`insert into storage.objects(bucket_id,name,owner_id,metadata)
    values ('journal-photos','${A}/a.png','${A}','{}')`);
  assert.equal(asUser(A, "select name from storage.objects"), A + "/a.png");
  assert.equal(asUser(B, "select count(*) from storage.objects"), "0");
  assert.throws(() => asUser(B, "update public.pipes set brand='blocked'"));
  assert.equal(local(`select public.tj_finish_account_deletion('${B}')`), "t");
  assert.equal(local("select id from auth.users"), A);
  assert.equal(local("select user_id from public.pipes"), A);
});

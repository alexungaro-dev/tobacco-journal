import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

export const refs = {
  staging: "vctbkzcfywcumdiugkpj",
  production: "fyeoqprbwhtaqrjlszgf",
};
export const tables = [
  "auth.users",
  "auth.identities",
  "tj_private.account_deletions",
  ..."profiles pipes tobaccos cigars smoking_sessions smoking_session_receipts media"
    .split(" ")
    .map((t) => "public." + t),
];
const query = readFileSync(
  new URL("./inventory.sql", import.meta.url),
  "utf8",
).replace(
  "/* counts */",
  tables
    .map((t) => "select '" + t + "' name,count(*) n from " + t)
    .join(" union all "),
);
export const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export class BackupFailure extends Error {}
export function check(ok, reason = "integrità") {
  if (!ok) throw new BackupFailure(reason);
}
const limit = 64 * 1024 * 1024;

export function run(command, args, input, env = {}, tty = false) {
  const result = spawnSync(command, args, {
    input,
    env: { PATH: process.env.PATH, LC_ALL: "C", ...env },
    maxBuffer: limit * 2,
    stdio: ["pipe", "pipe", tty ? "inherit" : "pipe"],
  });
  check(result.status === 0 && !result.error, command);
  return result.stdout;
}

export function database(env) {
  const dump = (args) =>
    run(
      "pg_dump",
      ["-w", "--encoding=UTF8", "--lock-wait-timeout=10s", ...args],
      undefined,
      env,
    ).toString();
  const inventory = () =>
    JSON.parse(run("psql", ["-XqAtw", "-v", "ON_ERROR_STOP=1"], query, env));
  return () => {
    const info = inventory();
    const schema = dump(["--schema-only", "-n", "public", "-n", "tj_private"]);
    const data = dump([
      "--data-only",
      "--strict-names",
      ...tables.flatMap((t) => ["-t", t]),
    ]);
    check(
      Buffer.byteLength(schema) + Buffer.byteLength(data) < limit / 2,
      "dimensione DB",
    );
    check(
      JSON.stringify(info) === JSON.stringify(inventory()),
      "inventario instabile",
    );
    return { schema, data, info };
  };
}

export function matches(info) {
  check(
    info.bucket?.public === false && info.bucket.id === "journal-photos",
    "bucket",
  );
  check(
    JSON.stringify([...info.tables].sort()) ===
      JSON.stringify(tables.slice(2).sort()),
    "schema inatteso",
  );
  for (const t of tables.filter((t) => t.startsWith("public."))) {
    check(
      info.policies.some(
        (p) => p.schemaname === "public" && "public." + p.tablename === t,
      ),
      "policy assente",
    );
  }
  check(
    info.policies.some((p) => p.policyname === "tj_photo_deletion_fence") &&
      info.triggers.some((t) => t.includes("tj_guard_photo_write")),
    "protezione Storage assente",
  );
  const objects = new Map(info.objects.map((o) => [o.name, o]));
  check(
    objects.size === info.objects.length && objects.size === info.media.length,
    "foto mancanti o orfane",
  );
  let size = 0;
  for (const m of info.media) {
    const path = m.object_path;
    const o = objects.get(path);
    check(
      o &&
        objects.delete(path) &&
        m.bucket_id === info.bucket.id &&
        o.bucket_id === m.bucket_id &&
        path.startsWith(m.user_id + "/") &&
        (!o.owner_id || o.owner_id === m.user_id) &&
        path.split("/").every((s) => s && s !== "." && s !== "..") &&
        Number.isSafeInteger(m.size_bytes) &&
        m.size_bytes > 0 &&
        m.size_bytes <= 3145728 &&
        Number(o.metadata?.size) === m.size_bytes &&
        o.metadata.mimetype === m.mime_type,
      "metadati foto",
    );
    size += m.size_bytes;
  }
  check(size < limit / 2, "dimensione foto");
}

function counts(data) {
  const result = {};
  const lines = data.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const name = /^COPY ([a-z_.]+) \(.*\) FROM stdin;$/.exec(lines[i])?.[1];
    if (!name) continue;
    check(tables.includes(name) && !(name in result), "COPY inatteso");
    const start = ++i;
    while (i < lines.length && lines[i] !== "\\.") i++;
    check(i < lines.length, "COPY troncato");
    result[name] = i - start;
  }
  return result;
}

export function verify(a) {
  const { manifest: m, info, schema, data, photos } = a;
  check(
    m.format === 1 &&
      Object.hasOwn(refs, m.source) &&
      refs[m.source] === m.ref &&
      /^[a-f0-9]{40}$/.test(m.revision) &&
      Number.isFinite(Date.parse(m.utc)),
  );
  matches(info);
  check(
    m.schema === sha(schema) &&
      schema.includes("CREATE POLICY") &&
      schema.includes("ENABLE ROW LEVEL SECURITY") &&
      m.data === sha(data) &&
      m.inventory === sha(JSON.stringify(info)),
  );
  check(
    m.photoCount === photos.length &&
      JSON.stringify(m.records) === JSON.stringify(info.counts),
  );
  const rows = counts(data);
  for (const t of tables) check(rows[t] === info.counts[t], "conteggio " + t);
  check(
    photos.length === info.media.length &&
      m.files.length === photos.length &&
      photos.length === rows["public.media"],
  );
  photos.forEach((value, i) => {
    const bytes = Buffer.from(value, "base64");
    const media = info.media[i];
    check(
      bytes.length === media.size_bytes &&
        m.files[i].path === media.object_path &&
        sha(bytes) === m.files[i].sha256,
      "checksum foto",
    );
  });
  return a;
}

export async function collect(source, revision, snapshot, download) {
  const utc = new Date().toISOString();
  const { info, data, schema } = snapshot();
  matches(info);
  const photos = [],
    files = [];
  for (const m of info.media) {
    const bytes = await download(m);
    check(bytes.length === m.size_bytes, "foto troncata");
    photos.push(bytes.toString("base64"));
    files.push({ path: m.object_path, sha256: sha(bytes) });
  }
  const last = snapshot();
  // pg_dump randomizes the psql guard on each invocation. Preserve it in the actual dump.
  const normalize = (s) => s.replace(/^\\(un)?restrict [a-zA-Z0-9]+$/gm, "");
  check(
    normalize(data) === normalize(last.data) &&
      normalize(schema) === normalize(last.schema) &&
      JSON.stringify(info) === JSON.stringify(last.info),
    "sorgente modificata",
  );
  const manifest = {
    format: 1,
    source,
    ref: refs[source],
    utc,
    revision,
    files,
    photoCount: photos.length,
    records: info.counts,
    inventory: sha(JSON.stringify(info)),
    schema: sha(schema),
    data: sha(data),
  };
  const archive = verify({ manifest, info, schema, data, photos });
  check(
    Buffer.byteLength(JSON.stringify(archive)) < limit,
    "archivio oltre 64 MiB",
  );
  return archive;
}

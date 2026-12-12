import { createHash, randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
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

export function run(command, args, input, env = {}, tty = false) {
  const result = spawnSync(command, args, {
    input,
    maxBuffer: 16 * 1024 * 1024,
    env: { PATH: process.env.PATH, LC_ALL: "C", ...env },

    stdio: ["pipe", "pipe", tty ? "inherit" : "pipe"],
  });
  check(result.status === 0 && !result.error, command);
  return result.stdout;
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
}

export function matchPhoto({ media: m, object: o }, previous) {
  check(o && m, "foto mancanti o orfane");
  const path = m.object_path;
  check(
    o.name === path &&
      Buffer.compare(Buffer.from(previous), Buffer.from(path)) < 0 &&
      m.bucket_id === "journal-photos" &&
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
  return path;
}

// Wait for both EOF and exit status. Never forward database diagnostics.
export function child(command, args, env = {}, writing = false, tty = false) {
  const proc = spawn(command, args, {
    env: { PATH: process.env.PATH, LC_ALL: "C", ...env },
    stdio: [
      writing ? "pipe" : "ignore",
      writing ? "ignore" : "pipe",
      tty ? "inherit" : "ignore",
    ],
  });
  const done = new Promise((resolve) => {
    proc.on("error", () => resolve(false));
    proc.on("close", (status) => resolve(status === 0));
  });
  return { proc, done };
}

export async function* output(command, args, env, tty) {
  const { proc, done } = child(command, args, env, false, tty);
  try {
    yield* proc.stdout;
    check(await done, command);
  } finally {
    if (proc.exitCode === null) proc.kill();
    await done;
  }
}

// FETCH_COUNT keeps libpq from materializing all Storage rows. The full join
// exposes missing objects as well as objects with no corresponding media row.
const pairs = `select json_build_object('media',m,'object',o)
 from public.media m full join
 (select * from storage.objects where bucket_id='journal-photos') o
 on m.object_path=o.name
 order by coalesce(m.object_path,o.name) collate "C";`;

export function database(env) {
  const guards = [
    randomBytes(32).toString("hex"),
    randomBytes(32).toString("hex"),
  ];
  const dump = (i, args) =>
    output(
      "pg_dump",
      [
        "-w",
        "--encoding=UTF8",
        "--lock-wait-timeout=10s",
        "--restrict-key=" + guards[i],
        ...args,
      ],
      env,
    );
  const psql = ["-XqAtw", "-v", "ON_ERROR_STOP=1"];
  return {
    inventory: () => JSON.parse(run("psql", psql, query, env)),
    schema: () =>
      dump(0, ["--schema-only", "-n", "public", "-n", "tj_private"]),
    data: () =>
      dump(1, [
        "--data-only",
        "--strict-names",
        ...tables.flatMap((t) => ["-t", t]),
      ]),
    pairs: async function* () {
      const chunks = output(
        "psql",
        [...psql, "-v", "FETCH_COUNT=64", "-c", pairs],
        env,
      );
      let pieces = [],
        length = 0;
      for await (const chunk of chunks) {
        let start = 0;
        while (start < chunk.length) {
          const end = chunk.indexOf(10, start);
          const piece = chunk.subarray(start, end === -1 ? chunk.length : end);
          pieces.push(piece);
          length += piece.length;
          check(length <= 16 * 1024 * 1024, "metadati foto");
          if (end === -1) break;
          yield JSON.parse(Buffer.concat(pieces, length));
          pieces = [];
          length = 0;
          start = end + 1;
        }
      }
      check(!length, "inventario troncato");
    },
  };
}

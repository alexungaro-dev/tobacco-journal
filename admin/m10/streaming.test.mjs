import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  statSync,
  readdirSync,
  truncateSync,
  openSync,
  closeSync,
  writeSync,
  readSync,
} from "node:fs";
import { join } from "node:path";
import { tables, run, sha } from "./core.mjs";
import { encode, encrypt, verify, checksum } from "./archive.mjs";

const MiB = 1024 ** 2;
const owner = "11111111-1111-4111-8111-111111111111";
const bucket_id = "journal-photos";
const block = Buffer.alloc(MiB, 0x71);
const bytes = (s) => Buffer.from(s);
function synthetic(sqlMiB, photos) {
  const counts = Object.fromEntries(
    tables.map((t) => [
      t,
      t === "public.media" ? photos : t === "public.pipes" ? 1 : 0,
    ]),
  );
  const db = {
    inventory: () => ({
      bucket: { id: bucket_id, public: false },
      tables: tables.slice(2),
      counts,
      triggers: ["tj_guard_photo_write"],
      policies: [
        { policyname: "tj_photo_deletion_fence" },
        ...tables
          .slice(3)
          .map((t) => ({ schemaname: "public", tablename: t.slice(7) })),
      ],
    }),
    schema: () => [
      bytes("CREATE POL"),
      bytes("ICY test; ENABLE ROW LEVEL SECURITY;"),
    ],
    data: async function* () {
      for (const t of tables) {
        yield bytes("CO");
        yield bytes("PY " + t + " (example) FROM stdin;\n");
        if (t === "public.pipes") {
          for (let j = 0; j < sqlMiB; j++) yield block;
          yield bytes("\n");
        } else for (let i = 0; i < counts[t]; i++) yield bytes(i + "\n");
        yield bytes("\\");
        yield bytes(".\n");
      }
    },
    pairs: async function* () {
      for (let i = 0; i < photos; i++) {
        const name = owner + "/" + String(i).padStart(6, "0") + ".png";
        yield {
          media: {
            bucket_id,
            user_id: owner,
            object_path: name,
            size_bytes: 3 * MiB,
            mime_type: "image/png",
          },
          object: {
            bucket_id,
            name,
            owner_id: owner,
            metadata: { size: 3 * MiB, mimetype: "image/png" },
          },
        };
      }
    },
  };
  return encode("staging", "a".repeat(40), db, async () => [
    block,
    block,
    block,
  ]);
}

function fixture(t) {
  const dir = mkdtempSync("/tmp/tj-stream-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const key = join(dir, "key"),
    file = join(dir, "backup.age");
  run("age-keygen", ["-o", key]);
  return {
    dir,
    key,
    file,
    recipient: run("age-keygen", ["-y", key]).toString().trim(),
  };
}

test("stream SQL e foto oltre i limiti v1, verifica ed estrazione", async (t) => {
  const { dir, key, file, recipient } = fixture(t);
  const full = process.env.M10_FULL === "1";
  const sqlMiB = full ? 512 : 40,
    photos = full ? 342 : 13;
  await encrypt(file, synthetic(sqlMiB, photos), recipient);
  const size = statSync(file).size;
  assert.ok(
    size > (sqlMiB + 3 * photos) * MiB &&
      size < (sqlMiB + 3 * photos + 2) * MiB,
  );
  const { manifest } = await verify(file, undefined, key);
  assert.equal(manifest.photoCount, photos);
  const result = await verify(file, dir, key);
  assert.deepEqual(result.manifest, manifest);
  assert.ok(statSync(join(result.dir, "data.sql")).size > sqlMiB * MiB);
  assert.equal(
    await checksum(join(result.dir, photos - 1 + ".bin")),
    sha(Buffer.concat([block, block, block])),
  );
  console.log({
    size,
    sqlMiB,
    photoMiB: 3 * photos,
    maxRSSKiB: process.resourceUsage().maxRSS,
  });
});

test("rifiuta troncamento e alterazione age senza estrazioni residue", async (t) => {
  const { dir, key, file, recipient } = fixture(t);
  await encrypt(file, synthetic(1, 1), recipient);
  const fd = openSync(file, "r+"),
    b = Buffer.alloc(1);
  try {
    readSync(fd, b, 0, 1, MiB);
    b[0] ^= 1;
    writeSync(fd, b, 0, 1, MiB);
    await assert.rejects(verify(file, dir, key));
    b[0] ^= 1;
    writeSync(fd, b, 0, 1, MiB);
  } finally {
    closeSync(fd);
  }
  truncateSync(file, statSync(file).size - 1);
  await assert.rejects(verify(file, dir, key));
  assert.deepEqual(readdirSync(dir).sort(), ["backup.age", "key"]);
});

test("age valido con manifest assente, checksum errato o dati finali extra", async (t) => {
  const { dir, key, recipient } = fixture(t);
  for (const mode of ["missing", "photo", "extra", "sql"]) {
    async function* bad() {
      let type;
      for await (const b of synthetic(1, 1)) {
        if (!type) {
          type = String.fromCharCode(b[0]);
          if (mode === "missing" && type === "M") return;
          yield b;
        } else {
          if (
            (mode === "photo" && type === "B") ||
            (mode === "sql" && type === "D" && b.length === MiB)
          ) {
            const changed = Buffer.from(b);
            changed[0] ^= 1;
            yield changed;
          } else yield b;
          type = null;
        }
      }
      if (mode === "extra") yield bytes("!");
    }
    const path = join(dir, mode + ".age");
    await encrypt(path, bad(), recipient);
    await assert.rejects(verify(path, dir, key), /manifest|checksum|troncato/);
    assert.ok(
      !readdirSync(dir).some(
        (n) => n.startsWith("review-") || n.startsWith(".partial-"),
      ),
    );
  }
});

test("interruzione del produttore e inventario senza fotografie", async (t) => {
  const { dir, key, file, recipient } = fixture(t);
  async function* interrupted() {
    for await (const b of synthetic(1, 1)) {
      if (b.length === MiB) throw new Error("interruzione simulata");
      yield b;
    }
  }
  await assert.rejects(
    encrypt(file, interrupted(), recipient),
    /interruzione simulata/,
  );
  const empty = join(dir, "empty.age");
  await encrypt(empty, synthetic(1, 0), recipient);
  const result = await verify(empty, dir, key);
  assert.equal(result.manifest.photoCount, 0);
  assert.equal(statSync(join(result.dir, "files.ndjson")).size, 0);
});

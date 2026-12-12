import { createHash } from "node:crypto";
import {
  createReadStream,
  openSync,
  closeSync,
  writeSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import {
  child,
  output,
  check,
  refs,
  tables,
  matches,
  matchPhoto,
} from "./core.mjs";

const hash = () => createHash("sha256");
const json = (x) => Buffer.from(JSON.stringify(x));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export async function checksum(file) {
  const h = hash();
  for await (const b of createReadStream(file)) h.update(b);
  return h.digest("hex");
}

// COPY escapes embedded newlines. Retain only a bounded prefix even for huge rows.
class CopyCounter {
  rows = {};
  prefix = "";
  add(buf) {
    let start = 0;
    while (start < buf.length) {
      const end = buf.indexOf(10, start);
      const stop = end < 0 ? buf.length : end;
      this.prefix += buf.toString(
        "latin1",
        start,
        Math.min(stop, start + 4096 - this.prefix.length),
      );
      if (end < 0) break;
      if (this.table) {
        if (this.prefix === "\\.") this.table = null;
        else this.rows[this.table]++;
      } else {
        const name = /^COPY ([a-z_.]+) \(.*\) FROM stdin;$/.exec(
          this.prefix,
        )?.[1];
        if (name) {
          check(
            tables.includes(name) && !Object.hasOwn(this.rows, name),
            "COPY inatteso",
          );
          this.table = name;
          this.rows[name] = 0;
        }
      }
      this.prefix = "";
      start = end + 1;
    }
  }
  finish(counts) {
    check(!this.table && !this.prefix, "COPY troncato");
    for (const t of tables) check(this.rows[t] === counts[t], "conteggio " + t);
  }
}

// Each authenticated age stream contains ordered frames: ASCII type + uint32 BE
// byte length + payload. Only the terminal manifest can complete a stream.
const maxFrame = 16 * 1024 * 1024;
function* frame(type, bytes) {
  check(bytes.length > 0 && bytes.length <= maxFrame, "dimensione frame");
  const header = Buffer.alloc(5);
  header[0] = type.charCodeAt(0);
  header.writeUInt32BE(bytes.length, 1);
  yield header;
  yield bytes;
}
async function* frames(stream) {
  let target = Buffer.alloc(5),
    pos = 0,
    type;
  for await (const buf of stream) {
    let offset = 0;
    while (offset < buf.length) {
      const n = buf.copy(target, pos, offset);
      offset += n;
      pos += n;
      if (pos !== target.length) continue;
      if (type === undefined) {
        type = String.fromCharCode(target[0]);
        const length = target.readUInt32BE(1);
        check(length > 0 && length <= maxFrame, "formato v2 richiesto");
        target = Buffer.allocUnsafe(length);
      } else {
        yield [type, target];
        type = undefined;
        target = Buffer.alloc(5);
      }
      pos = 0;
    }
  }
  check(!pos && type === undefined, "frame troncato");
}

async function redump(stream) {
  const h = hash();
  for await (const b of stream) h.update(b);
  return h.digest("hex");
}

export async function* encode(source, revision, db, download) {
  const utc = new Date().toISOString();
  const info = db.inventory();
  matches(info);
  yield* frame("I", json(info));
  const manifest = {
    format: 2,
    source,
    ref: refs[source],
    revision,
    utc,
    records: info.counts,
    inventory: hash().update(json(info)).digest("hex"),
  };
  const counter = new CopyCounter();
  for (const name of ["schema", "data"]) {
    const h = hash();
    for await (const b of db[name]()) {
      h.update(b);
      if (name === "data") counter.add(b);
      yield* frame(name === "data" ? "D" : "S", b);
    }
    manifest[name] = h.digest("hex");
  }
  counter.finish(info.counts);
  const links = hash(),
    index = hash();
  let previous = "",
    count = 0;
  for await (const pair of db.pairs()) {
    previous = matchPhoto(pair, previous);
    const metadata = json(pair);
    links.update(metadata).update("\n");
    yield* frame("P", metadata);
    let size = 0;
    const h = hash();
    for await (const b of await download(pair.media)) {
      size += b.length;
      check(size <= pair.media.size_bytes, "foto oltre limite");
      h.update(b);
      yield* frame("B", b);
    }
    check(size === pair.media.size_bytes, "foto troncata");
    const entry = json({
      index: count++,
      path: previous,
      size,
      sha256: h.digest("hex"),
    });
    index.update(entry).update("\n");
    yield* frame("F", entry);
  }
  check(count === info.counts["public.media"], "numero foto");
  manifest.photoCount = count;
  manifest.files = index.digest("hex");
  manifest.links = links.digest("hex");
  const last = hash();
  for await (const pair of db.pairs()) last.update(json(pair)).update("\n");
  check(
    last.digest("hex") === manifest.links &&
      (await redump(db.schema())) === manifest.schema &&
      (await redump(db.data())) === manifest.data &&
      equal(info, db.inventory()),
    "sorgente modificata",
  );
  yield* frame("M", json(manifest));
}

// Only locally generated numeric filenames are used, never a path from Storage.
async function parse(stream, dir) {
  const handles = new Map();
  function save(name, bytes, close = false) {
    if (!dir) return;
    if (!handles.has(name))
      handles.set(name, openSync(join(dir, name), "wx", 0o600));
    const fd = handles.get(name);
    for (let i = 0; i < bytes.length;) {
      const n = writeSync(fd, bytes, i, bytes.length - i);
      check(n > 0, "scrittura");
      i += n;
    }
    if (close) {
      handles.delete(name);
      closeSync(fd);
    }
  }
  const schema = hash(),
    data = hash(),
    links = hash(),
    index = hash(),
    counter = new CopyCounter();
  let info,
    inventory,
    manifest,
    pair,
    photo,
    size,
    previous = "",
    count = 0,
    state = "start",
    tail = "",
    policy = false,
    rls = false;
  try {
    for await (const [type, b] of frames(stream)) {
      check(!manifest, "dati dopo manifest");
      if (type === "I" && state === "start") {
        info = JSON.parse(b);
        matches(info);
        inventory = hash().update(b).digest("hex");
        save("inventory.json", b, true);
        save("files.ndjson", Buffer.alloc(0));
        save("links.ndjson", Buffer.alloc(0));
        state = "inventory";
      } else if (type === "S" && ["inventory", "schema"].includes(state)) {
        const text = tail + b.toString("latin1");
        policy ||= text.includes("CREATE POLICY");
        rls ||= text.includes("ENABLE ROW LEVEL SECURITY");
        tail = text.slice(-32);
        schema.update(b);
        save("schema.sql", b);
        state = "schema";
      } else if (type === "D" && ["schema", "data"].includes(state)) {
        data.update(b);
        counter.add(b);
        save("data.sql", b);
        state = "data";
      } else if (type === "P" && ["data", "files"].includes(state)) {
        pair = JSON.parse(b);
        previous = matchPhoto(pair, previous);
        links.update(b).update("\n");
        save("links.ndjson", b);
        save("links.ndjson", Buffer.from("\n"));
        size = 0;
        photo = hash();
        state = "photo";
      } else if (type === "B" && state === "photo") {
        size += b.length;
        check(size <= pair.media.size_bytes, "dimensione foto");
        photo.update(b);
        save(count + ".bin", b);
      } else if (type === "F" && state === "photo") {
        check(
          size === pair.media.size_bytes &&
            equal(JSON.parse(b), {
              index: count,
              path: previous,
              size,
              sha256: photo.digest("hex"),
            }),
          "checksum foto",
        );
        save(count + ".bin", Buffer.alloc(0), true);
        index.update(b).update("\n");
        save("files.ndjson", b);
        save("files.ndjson", Buffer.from("\n"));
        count++;
        state = "files";
      } else if (type === "M" && ["data", "files"].includes(state)) {
        counter.finish(info.counts);
        const m = JSON.parse(b);
        check(
          policy &&
            rls &&
            m.format === 2 &&
            Object.hasOwn(refs, m.source) &&
            refs[m.source] === m.ref &&
            /^[a-f0-9]{40}$/.test(m.revision) &&
            Number.isFinite(Date.parse(m.utc)) &&
            m.inventory === inventory &&
            m.schema === schema.digest("hex") &&
            m.data === data.digest("hex") &&
            equal(m.records, info.counts) &&
            m.photoCount === count &&
            count === info.counts["public.media"] &&
            m.links === links.digest("hex") &&
            m.files === index.digest("hex"),
          "manifest",
        );
        save("manifest.json", b, true);
        manifest = m;
      } else check(false, "sequenza archivio");
    }
    check(manifest, "manifest mancante");
    return manifest;
  } finally {
    for (const fd of handles.values()) closeSync(fd);
  }
}

export async function encrypt(file, stream, recipient) {
  const { proc, done } = child(
    "age",
    [...(recipient ? ["-r", recipient] : ["-p"]), "-o", file],
    {},
    true,
    !recipient,
  );
  try {
    await pipeline(stream, proc.stdin);
    check(await done, "age");
  } finally {
    if (proc.exitCode === null) proc.kill();
    await done;
  }
}
export async function verify(file, base, identity) {
  const partial = base && mkdtempSync(join(base, ".partial-"));
  const cleanup = () => {
    if (partial) rmSync(partial, { recursive: true, force: true });
  };
  const interrupt = () => {
    cleanup();
    process.exit(1);
  };
  const signals = ["SIGHUP", "SIGINT", "SIGTERM"];
  if (partial) for (const signal of signals) process.once(signal, interrupt);
  try {
    const manifest = await parse(
      output(
        "age",
        ["-d", ...(identity ? ["-i", identity] : []), file],
        {},
        !identity,
      ),
      partial,
    );
    if (!partial) return { manifest };
    const dir = mkdtempSync(join(base, "review-"));
    renameSync(partial, dir);
    return { manifest, dir };
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
    cleanup();
  }
}

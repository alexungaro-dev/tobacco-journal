import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  mkdirSync,
  realpathSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  linkSync,
  statSync,
} from "node:fs";
import {
  BackupFailure,
  refs,
  run,
  check,
  database,
  collect,
  verify,
  sha,
} from "./core.mjs";

process.umask(0o077);
const repo = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));
const outside = (path) =>
  check(
    path !== repo && !path.startsWith(repo + "/"),
    "percorso nel repository",
  );
function prompt(label) {
  console.error(label);
  const input = run("/bin/bash", [
    "--noprofile",
    "--norc",
    "-c",
    'IFS= read -rs answer </dev/tty || exit 1; printf "%s" "$answer"',
  ]).toString();
  check(input && !/[\r\n]/.test(input), "input");
  return input;
}
function decrypt(file) {
  check(statSync(file).size < 70 * 1024 * 1024);
  return verify(JSON.parse(run("age", ["-d", file], undefined, {}, true)));
}
function report(a, file) {
  console.log(
    a.manifest.utc,
    a.manifest.source,
    a.manifest.revision,
    a.info.counts,
    "foto",
    a.photos.length,
    "SHA256 age",
    sha(readFileSync(file)),
  );
}
async function main(args) {
  check(
    !process.env.NODE_DEBUG &&
      !process.env.NODE_DEBUG_NATIVE &&
      !process.env.SSLKEYLOGFILE &&
      process.env.NODE_TLS_REJECT_UNAUTHORIZED !== "0",
    "debug o TLS non sicuro",
  );
  check(process.stdin.isTTY && process.stderr.isTTY, "Terminale richiesto");
  if (args.length === 2 && ["verify", "extract"].includes(args[0])) {
    const file = realpathSync(args[1]);
    outside(file);
    const a = decrypt(file);
    if (args[0] === "extract") {
      const base = realpathSync(process.cwd());
      outside(base);
      check(
        prompt(
          "Estrazione in chiaro nella directory corrente. Digitare ESTRAGGO",
        ) === "ESTRAGGO",
      );
      const dir = mkdtempSync(join(base, "review-"));
      try {
        const save = (name, bytes) =>
          writeFileSync(join(dir, name), bytes, { flag: "wx" });
        save("schema.sql", a.schema);
        save("data.sql", a.data);
        save("inventory.json", JSON.stringify(a.info));
        save("manifest.json", JSON.stringify(a.manifest));
        a.photos.forEach((v, i) => save(i + ".bin", Buffer.from(v, "base64")));
        console.log(dir);
      } catch (e) {
        rmSync(dir, { recursive: true });
        throw e;
      }
    }
    return report(a, file);
  }
  check(
    !args.length || (args.length === 1 && args[0] === "--production"),
    "parametri",
  );
  const source = args.length ? "production" : "staging",
    ref = refs[source];
  console.error(source, ref);
  if (args.length)
    check(
      prompt("Digitare PRODUZIONE " + ref) === "PRODUZIONE " + ref,
      "conferma",
    );
  const git = (...args) =>
    run("git", ["-C", repo, ...args])
      .toString()
      .trim();
  const revision = git("rev-parse", "HEAD");
  check(!git("status", "--porcelain"), "checkout modificato");
  run("age", ["--version"]);
  const dir = resolve(realpathSync(homedir()), "Tobacodex-Backups");
  outside(dir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = lstatSync(dir);
  check(
    st.isDirectory() &&
      st.uid === process.getuid() &&
      !(st.mode & 0o077) &&
      realpathSync(dir) === dir,
    "directory privata",
  );
  const temp = mkdtempSync(join(dir, ".partial-"));
  const cleanup = () => rmSync(temp, { recursive: true, force: true });
  const interrupt = () => {
    cleanup();
    process.exit(1);
  };
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const signal of signals) process.once(signal, interrupt);
  try {
    const host = "db." + ref + ".supabase.co";
    const pass = join(temp, "pgpass");
    const ca = realpathSync(
      prompt("Percorso assoluto certificato CA Supabase (.crt)"),
    );
    const key = prompt(
      "Chiave server Storage (sb_secret_ oppure service_role legacy)",
    );
    const legacy = !key.startsWith("sb_secret_");
    if (legacy) {
      const claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url"));
      check(claims.role === "service_role" && claims.ref === ref, "chiave");
    }
    const password = prompt("Password database postgres");
    writeFileSync(
      pass,
      host +
        ":5432:postgres:postgres:" +
        password.replace(/[:\\]/g, "\\$&") +
        "\n",
      { flag: "wx", mode: 0o600 },
    );
    const snapshot = database({
      PGHOST: host,
      PGPORT: "5432",
      PGDATABASE: "postgres",
      PGUSER: "postgres",
      PGPASSFILE: pass,
      PGSSLMODE: "verify-full",
      PGSSLROOTCERT: ca,
      PGCONNECT_TIMEOUT: "12",
      PGOPTIONS:
        "-c default_transaction_read_only=on -c statement_timeout=60000 -c row_security=off",
    });
    const a = await collect(source, revision, snapshot, async (m) => {
      const path = m.object_path.split("/").map(encodeURIComponent).join("/");
      const res = await fetch(
        "https://" +
          ref +
          ".supabase.co/storage/v1/object/authenticated/journal-photos/" +
          path,
        {
          headers: {
            apikey: key,
            ...(legacy ? { Authorization: "Bearer " + key } : {}),
          },
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        },
      );
      check(
        res.status === 200 &&
          res.headers.get("content-type")?.split(";")[0] === m.mime_type,
        "GET foto",
      );
      const chunks = [];
      let n = 0;
      for await (const chunk of res.body) {
        n += chunk.length;
        check(n <= m.size_bytes, "foto oltre limite");
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    });
    rmSync(pass);
    const partial = join(temp, "archive.age");
    console.error(
      "Scegli una passphrase age robusta e conservala separatamente. Ripetila per la verifica.",
    );
    run("age", ["-p", "-o", partial], JSON.stringify(a), {}, true);
    check(JSON.stringify(decrypt(partial)) === JSON.stringify(a));
    const file = join(
      dir,
      source + "-" + a.manifest.utc.replaceAll(":", "-") + ".v1.age",
    );
    linkSync(partial, file);
    console.log("Verificato", file);
    report(a, file);
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
    cleanup();
  }
}
main(process.argv.slice(2)).catch((e) => {
  console.error(
    "Operazione interrotta.",
    e instanceof BackupFailure
      ? e.message
      : "Verifica input, rete e prerequisiti.",
  );
  process.exitCode = 1;
});

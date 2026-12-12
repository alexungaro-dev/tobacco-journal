import { encode, encrypt, verify, checksum } from "./archive.mjs";
import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  mkdirSync,
  realpathSync,
  lstatSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  linkSync,
} from "node:fs";
import { BackupFailure, refs, run, check, database } from "./core.mjs";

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
async function report(m, file) {
  console.log(
    m.utc,
    m.source,
    m.revision,
    m.records,
    "foto",
    m.photoCount,
    "SHA256 age",
    await checksum(file),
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
    let base;
    if (args[0] === "extract") {
      base = realpathSync(process.cwd());
      outside(base);
      check(
        prompt(
          "Estrazione in chiaro nella directory corrente. Digitare ESTRAGGO",
        ) === "ESTRAGGO",
      );
    }
    const { manifest, dir } = await verify(file, base);
    if (dir) console.log(dir);
    return report(manifest, file);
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
        "-c default_transaction_read_only=on -c statement_timeout=1800000 -c row_security=off",
    });
    const stream = encode(source, revision, snapshot, async (m) => {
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
      return res.body;
    });
    const partial = join(temp, "archive.age");
    console.error(
      "Scegli una passphrase age robusta e conservala separatamente. Ripetila per la verifica.",
    );
    await encrypt(partial, stream);
    rmSync(pass);
    const { manifest } = await verify(partial);
    check(manifest.source === source && manifest.revision === revision);
    const file = join(
      dir,
      source + "-" + manifest.utc.replaceAll(":", "-") + ".v2.age",
    );
    linkSync(partial, file);
    console.log("Verificato", file);
    await report(manifest, file);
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

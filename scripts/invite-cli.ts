import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { invite } from "./invite";
import { bindings, parseArgs } from "./invite-keys";

async function main(stagingOnly: boolean) {
  const args = process.argv.slice(2);
  const mode = parseArgs(args, stagingOnly);
  if (!mode ||
      process.platform !== "darwin" || !process.stdin.isTTY || !process.stdout.isTTY ||
      process.env.NODE_DEBUG || process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error();
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 });
  try {
    const failure = await invite({
      args,
      keys: bindings(join(homedir(), "Library", "Application Support", "Tobacodex", "invites")),
      ask: (prompt) => terminal.question(prompt),
      secret: (target) => execFileSync("/usr/bin/osascript", [
        "-e", `text returned of (display dialog "Secret key Supabase di ${target}" default answer "" with hidden answer with title "Tobacodex — ${mode.bind ? "Associazione locale" : "Invio reale"}")`,
      ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(),
      transport: fetch,
    });
    if (failure) {
      console.error(failure);
      process.exitCode = 1;
    } else {
      console.log(mode.bind ? "Impronta associata localmente. Nessun invio."
        : "Invito accettato da Supabase. Verifica Users e la ricezione dell’email.");
    }
  } finally {
    terminal.close();
  }
}

export function start(stagingOnly: boolean) {
  main(stagingOnly).catch(() => {
    console.error("Operazione interrotta. Verifica Terminale macOS, argomenti e impronte locali.");
    process.exitCode = 1;
  });
}

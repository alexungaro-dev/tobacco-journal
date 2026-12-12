import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { invite } from "./invite";


async function main() {
  if (process.platform !== "darwin" || !process.stdin.isTTY || !process.stdout.isTTY ||
      process.argv.length !== 2 || process.env.NODE_DEBUG || process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error();
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 });
  try {
    const failure = await invite({
      ask: (prompt) => terminal.question(prompt),
      secret: () => execFileSync("/usr/bin/osascript", [
        "-e", 'text returned of (display dialog "Secret key Supabase di STAGING" default answer "" with hidden answer with title "Tobacodex")',
      ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(),
      transport: fetch,
    });
    if (failure) {
      console.error(failure);
      process.exitCode = 1;
    } else {
      console.log("Invito accettato da Supabase. Verifica Users e la ricezione dell’email.");
    }
  } finally {
    terminal.close();
  }
}

main().catch(() => {
  console.error("Operazione interrotta. Usa Terminale su macOS senza argomenti o debug.");
  process.exitCode = 1;
});

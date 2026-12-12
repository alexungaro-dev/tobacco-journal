import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const projects = {
  staging: "vctbkzcfywcumdiugkpj",
  production: "fyeoqprbwhtaqrjlszgf",
} as const;
type Environment = keyof typeof projects;

export function parseArgs(args: string[], stagingOnly = false) {
  const production = args[0] === "--production";
  if (production && stagingOnly) return null;
  const environment: Environment = production ? "production" : "staging";
  const rest = production ? args.slice(1) : args;
  if (rest.length && (rest.length !== 1 || rest[0] !== "--bind")) return null;
  return { environment, bind: rest.length === 1 };
}

export function fingerprint(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

export function bindings(directory: string) {
  const path = (env: Environment) => join(directory, projects[env] + ".sha256");
  function read(env: Environment) {
    try {
      const record = readFileSync(path(env), "utf8");
      const prefix = projects[env] + ":";
      if (!record.startsWith(prefix)) throw new Error("Progetto non corrispondente");
      const digest = record.slice(prefix.length);
      if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error("Impronta non valida");
      return digest;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  function other(env: Environment) {
    return read(env === "production" ? "staging" : "production");
  }
  return {
    bind(env: Environment, digest: string) {
      if (read(env) || other(env) === digest || !/^[a-f0-9]{64}$/.test(digest)) return false;
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      writeFileSync(path(env), projects[env] + ":" + digest, { flag: "wx", mode: 0o600 });
      return true;
    },
    matches(env: Environment, digest: string) {
      return read(env) === digest && other(env) !== digest;
    },
  };
}

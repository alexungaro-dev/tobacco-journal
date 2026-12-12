import { copyFileSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bindings, fingerprint, parseArgs } from "../scripts/invite-keys";
import test from "node:test";
import assert from "node:assert/strict";
import { invite } from "../scripts/invite";

const ref = "vctbkzcfywcumdiugkpj";
const answers = ["test@example.org", "CONFERMO 18+", "INVIA " + ref];
const key = "sb_secret_fake_local_only";
const stagingKeys = { bind: () => false, matches: (env: string, digest: string) => env === "staging" && digest === fingerprint(key) };

function run(transport: typeof fetch, inputs = answers) {
  const queue = [...inputs];
  return invite({ keys: stagingKeys, ask: async () => queue.shift() ?? "", secret: () => key, transport });
}

test("SDK posts exactly one staging invitation with the hook declaration", async () => {
  const calls: [string, RequestInit | undefined][] = [];
  const result = await run(async (url, options) => {
    calls.push([String(url), options]);
    return Response.json({ id: "fake-user" });
  });
  assert.equal(result, null);
  assert.equal(calls.length, 1);
  const [url, options] = calls[0];
  assert.equal(url, "https://" + ref + ".supabase.co/auth/v1/invite");
  assert.equal(options?.method, "POST");
  assert.equal(options?.redirect, "error");
  assert.equal(new Headers(options?.headers).get("apikey"), key);
  assert.deepEqual(JSON.parse(String(options?.body)), {
    email: answers[0],
    data: { age_declaration: { affirmed: true, version: "2026-12-03-v1" } },
  });
});

test("invalid email, missing declaration or incorrect project stop before credentials", async () => {
  for (const inputs of [["invalid"], [answers[0], "sì"], [...answers.slice(0, 2), "INVIA production"], answers.slice(0, 2)]) {
    const queue = [...inputs];
    assert.ok(await invite({
      keys: stagingKeys,
      ask: async () => queue.shift() ?? "",
      secret: () => assert.fail("unexpected key prompt"),
      transport: async () => assert.fail("unexpected request"),
    }));
  }
});

test("API and transport errors never reach the operator verbatim", async () => {
  for (const status of [400, 401, 403, 422, 429, 500, 0]) {
    const result = await run(async () => {
      if (!status) throw new Error(key);
      return Response.json({ message: key }, { status });
    });
    assert.ok(result && !result.includes(key));
  }
});

const prod = "fyeoqprbwhtaqrjlszgf";
const prodKey = "sb_secret_fake_production";
const productionAnswers = ["CONFERMO PRODUZIONE", answers[0], answers[1], "INVIA " + prod, answers[0]];

test("production requires exact environment, declaration, project and repeated email before secrets", async () => {
  for (const [index, wrong] of ["", "invalid", "no", "INVIA " + ref, "wrong@example.org"].entries()) {
    const queue = [...productionAnswers];
    queue[index] = wrong;
    assert.ok(await invite({
      args: ["--production"], keys: stagingKeys, ask: async () => queue.shift() ?? "",
      secret: () => assert.fail("unexpected key prompt"),
      transport: async () => assert.fail("unexpected request"),
    }));
  }
});

test("unknown, duplicate or reordered arguments fail closed", async () => {
  assert.equal(parseArgs(["--production"], true), null);
  assert.equal(parseArgs(["--production", "--bind"], true), null);
  for (const args of [["--prod"], ["--production", "--production"], ["--bind", "--production"], ["--production", key]]) {
    const result = await invite({
      args, keys: stagingKeys, ask: async () => assert.fail("unexpected prompt"),
      secret: () => assert.fail("unexpected key prompt"),
      transport: async () => assert.fail("unexpected request"),
    });
    assert.ok(result && !result.includes(key));
  }
});

test("local binding is offline, exclusive and rejects crossed keys before network access", async t => {
  const dir = mkdtempSync(join(tmpdir(), "tj-invite-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const keys = bindings(dir);
  const sent: string[] = [];
  const simulate = (args: string[], input: string[], value: string) => {
    const queue = [...input];
    return invite({
      args, keys, ask: async () => queue.shift() ?? "",
      secret: target => {
        assert.ok(target.includes(args[0] === "--production" ? prod : ref));
        return value;
      },
      transport: async (url, options) => {
        sent.push(String(url));
        assert.equal(new Headers(options?.headers).get("apikey"), prodKey);
        assert.equal(options?.redirect, "error");
        return Response.json({ id: "fake" });
      },
    });
  };
  const bindProd = ["CONFERMO PRODUZIONE", "ASSOCIA " + prod];
  assert.ok(await simulate([], answers, key));
  assert.ok(await simulate(["--bind"], ["ASSOCIA " + ref], "sb_publishable_fake"));
  assert.equal(await simulate(["--bind"], ["ASSOCIA " + ref], key), null);
  const file = join(dir, ref + ".sha256");
  assert.equal(readFileSync(file, "utf8"), ref + ":" + fingerprint(key));
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(await simulate(["--bind"], ["ASSOCIA " + ref], prodKey));
  assert.ok(await simulate(["--production", "--bind"], bindProd, key));
  assert.ok(await simulate(["--production", "--bind"], ["no"], prodKey));
  assert.equal(await simulate(["--production", "--bind"], bindProd, prodKey), null);
  assert.ok(await simulate([], answers, prodKey));
  assert.ok(await simulate(["--production"], productionAnswers, key));
  assert.deepEqual(sent, []);
  assert.equal(await simulate(["--production"], productionAnswers, prodKey), null);
  assert.deepEqual(sent, ["https://" + prod + ".supabase.co/auth/v1/invite"]);
  copyFileSync(file, join(dir, prod + ".sha256"));
  await assert.rejects(simulate(["--production"], productionAnswers, key), /Progetto/);
  assert.equal(sent.length, 1);
});

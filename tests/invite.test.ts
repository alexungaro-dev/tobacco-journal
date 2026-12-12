import test from "node:test";
import assert from "node:assert/strict";
import { invite } from "../scripts/invite";

const ref = "vctbkzcfywcumdiugkpj";
const answers = ["test@example.org", "CONFERMO 18+", "INVIA " + ref];
const key = "sb_secret_fake_local_only";

function run(transport: typeof fetch, inputs = answers) {
  const queue = [...inputs];
  return invite({ ask: async () => queue.shift() ?? "", secret: () => key, transport });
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

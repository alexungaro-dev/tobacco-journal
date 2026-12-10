import { createHmac, timingSafeEqual } from "node:crypto";
import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import { deletionHandler, type DeletionService } from "../supabase/functions/delete-account/handler";

const a = "11111111-1111-1111-1111-111111111111";
const b = "22222222-2222-2222-2222-222222222222";
const first = a + "/pipe-photos/photo";
const orphan = a + "/extra/nested/orphan";
const other = b + "/pipe-photos/photo";
const origin = "https://tobacodex.example.test";
const fixtureKey = "synthetic-tests-only";
const sign = (message: string, key: string) => createHmac("sha256", key).update(message).digest();
function jwt(sub: string, exp = 2_000, key = fixtureKey, sessionId = "ordinary", methods: unknown[] = []) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const content = part({ alg: "HS256" }) + "." + part({ sub, exp, sessionId, methods, iat: 999 });
  return content + "." + sign(content, key).toString("base64url");
}

function proofFor(owner: string, timestamp = 999, sessionId = "proof") {
  return jwt(owner, 2_000, fixtureKey, sessionId, [{ method: "password", timestamp }]);
}

function fixture() {
  const accounts = new Set([a, b]);
  const objects = new Set([first, orphan, other]);
  const pending = new Map<string, string[]>();
  let failure: "before" | "after" | undefined;
  let foreignPath = false;
  const removals: string[] = [];
  let authCalls = 0;
  const worker: DeletionService = {
    async authenticate(token) {
      // The production adapter delegates verification to Supabase Auth.
      // This fixture checks signatures, expiry and account presence locally.
      authCalls++;
      const [header, payload, signature] = token.split(".");
      if (!header || !payload || !signature) return null;
      const expected = sign(header + "." + payload, fixtureKey);
      const actual = Buffer.from(signature, "base64url");
      if (actual.length !== expected.length || !timingSafeEqual(expected, actual)) return null;
      const { sub, exp, sessionId, methods } = JSON.parse(Buffer.from(payload, "base64url").toString());
      return exp > 1_000 && accounts.has(sub) ? { owner: sub, sessionId, methods } : null;
    },
    async begin(owner) {
      if (!pending.has(owner)) pending.set(owner, []);
    },
    async paths(owner) {
      if (foreignPath) return [other];
      const batch = pending.get(owner)!;
      if (!batch.length) batch.push(...[...objects].filter((path) => path.startsWith(owner + "/")));
      return [...batch];
    },
    async remove(paths) {
      if (failure === "before") throw new Error("Storage unavailable");
      const removed = paths.filter((path) => objects.delete(path));
      removals.push(...removed);
      if (failure === "after") throw new Error("Storage response lost");
      return removed;
    },
    async acknowledge(owner, paths, removed) {
      if (JSON.stringify(pending.get(owner)) === JSON.stringify(paths))
        pending.set(owner, paths.filter((path) => !removed.includes(path)));
    },
    async finish(owner) {
      if (pending.get(owner)?.length || [...objects].some((path) => path.startsWith(owner + "/"))) return false;
      accounts.delete(owner);
      pending.delete(owner);
      return true;
    },
  };
  const handler = deletionHandler(worker, new Set([origin]), () => 1_000_000);
  const invoke = (token?: string, body: unknown = { confirm: "delete-account", proof: proofFor(a) }, source = origin) =>
    handler(new Request(origin + "/delete-account", {
      method: "POST",
      headers: { Origin: source, ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body),
    }));
  return { accounts, objects, pending, removals, invoke, authCalls: () => authCalls,
    fault: (mode?: typeof failure) => { failure = mode; },
    returnForeignPath: () => { foreignPath = true; },
  };
}

test("missing, expired and invalid JWTs cannot begin deletion", async () => {
  const f = fixture();
  for (const token of [undefined, jwt(a, 999), jwt(a, 2_000, "wrong-key"), "malformed"])
    equal((await f.invoke(token)).status, 401);
  equal(f.pending.size, 0);
  deepEqual([...f.objects], [first, orphan, other]);
});

test("rejects foreign origin, absent confirmation and IDs supplied by another account", async () => {
  const f = fixture();
  equal((await f.invoke(jwt(b), { confirm: "delete-account" }, "https://other.example.test")).status, 403);
  equal(f.authCalls(), 0);
  equal((await f.invoke(jwt(b), {})).status, 400);
  equal((await f.invoke(jwt(b), { confirm: "delete-account", userId: a })).status, 400);
  equal(f.pending.size, 0);
  deepEqual([...f.accounts], [a, b]);
});

test("requires a fresh verified password proof for the same owner in a separate session", async () => {
  const f = fixture();
  for (const proof of [
    undefined,
    jwt(a),
    proofFor(a, 699), // New iat in the JWT does not refresh the password authentication.
    proofFor(a, 1_001),
    proofFor(a, 999, "ordinary"),
    proofFor(b),
    jwt(a, 999, fixtureKey, "proof", [{ method: "password", timestamp: 999 }]),
    jwt(a, 2_000, "wrong-key", "proof", [{ method: "password", timestamp: 999 }]),
    jwt(a, 2_000, fixtureKey, "proof", [{ method: "otp", timestamp: 999 }]),
    jwt(a, 2_000, fixtureKey, "proof", ["password"]),
  ]) {
    const response = await f.invoke(jwt(a), { confirm: "delete-account", proof });
    equal(response.status, 403);
    deepEqual(await response.json(), { status: "reauth_required" });
  }
  equal(f.pending.size, 0);
  deepEqual([...f.accounts], [a, b]);
  deepEqual([...f.objects], [first, orphan, other]);
});

test("deletes only the verified account, including nested orphans, and rejects subsequent expired identity", async () => {
  const f = fixture();
  const response = await f.invoke(jwt(a));
  equal(response.status, 200);
  deepEqual(await response.json(), { status: "deleted" });
  deepEqual([...f.objects], [other]);
  deepEqual([...f.accounts], [b]);
  equal((await f.invoke(jwt(a))).status, 401);
  deepEqual(f.removals, [first, orphan]);
});

test("an interrupted attempt resumes with the same account after Storage recovers", async () => {
  const f = fixture();
  f.fault("before");
  equal((await f.invoke(jwt(a))).status, 503);
  deepEqual(f.pending.get(a), [first, orphan]);
  equal(f.accounts.has(a), true);
  f.fault();
  equal((await f.invoke(jwt(a))).status, 200);
  deepEqual([...f.objects], [other]);
});

test("a lost acknowledgement fails closed even when the object inventory is already empty", async () => {
  const f = fixture();
  f.fault("after");
  equal((await f.invoke(jwt(a))).status, 503);
  f.fault();
  equal((await f.invoke(jwt(a))).status, 503);
  deepEqual(f.pending.get(a), [first, orphan]);
  equal(f.accounts.has(a), true);
  deepEqual([...f.objects], [other]);
});

test("the Edge handler refuses a path outside the authenticated user's prefix", async () => {
  const f = fixture();
  f.returnForeignPath();
  equal((await f.invoke(jwt(a))).status, 503);
  deepEqual(f.removals, []);
  deepEqual([...f.accounts], [a, b]);
});

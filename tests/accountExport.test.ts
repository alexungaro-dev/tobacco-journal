import { rejects } from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountExport } from "../src/data/accountExport";
import { CloudError } from "../src/data/pipeMapping";

test("account export rejects missing, expired and foreign sessions before requesting account data", async () => {
  const now = Math.floor(Date.now() / 1000);
  for (const session of [
    null,
    { user: { id: "owner" }, expires_at: now - 1 },
    { user: { id: "other-owner" }, expires_at: now + 60 },
  ]) {
    const client = {
      auth: {
        getSession: async () => ({ data: { session }, error: null }),
        getUser: () => { throw new Error("Unexpected Auth request"); },
      },
      storage: { from: () => ({}) },
      from: () => { throw new Error("Unexpected database request"); },
    } as unknown as SupabaseClient;
    await rejects(
      accountExport(client, "owner", new AbortController().signal),
      (error) => error instanceof CloudError && error.key === "cloud.errors.session",
    );
  }
});

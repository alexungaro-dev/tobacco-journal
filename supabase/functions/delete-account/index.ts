import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { deletionHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const allowedOrigins = new Set((Deno.env.get("TJ_ACCOUNT_DELETION_ORIGINS") ?? "")
  .split(",").map((origin) => origin.trim()).filter(Boolean));

if (!url || !key || !allowedOrigins.size ||
    [...allowedOrigins].some((origin) => new URL(origin).origin !== origin))
  throw new Error("Missing or invalid account deletion configuration");

const admin = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await admin.rpc(name, args).retry(false);
  if (error) throw error;
  return data;
}

Deno.serve(deletionHandler({
  async authenticate(token) {
    // Auth validates the JWT and resolves a current Auth user. Never decode
    // untrusted claims or let the caller set the service client's identity.
    const { data, error } = await admin.auth.getUser(token);
    if (error) {
      if (error.status === 401 || error.status === 403 || error.status === 400 || error.status === 404)
        return null;
      throw error;
    }
    if (!data.user) return null;
    const { data: verified, error: claimsError } = await admin.auth.getClaims(token);
    if (claimsError && (claimsError.status ?? 0) >= 500) throw claimsError;
    const claims = verified?.claims;
    if (!claims || claims.sub !== data.user.id ||
        typeof claims.session_id !== "string" || !claims.session_id)
      return null;
    return { owner: data.user.id, sessionId: claims.session_id, methods: claims.amr };
  },
  async begin(target) {
    await rpc("tj_begin_account_deletion", { target });
  },
  async paths(target) {
    const data = await rpc("tj_account_deletion_paths", { target });
    if (!Array.isArray(data)) throw new Error("Invalid Storage inventory");
    return data;
  },
  async remove(paths) {
    const { data, error } = await admin.storage.from("journal-photos").remove(paths);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Invalid Storage confirmation");
    return data.map(({ name }) => name);
  },
  async acknowledge(target, batch, confirmed) {
    await rpc("tj_acknowledge_account_photos", { target, batch, confirmed });
  },
  async finish(target) {
    const data = await rpc("tj_finish_account_deletion", { target });
    if (typeof data !== "boolean") throw new Error("Invalid deletion result");
    return data;
  },
}, allowedOrigins));

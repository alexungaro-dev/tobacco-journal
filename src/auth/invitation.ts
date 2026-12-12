import { createClient } from "@supabase/supabase-js";
import { configuration, supabase } from "./client";
import { missingNames } from "./inviteValidation";
import type { ProfileNames } from "./profile";

export async function activate(hash: string, password: string, names: ProfileNames) {
  if (!supabase || configuration.status !== "configured") return "failed";
  const current = await supabase.auth.getSession();
  if (current.error) return "failed";
  if (current.data.session) return "blocked";

  // Never publish the invite session to AuthProvider, storage or other tabs.
  const { auth } = createClient(configuration.url, configuration.key, {
    auth: {
      storageKey: "tj-invite",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  try {
    const { data, error } = await auth.verifyOtp({ token_hash: hash, type: "invite" });
    if (error) {
      const rejected = error.code === "otp_expired" || error.status === 400 || error.status === 422;
      return rejected ? "invalid" : "failed";
    }
    if (!data.session || !data.user || data.session.user.id !== data.user.id) return "failed";
    const patch = missingNames(names, data.user.user_metadata ?? {});
    const updated = await auth.updateUser({
      password,
      ...(Object.keys(patch).length ? { data: patch } : {}),
    });
    return !updated.error && updated.data.user?.id === data.user.id ? "done" : "failed";
  } finally {
    await auth.signOut({ scope: "local" }).catch(() => undefined);
    await auth.dispose();
  }
}

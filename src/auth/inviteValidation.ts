import type { ProfileNames } from "./profile";

export function invitationHash(url: URL) {
  if (!["/auth/invite", "/auth/invite/"].includes(url.pathname) || url.search) return null;
  // The fragment never enters HTTP access logs. Reject mixed callback formats.
  return /^#token_hash=([a-zA-Z0-9_-]{32,256})&type=invite$/.exec(url.hash)?.[1] ?? null;
}

export function passwordError(password: string, confirmation: string) {
  if (Array.from(password).length < 12) return "auth.errors.password";
  return password === confirmation ? null : "auth.errors.mismatch";
}

// Supabase merges user metadata. Only supply new, non-empty name fields.
export function missingNames(names: ProfileNames, metadata: Record<string, unknown>) {
  const patch: Partial<ProfileNames> = {};
  for (const key of ["given_name", "family_name"] as const) {
    if (names[key] && (metadata[key] == null || metadata[key] === "")) patch[key] = names[key];
  }
  return patch;
}

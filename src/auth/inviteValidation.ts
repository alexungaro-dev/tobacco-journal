export function invitationHash(url: URL) {
  if (url.pathname !== "/auth/invite" || url.search) return null;
  // The fragment never enters HTTP access logs. Reject mixed callback formats.
  return /^#token_hash=([a-zA-Z0-9_-]{32,256})&type=invite$/.exec(url.hash)?.[1] ?? null;
}

export function passwordError(password: string, confirmation: string) {
  if (Array.from(password).length < 12) return "auth.errors.password";
  return password === confirmation ? null : "auth.errors.mismatch";
}

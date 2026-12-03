import type { SupabaseClient } from "@supabase/supabase-js";

export const AGE_STATEMENT_VERSION = "2026-12-03-v1";
export const NAME_LIMIT = 80;
export type ProfileNames = { given_name: string | null; family_name: string | null };
export const emptyNames: ProfileNames = { given_name: null, family_name: null };

export function normalizeName(value: string) {
  const name = value.trim();
  if ([...name].length > NAME_LIMIT || /\p{Cc}/u.test(name)) {
    throw new Error("invalid_name");
  }
  return name || null;
}

export function signupNames(metadata: Record<string, unknown> | undefined): Partial<ProfileNames> {
  const names: Partial<ProfileNames> = {};
  for (const key of ["given_name", "family_name"] as const) {
    const value = metadata?.[key];
    if (typeof value !== "string") continue;
    try {
      const name = normalizeName(value);
      if (name) names[key] = name;
    } catch {
      // Unusable metadata must not prevent an existing account from signing in.
    }
  }
  return names;
}

export function profileInitials(names: ProfileNames, locale: string) {
  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(locale, { granularity: "grapheme" })
    : undefined;
  return [names.given_name, names.family_name].map((name) => {
    const value = name?.trim();
    if (!value) return "";
    const initial = segmenter?.segment(value)[Symbol.iterator]().next().value?.segment ?? [...value][0];
    return initial.toLocaleUpperCase(locale);
  }).join("");
}

const nameColumns = "given_name,family_name";

export async function readProfile(client: SupabaseClient, owner: string): Promise<ProfileNames> {
  const { data, error } = await client.from("profiles").select(nameColumns).eq("id", owner).single().retry(false);
  if (error || !data) throw error ?? new Error("profile_missing");
  return data;
}

export async function saveProfile(
  client: SupabaseClient, owner: string, previous: ProfileNames, next: ProfileNames,
): Promise<ProfileNames | null> {
  let query = client.from("profiles").update(next).eq("id", owner);
  for (const key of ["given_name", "family_name"] as const) {
    const value = previous[key];
    query = value === null ? query.is(key, null) : query.eq(key, value);
  }
  const { data, error } = await query.select(nameColumns).maybeSingle();
  if (error) throw error;
  return data;
}

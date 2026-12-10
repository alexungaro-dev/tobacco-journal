import type { SupabaseClient } from "@supabase/supabase-js";
import { CloudPipes } from "./cloudPipes";
import { CloudError } from "./pipeMapping";
import { dataUrl, PHOTO_BUCKET, privatePhotoRef, validatePhoto } from "./pipePhotos";
import { PHOTO_STATE } from "./storage";

const MAX_EXPORT_BYTES = 64 * 1024 * 1024;
const pageSize = 100;
const catalogues = [
  { table: "pipes", kind: "pipe", payload: "legacy_payload", photo: PHOTO_STATE, link: "pipe_id" },
  { table: "tobaccos", kind: "tobacco", payload: "extra", photo: "cataloguePhoto", link: "tobacco_id" },
  { table: "cigars", kind: "cigar", payload: "extra", photo: "cataloguePhoto", link: "cigar_id" },
  { table: "smoking_sessions", kind: "session", payload: "extra", photo: "journalPhoto", link: "smoking_session_id" },
] as const;
type Row = { id: string; user_id: string } & Record<string, unknown>;

export async function accountExport(client: SupabaseClient, owner: string, signal: AbortSignal) {
  const startedAt = new Date().toISOString();
  const session = new CloudPipes(client, owner, signal);
  const bucket = client.storage.from(PHOTO_BUCKET);
  const encoder = new TextEncoder();
  let bytes = 0;

  function count(byteLength: number) {
    bytes += byteLength;
    if (bytes > MAX_EXPORT_BYTES) throw new CloudError("accountExport.tooLarge");
  }

  async function verifiedUser() {
    await session.guard();
    const { data, error } = await client.auth.getUser();
    await session.guard();
    if (error) throw error;
    if (data.user?.id !== owner) throw new CloudError("cloud.errors.session");
    return data.user;
  }

  async function readRows(table: string): Promise<Row[]> {
    const rows: Row[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    for (;;) {
      await session.guard();
      let query = client.from(table).select("*").eq("user_id", owner).order("id").limit(pageSize);
      if (cursor !== undefined) query = query.gt("id", cursor);
      const { data, error } = await query.retry(false).abortSignal(signal);
      signal.throwIfAborted();
      if (error) throw error;
      if (!Array.isArray(data)) throw new CloudError("cloud.errors.response");
      if (!data.length) return rows;
      for (const row of data) {
        if (row?.user_id !== owner || typeof row.id !== "string" || seen.has(row.id))
          throw new CloudError("cloud.errors.response");
        count(encoder.encode(JSON.stringify(row)).byteLength);
        seen.add(row.id);
        rows.push(row as Row);
      }
      cursor = rows.at(-1)!.id;
    }
  }

  const user = await verifiedUser();
  const { data: profile, error: profileError } = await client
    .from("profiles").select("*").eq("id", owner).retry(false).abortSignal(signal).single();
  if (profileError) throw profileError;
  if (profile?.id !== owner) throw new CloudError("cloud.errors.response");
  const [pipes, tobaccos, cigars, smoking_sessions] = await Promise.all(
    catalogues.map(({ table }) => readRows(table)),
  );
  const receipts = await readRows("smoking_session_receipts");
  const media = await readRows("media");
  const mediaByPath = new Map<string, Row>();
  for (const item of media) {
    const path = item.object_path;
    if (item.bucket_id !== PHOTO_BUCKET || typeof path !== "string" ||
        !path.startsWith(owner + "/") || mediaByPath.has(path))
      throw new CloudError("photos.metadata");
    mediaByPath.set(path, item);
  }

  const activeHashes = new Map<string, string>();
  for (const [index, records] of [pipes, tobaccos, cigars, smoking_sessions].entries()) {
    const { kind, payload, photo, link } = catalogues[index];
    for (const row of records) {
      const fields = row[payload] as Record<string, unknown> | null;
      const ref = privatePhotoRef(fields?.[photo], owner, kind);
      if (!ref) continue;
      const item = mediaByPath.get(ref.path);
      if (item?.[link] !== row.id || item.mime_type !== ref.mime || item.size_bytes !== ref.size)
        throw new CloudError("photos.metadata");
      activeHashes.set(ref.path, ref.sha256);
    }
  }

  const folders = [owner];
  const visited = new Set<string>();
  const photos = [];
  for (const folder of folders) {
    let offset = 0;
    for (;;) {
      await session.guard();
      const { data, error } = await bucket.list(folder, {
        limit: pageSize, offset, sortBy: { column: "name", order: "asc" },
      }, { signal, cache: "no-store" });
      signal.throwIfAborted();
      if (error) throw error;
      if (!Array.isArray(data)) throw new CloudError("photos.read");
      if (!data.length) break;
      offset += data.length;
      for (const entry of data) {
        // Each listing returns immediate children of the authenticated user's prefix.
        const name = entry?.name;
        if (typeof name !== "string" || !name || name === "." || name === ".." ||
            /[/\\\x00-\x1f\x7f]/.test(name))
          throw new CloudError("photos.integrity");
        const path = folder + "/" + name;
        if (visited.has(path)) throw new CloudError("photos.integrity");
        visited.add(path);
        if (entry.id === null) {
          folders.push(path);
          continue;
        }
        const item = mediaByPath.get(path);
        const size = entry.metadata?.size;
        const mime = entry.metadata?.mimetype;
        if (typeof entry.id !== "string" || typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0 ||
            typeof mime !== "string" || (item && (item.size_bytes !== size || item.mime_type !== mime)))
          throw new CloudError("photos.metadata");
        count(4 * Math.ceil(size / 3));

        await session.guard();
        const encoded = path.split("/").map(encodeURIComponent).join("/");
        const { data: blob, error: downloadError } = await bucket.download(
          encoded, {}, { signal, cache: "no-store" },
        );
        signal.throwIfAborted();
        if (downloadError) throw downloadError;
        if (!blob || blob.size !== size) throw new CloudError("photos.integrity");
        const image = blob.slice(0, blob.size, mime);
        const { sha256 } = await validatePhoto(image);
        if (activeHashes.has(path) && activeHashes.get(path) !== sha256)
          throw new CloudError("photos.integrity");
        photos.push({
          path,
          mediaId: item?.id ?? null,
          storage: entry,
          sha256,
          dataUrl: await dataUrl(image),
        });
        mediaByPath.delete(path);
      }
    }
  }
  if (mediaByPath.size) throw new CloudError("photos.metadata");

  const metadata = user.user_metadata;
  const age = metadata.age_declaration;
  const archive = JSON.stringify({
    format: "tobacodex-personal-data",
    version: 1,
    startedAt,
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email ?? null,
      createdAt: user.created_at,
      emailConfirmedAt: user.email_confirmed_at ?? null,
      signupGivenName: typeof metadata.given_name === "string" ? metadata.given_name : null,
      signupFamilyName: typeof metadata.family_name === "string" ? metadata.family_name : null,
      ageDeclaration: typeof age?.affirmed === "boolean" && typeof age.version === "string"
        ? { affirmed: age.affirmed, version: age.version }
        : null,
    },
    profile,
    pipes,
    tobaccos,
    cigars,
    smoking_sessions,
    smoking_session_receipts: receipts,
    media,
    photos,
  }, null, 2);
  if (encoder.encode(archive).byteLength > MAX_EXPORT_BYTES)
    throw new CloudError("accountExport.tooLarge");
  await verifiedUser();
  return archive;
}

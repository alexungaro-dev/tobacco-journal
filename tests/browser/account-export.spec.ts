import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { AUTH_ORIGIN, OWNER_A, OWNER_B, PHOTO, authSession, cloudMock, openAccountMenu, signIn } from "./cloudMock";

const png = Buffer.from(PHOTO.split(",")[1], "base64");
const sha256 = createHash("sha256").update(png).digest("hex");
const first = "a".repeat(64);
const second = "b".repeat(64);
const dir = OWNER_A + "/pipe-photos";
const foreign = "other-user-private-data";
const rows = [
  { id: "p1", user_id: OWNER_A, legacy_payload: { photo: PHOTO, _tobaccoJournalStoragePhoto: { path: dir + "/" + first, mime: "image/png", size: png.length, sha256 } } },
  { id: "p2", user_id: OWNER_A, legacy_payload: { notes: "Second pipe" } },
  { id: "p3", user_id: OWNER_B, legacy_payload: { notes: foreign } },
];

async function prepare(page: Page, problem?: "missing-photo" | "truncated-photo" | "network" | "foreign-row" | "session" | "late-session") {
  await cloudMock(page);
  await page.goto("/");
  await signIn(page);
  await openAccountMenu(page);
  await page.getByRole("button", { name: "Account", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Nome", { exact: true })).toBeVisible();

  const requests: { method: string; path: string; owner: string }[] = [];
  let downloads = 0;
  let userReads = 0;
  page.on("download", () => { downloads++; });
  await page.route(AUTH_ORIGIN + "/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const token = request.headers().authorization?.split(".")[1];
    const owner = token ? JSON.parse(Buffer.from(token, "base64url").toString()).sub : null;
    requests.push({ method, path: url.pathname, owner });

    if (url.pathname === "/auth/v1/user") {
      userReads++;
      if (problem === "session" || (problem === "late-session" && userReads > 1))
        return route.fulfill({ status: 401, json: { code: "bad_jwt", message: "Invalid JWT" } });
      const session = authSession();
      return route.fulfill({ json: { ...session.user, user_metadata: { given_name: "Initial name", api_key: "omit-this-secret", age_declaration: { affirmed: true, version: "v1" } } } });
    }
    const root = "/storage/v1/object/";
    if (url.pathname === root + "list/journal-photos") {
      const { prefix, offset } = request.postDataJSON();
      expect(method).toBe("POST");
      expect([OWNER_A, dir]).toContain(prefix);
      const objects = prefix === OWNER_A
        ? [{ id: null, name: "pipe-photos", metadata: null }]
        : [first, second].map((name) => ({ id: name, name, metadata: { size: png.length, mimetype: "image/png" } }));
      // A server-side cap below the requested page size.
      return route.fulfill({ json: objects.slice(offset, offset + 1) });
    }
    if (url.pathname.startsWith(root)) {
      const path = url.pathname.slice(root.length);
      expect(method).toBe("GET");
      expect(path).toMatch(new RegExp("^journal-photos/" + OWNER_A + "/"));
      if (path.endsWith(second) && problem === "missing-photo")
        return route.fulfill({ status: 404, json: { message: "missing" } });
      if (path.endsWith(second) && problem === "truncated-photo")
        return route.fulfill({ status: 206, contentType: "image/png", body: png.subarray(0, -1) });
      return route.fulfill({ contentType: "image/png", body: png });
    }

    expect(method).toBe("GET");
    const table = url.pathname.split("/").at(-1);
    if (table === "profiles") {
      expect(url.searchParams.get("id")).toBe("eq." + OWNER_A);
      return route.fulfill({ json: { id: OWNER_A, given_name: "Profile name", stock_alerts_enabled: false } });
    }
    expect(url.searchParams.get("user_id")).toBe("eq." + OWNER_A);
    if (table === "pipes" && problem === "network" && url.searchParams.has("id"))
      return route.abort("failed");
    if (table === "pipes" && problem === "foreign-row")
      return route.fulfill({ json: [rows[2]] });

    const fixtures = {
      pipes: rows,
      tobaccos: [{ id: "t1", user_id: OWNER_A, extra: {} }],
      cigars: [{ id: "c1", user_id: OWNER_A, extra: {} }],
      smoking_sessions: [{ id: "s1", user_id: OWNER_A, extra: {} }],
      smoking_session_receipts: [{ id: "s1", user_id: OWNER_A, request_digest: sha256 }],
      media: [{ id: "m1", user_id: OWNER_A, bucket_id: "journal-photos", object_path: dir + "/" + first, mime_type: "image/png", size_bytes: png.length, pipe_id: "p1" }],
    };
    const after = url.searchParams.get("id")?.slice(3) ?? "";
    return route.fulfill({ json: fixtures[table as keyof typeof fixtures]
      .filter((row) => row.user_id === owner && row.id > after).slice(0, 1) });
  });
  return { dialog, requests, downloads: () => downloads };
}

test("exports an owner-only versioned JSON with paginated rows and recoverable photos", async ({ page }) => {
  const { dialog, requests } = await prepare(page);
  const ready = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Esporta i miei dati" }).click();
  const download = await ready;
  expect(download.suggestedFilename()).toMatch(/^tobacodex-personal-data-\d{4}-\d{2}-\d{2}\.json$/);
  const text = await readFile((await download.path())!, "utf8");
  const backup = JSON.parse(text);
  expect(backup).toMatchObject({
    format: "tobacodex-personal-data", version: 1,
    account: { id: OWNER_A, signupGivenName: "Initial name", ageDeclaration: { affirmed: true, version: "v1" } },
    profile: { given_name: "Profile name", stock_alerts_enabled: false },
    pipes: rows.slice(0, 2),
    tobaccos: [{ id: "t1" }], cigars: [{ id: "c1" }],
    smoking_sessions: [{ id: "s1" }], smoking_session_receipts: [{ id: "s1" }],
    media: [{ id: "m1", object_path: dir + "/" + first }],
    photos: [
      { path: dir + "/" + first, mediaId: "m1", sha256 },
      { path: dir + "/" + second, mediaId: null, sha256 },
    ],
  });
  expect(backup.photos.map((photo) => Buffer.from(photo.dataUrl.split(",")[1], "base64"))).toEqual([png, png]);
  expect(text).not.toContain(OWNER_B);
  expect(text).not.toContain(foreign);
  expect(text).not.toContain("omit-this-secret");
  expect(text).not.toContain("refresh_token");
  expect(requests.every(({ owner }) => owner === OWNER_A)).toBe(true);
  expect(requests.filter(({ method }) => method !== "GET").every(({ path }) => path.endsWith("/list/journal-photos"))).toBe(true);
});

for (const problem of ["missing-photo", "truncated-photo", "network", "foreign-row", "session", "late-session"] as const) {
  test(`does not download an incomplete export after ${problem}`, async ({ page }) => {
    const { dialog, downloads, requests } = await prepare(page, problem);
    const button = dialog.getByRole("button", { name: "Esporta i miei dati" });
    await button.click();
    await expect(dialog.getByRole("alert")).toContainText(
      problem.endsWith("session") ? "La sessione non è più valida" : "Backup non scaricato",
    );
    await expect(button).toBeEnabled();
    expect(downloads()).toBe(0);
    if (problem === "session")
      expect(requests.every(({ path }) => path === "/auth/v1/user")).toBe(true);
    if (problem === "missing-photo" || problem === "truncated-photo" || problem === "late-session")
      expect(requests.filter(({ method, path }) => method === "GET" && path.startsWith("/storage/"))).toHaveLength(2);
  });
}

test("closing the account dialog cancels an in-progress export", async ({ page }) => {
  const { dialog, downloads } = await prepare(page);
  let release!: () => void;
  const paused = new Promise<void>((resolve) => { release = resolve; });
  await page.route(AUTH_ORIGIN + "/rest/v1/profiles?*", async (route) => {
    await paused;
    await route.fallback().catch(() => {});
  });
  const requested = page.waitForRequest((request) => request.url().includes("/profiles?select=*"));
  await dialog.getByRole("button", { name: "Esporta i miei dati" }).click();
  await requested;
  await expect(dialog.getByText("Preparazione del backup in corso…")).toBeVisible();
  await dialog.getByRole("button", { name: "Chiudi", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  release();
  expect(downloads()).toBe(0);
});

test("the English export action is accessible from the keyboard", async ({ page }) => {
  await cloudMock(page);
  await page.goto("/");
  await signIn(page);
  await page.getByRole("combobox", { name: "Lingua" }).selectOption("en");
  await page.getByRole("button", { name: "Account menu" }).press("Enter");
  await page.getByRole("button", { name: "Account", exact: true }).press("Enter");
  const button = page.getByRole("dialog").getByRole("button", { name: "Export my data" });
  await expect(button).toBeEnabled();
  await button.focus();
  await expect(button).toBeFocused();
});

import { test, expect, type Page } from "@playwright/test";
import { openAccountMenu, signOut } from "./cloudMock";

const id = "11111111-1111-1111-1111-111111111111";
const origin = "https://auth-test.supabase.co";
const email = "reader@example.test";
const password = "A-long-test-password-123";
const user = {
  id,
  aud: "authenticated",
  role: "authenticated",
  email,
  email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
function session(expires = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const jwt = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub: id, role: "authenticated", iat: now, exp: now + expires })).toString("base64url")}.test-signature`;
  return {
    access_token: jwt,
    refresh_token: "synthetic-refresh-token",
    token_type: "bearer",
    expires_in: expires,
    expires_at: now + expires,
    user,
  };
}
async function mock(
  page: Page,
  options: {
    invalid?: boolean;
    profileFails?: boolean;
    expired?: boolean;
  } = {},
) {
  const requests: {
    path: string;
    method: string;
    body: Record<string, unknown>;
    headers: Record<string, string>;
  }[] = [];
  let profileFails = options.profileFails;
  let activated: Record<string, unknown> | undefined;
  const pendingMetadata = { given_name: "Éléonore" };
  let namesUnavailable = false;
  let saveUnavailable = false;
  let names = { given_name: null as string | null, family_name: null as string | null };
  await page.route(`${origin}/**`, async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const body = request.postDataJSON() || {};
    requests.push({
      path: url.pathname + url.search,
      method: request.method(),
      body,
      headers: request.headers(),
    });
    let status = 200;
    let result: unknown = {};
    if (url.pathname === "/auth/v1/token") {
      if (
        options.expired &&
        url.searchParams.get("grant_type") === "refresh_token"
      ) {
        status = 400;
        result = {
          code: "refresh_token_not_found",
          msg: "Refresh token revoked",
        };
      } else if (
        options.invalid &&
        url.searchParams.get("grant_type") === "password"
      ) {
        status = 400;
        result = {
          code: "invalid_credentials",
          msg: "Raw private server message",
        };
      } else {
        const authenticated = session();
        const metadata = url.searchParams.get("grant_type") === "pkce" ? pendingMetadata : activated;
        result = metadata
          ? { ...authenticated, user: { ...user, user_metadata: metadata } }
          : authenticated;
      }
    } else if (url.pathname === "/rest/v1/pipes") result = [];
    else if (url.pathname === "/auth/v1/verify") {
      if (options.invalid) {
        status = 403;
        result = { code: "otp_expired", message: "private details" };
      } else result = session();
    } else if (url.pathname === "/auth/v1/user") {
      if (request.method() === "PUT" && body.data) activated = body.data;
      result = { ...user, user_metadata: activated ?? {} };
    }
    else if (url.pathname === "/rest/v1/profiles") {
      if (url.searchParams.get("select") === "given_name,family_name") {
        if (namesUnavailable || (request.method() === "PATCH" && saveUnavailable)) {
          status = 503;
          result = { message: "DB unavailable" };
        } else if (request.method() === "PATCH") {
          const same = (["given_name", "family_name"] as const).every((key) =>
            url.searchParams.get(key) === (names[key] === null ? "is.null" : `eq.${names[key]}`),
          );
          if (same) names = body;
          result = same ? [names] : [];
        } else result = names;
      } else if (request.method() === "GET") {
        result = { stock_alerts_enabled: true, cigar_low_stock_threshold: 3 };
      } else if (profileFails) {
        status = 503;
        result = { message: "DB unavailable" };
      } else {
        status = 201;
        result = null;
      }
    }
    await route.fulfill({
      status,
      contentType: "application/json",
      headers: {
        "x-supabase-api-version": "2024-01-01",
        "access-control-expose-headers": "x-supabase-api-version",
      },
      body: JSON.stringify(result),
    });
  });
  return {
    requests,
    failNameLoad: (fail: boolean) => { namesUnavailable = fail; },
    failNameSave: (fail: boolean) => { saveUnavailable = fail; },
    changeNames: (next: typeof names) => { names = next; },
    allowProfile: () => {
      profileFails = false;
    },
  };
}
async function openAccount(page: Page) {
  await page.goto("/#pipes");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
}
async function expectSignedIn(page: Page) {
  await openAccountMenu(page);
  await page.getByRole("button", { name: "Account", exact: true }).click();
  const details = page.getByRole("dialog", { name: "Account" });
  await expect(details.getByLabel("Email", { exact: true })).toHaveValue(email);
  await details.getByRole("button", { name: "Chiudi" }).click();
}

async function login(page: Page) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
}

test("login, profile retry, session reload and logout preserve local catalogue", async ({
  page,
}) => {
  const api = await mock(page, { profileFails: true });
  const pipes = JSON.stringify([
    { id: "legacy", brand: "Peterson", model: "999", extra: "retained" },
  ]);
  await page.addInitScript((value) => {
    if (!localStorage.getItem("tj-pipes-v1"))
      localStorage.setItem("tj-pipes-v1", value);
  }, pipes);
  await openAccount(page);
  await login(page);
  await expectSignedIn(page);
  await expect(
    page.getByText(/non è stato possibile preparare il profilo/),
  ).toBeVisible();
  api.allowProfile();
  await page.getByRole("button", { name: "Riprova creazione profilo" }).click();
  await expect(
    page.getByText(/non è stato possibile preparare il profilo/),
  ).toHaveCount(0);
  const profile = api.requests
    .filter((r) => r.method === "POST" && r.path.startsWith("/rest/v1/profiles"))
    .at(-1)!;
  expect(profile.body).toEqual({ id, preferred_locale: "it" });
  expect(profile.headers.prefer).toContain("resolution=ignore-duplicates");
  await page.reload();
  await expectSignedIn(page);
  await signOut(page);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("tj-pipes-v1"))).toBe(
    pipes,
  );
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  expect(storage).not.toContain(password);
  await expect(page.getByRole("heading", { name: "Peterson 999" })).toHaveCount(
    0,
  );
  expect(
    api.requests.some((r) => r.path === "/auth/v1/logout?scope=local"),
  ).toBeTruthy();
});

test("translated login errors do not reveal raw server details; form works on mobile", async ({
  page,
}) => {
  await mock(page, { invalid: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await openAccount(page);
  await login(page);
  await expect(page.getByRole("alert")).toContainText(
    "Email o password non corretti",
  );
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await page.getByRole("combobox", { name: "Lingua" }).selectOption("en");
  await expect(page.getByRole("alert")).toContainText(
    "Email or password incorrect",
  );
  await expect(page.getByText("Raw private server message")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/auth-mobile.png",
    fullPage: true,
  });
});

const hash = "a".repeat(56);
const invitation = "/auth/invite#token_hash=" + hash + "&type=invite";
for (const { language, statement } of [
  { language: "it", statement: /^Dichiaro di avere almeno 18 anni/ },
  { language: "en", statement: /^I declare that I am at least 18 years old/ },
]) {
  for (const width of [320, 375, 390, 1280]) {
    test(`age declaration fits and remains clickable in ${language} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mock(page);
      await page.goto(invitation);
      await page.locator("select.language").selectOption(language);

      const checkbox = page.getByRole("checkbox", { name: statement });
      const label = page.locator("label.age-declaration").filter({ has: checkbox });
      await expect(checkbox).not.toBeChecked();
      const row = (await label.boundingBox())!;
      const box = (await checkbox.boundingBox())!;
      expect(box.width).toBeLessThan(32);

      const text = label.getByText(statement);
      const paragraph = (await text.boundingBox())!;
      expect(paragraph.x).toBeGreaterThan(box.x + box.width);
      expect(paragraph.width).toBeGreaterThan(row.width * 0.75);
      expect(paragraph.x + paragraph.width).toBeLessThanOrEqual(row.x + row.width + 1);
      expect(Math.abs(box.y - paragraph.y)).toBeLessThan(10);
      await text.click();
      await expect(checkbox).toBeChecked();
    });
  }
}

test("login offers no signup and uses a fixed recovery callback", async ({ page }) => {
  const api = await mock(page);
  await openAccount(page);
  await expect(page.getByText(/Accesso riservato su invito/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Registrati|conferma email/ })).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page
    .getByRole("button", { name: "Recupera password", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Recupera password", exact: true })
    .click();
  await expect(page.locator(".account").getByRole("status")).toContainText(
    "Se l’indirizzo è registrato",
  );
  expect(
    api.requests.find((r) => r.path.startsWith("/auth/v1/recover"))!.path,
  ).toContain(encodeURIComponent("http://127.0.0.1:5173/auth/recovery"));
});

test("PKCE password recovery, reload and password update; invalid callbacks are scrubbed", async ({
  page,
}) => {
  const api = await mock(page);
  await openAccount(page);
  await page
    .getByRole("button", { name: "Recupera password", exact: true })
    .click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page
    .getByRole("button", { name: "Recupera password", exact: true })
    .click();
  await expect(page.locator(".account").getByRole("status")).toContainText(
    "Se l’indirizzo è registrato",
  );
  const request = api.requests.find((r) =>
    r.path.startsWith("/auth/v1/recover"),
  )!;
  const redirect = new URL(
    new URL(origin + request.path).searchParams.get("redirect_to")!,
  );
  redirect.searchParams.set("code", "synthetic-code");
  await page.goto(redirect.pathname + redirect.search);
  await expect(
    page.getByRole("heading", { name: "Scegli una nuova password" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/#dashboard$/);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByLabel("Nuova password", { exact: true })).toBeFocused();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Scegli una nuova password" }),
  ).toBeVisible();
  await page.getByLabel("Nuova password", { exact: true }).fill(password);
  await page.getByLabel("Conferma password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Salva nuova password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Password aggiornata" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu account" })).toBeVisible();
  expect(
    api.requests.some(
      (r) => r.path === "/auth/v1/user" && r.body.password === password,
    ),
  ).toBeTruthy();
  expect(
    await page.evaluate(() => sessionStorage.getItem("tj-auth-recovery-user")),
  ).toBeNull();
  await page.goto(
    "/auth/recovery#error=access_denied&error_description=sensitive",
  );
  await expect(page.getByRole("alert")).toContainText("Il link non è valido");
  await expect(page).toHaveURL(/\/#dashboard$/);
});

test("expired stored session refreshes before restoring access", async ({
  page,
}) => {
  const api = await mock(page);
  await page.addInitScript(
    (value) =>
      localStorage.setItem("sb-auth-test-auth-token", JSON.stringify(value)),
    session(-10),
  );
  await page.goto("/#pipes");
  await expectSignedIn(page);
  expect(
    api.requests.some((r) => r.path.includes("grant_type=refresh_token")),
  ).toBeTruthy();
});

test("email confirmation exchanges PKCE code only once and creates a profile after access", async ({
  page,
}) => {
  const api = await mock(page);
  await openAccount(page);
  // Legacy PKCE confirmation started before public registration was closed.
  await page.evaluate(() => localStorage.setItem("sb-auth-test-auth-token-code-verifier",
    JSON.stringify("v".repeat(64))));
  await page.goto("/auth/callback?code=confirmation-code");
  await expect(
    page.getByText("Email confermata. Accesso effettuato.", { exact: true }),
  ).toBeVisible();
  await expectSignedIn(page);
  expect(
    api.requests.filter((r) => r.path.includes("grant_type=pkce")),
  ).toHaveLength(1);
  await expect
    .poll(
      () =>
        api.requests.filter((r) => r.path.startsWith("/rest/v1/profiles"))
          .length,
    )
    .toBeGreaterThan(0);
  expect(api.requests.find((r) =>
    r.method === "POST" && r.path.startsWith("/rest/v1/profiles"),
  )?.body).toMatchObject({ id, given_name: "Éléonore" });
  await page.screenshot({
    path: "test-results/auth-desktop.png",
    fullPage: true,
  });
});

test("revoked refresh token returns to login without touching local data", async ({
  page,
}) => {
  await mock(page, { expired: true });
  await page.addInitScript((value) => {
    localStorage.setItem("sb-auth-test-auth-token", JSON.stringify(value));
    localStorage.setItem("tj-pipes-v1", "[]");
  }, session(-10));
  await page.goto("/#pipes");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("tj-pipes-v1"))).toBe(
    "[]",
  );
  await expect(page.getByRole("dialog", { name: "Account" })).toHaveCount(0);
});

test("logout propagates to another tab", async ({ page, context }) => {
  await mock(page);
  await openAccount(page);
  await login(page);
  await expectSignedIn(page);
  const other = await context.newPage();
  await mock(other);
  await openAccountSignedIn(other);
  await signOut(page);
  await expect(other.getByLabel("Email", { exact: true })).toBeVisible();
  await other.close();
});
async function openAccountSignedIn(page: Page) {
  await page.goto("/#pipes");
  await expectSignedIn(page);
}

async function fillInvitation(page: Page) {
  await page.locator("#password").fill(password);
  await page.locator("#confirmation").fill(password);
  await page.getByRole("checkbox").check();
}

test("invitation is scrubbed, validated before consumption and isolated from app login", async ({ page }) => {
  const api = await mock(page);
  await page.goto(invitation);
  await expect(page).toHaveURL(/\/auth\/invite$/);
  const submit = page.getByRole("button", { name: /Accetta invito/ });
  await fillInvitation(page);
  await page.locator("#given_name").fill("x".repeat(81));
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("80");
  await page.locator("#given_name").fill("  Élise ");
  await page.locator("#family_name").fill(" 李 ");
  await page.locator("#password").fill("short");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("12");
  await page.locator("#password").fill(password + "x");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("non coincidono");
  expect(api.requests).toHaveLength(0);
  await page.locator("#password").fill(password);
  await submit.click();
  await expect(page.getByRole("status")).toContainText("Account attivato");
  expect(api.requests.map(r => r.path.split("?")[0])).toEqual([
    "/auth/v1/verify", "/auth/v1/user", "/auth/v1/logout",
  ]);
  expect(api.requests[0].body).toMatchObject({ type: "invite", token_hash: hash });
  expect(api.requests[1].body.data).toEqual({ given_name: "Élise", family_name: "李" });
  expect(api.requests[1].body.password).toBe(password);
  expect(api.requests[1].headers.authorization).toMatch(/^Bearer .*test-signature$/);
  expect(api.requests[2].path).toContain("scope=local");
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/synthetic-refresh|aaaaaaaaaaaaaaaa/);
  await expect(page.getByText(/schermata Home/)).toBeVisible();
  const link = page.getByRole("link", { name: "Accedi" });
  await expect(link).toHaveAttribute("href", "/");
  await link.click();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await login(page);
  await expectSignedIn(page);
  const insert = api.requests.find(r => r.method === "POST" && r.path.startsWith("/rest/v1/profiles"));
  expect(insert?.body).toMatchObject({ id, given_name: "Élise", family_name: "李" });
  expect(insert?.headers.prefer).toContain("resolution=ignore-duplicates");
});

test("existing session is left untouched and invitation remains unused", async ({ page }) => {
  const api = await mock(page);
  const saved = JSON.stringify(session());
  await page.addInitScript(value => localStorage.setItem("sb-auth-test-auth-token", value), saved);
  await page.goto(invitation);
  await fillInvitation(page);
  await page.getByRole("button", { name: /Accetta invito/ }).click();
  await expect(page.getByRole("status")).toContainText("Sessione attiva");
  expect(api.requests).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem("sb-auth-test-auth-token"))).toBe(saved);
});

test("invalid, expired or reused invite never updates a password", async ({ page }) => {
  const api = await mock(page, { invalid: true });
  await page.goto("/auth/invite#token_hash=broken&type=invite");
  await expect(page.getByRole("status")).toContainText("Link incompleto");
  await page.goto("/");
  await page.goto(invitation);
  await fillInvitation(page);
  await page.getByRole("button", { name: /Accetta invito/ }).click();
  await expect(page.getByRole("status")).toContainText("già utilizzato");
  await expect(page.getByText("private details")).toHaveCount(0);
  expect(api.requests.map(r => r.path)).toEqual(["/auth/v1/verify"]);
});

test("header account disclosure supports keyboard navigation and restores focus", async ({ page }) => {
  await mock(page);
  await openAccount(page);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await login(page);

  const trigger = page.getByRole("button", { name: "Menu account" });
  const account = page.getByRole("button", { name: "Account", exact: true });
  const preferences = page.getByRole("button", { name: "Preferenze", exact: true });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".auth-screen")).toHaveCount(0);
  await trigger.focus();
  await trigger.press("Enter");
  await expect(account).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(preferences).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("button", { name: "Esci" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  await trigger.press("Space");
  await account.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Account" });
  await expect(dialog.getByRole("heading")).toBeFocused();
  await expect(dialog.getByLabel("Email", { exact: true })).toHaveValue(email);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("account menu fits on a narrow touch viewport, closes outside and logs out", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 740 },
    locale: "it-IT",
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await mock(page);
    await openAccount(page);
    await login(page);

    await page.getByRole("combobox", { name: "Lingua" }).selectOption("en");
    const trigger = page.getByRole("button", { name: "Account menu" });
    await trigger.tap();
    const popover = page.locator(".profile-popover");
    await expect(popover).toBeVisible();
    const position = await popover.boundingBox();
    expect(position!.x).toBeGreaterThanOrEqual(0);
    expect(position!.x + position!.width).toBeLessThanOrEqual(320);
    await page.getByRole("banner").getByText("Tobacodex", { exact: true }).tap();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.tap();
    await popover.getByRole("button", { name: "Sign out" }).tap();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeFocused();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await expect(trigger).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("profile resumes after load and save failures, preserves drafts and detects concurrent changes", async ({ page, context }) => {
  const api = await mock(page);
  api.failNameLoad(true);
  await openAccount(page);
  await login(page);
  await expect(page.getByRole("navigation")).toBeVisible();

  const trigger = page.getByRole("button", { name: "Menu account" });
  async function openProfile() {
    await openAccountMenu(page);
    await page.getByRole("button", { name: "Account", exact: true }).click();
  }
  await openProfile();
  const dialog = page.getByRole("dialog", { name: "Account" });
  await expect(dialog.getByRole("alert")).toContainText("Impossibile caricare");
  api.failNameLoad(false);
  await dialog.getByRole("button", { name: "Ricarica profilo", exact: true }).click();
  const given = dialog.getByLabel("Nome", { exact: true });
  const family = dialog.getByLabel("Cognome", { exact: true });
  const save = dialog.getByRole("button", { name: "Salva profilo" });
  await given.fill("Éléonore");
  await family.fill("李");
  page.once("dialog", (prompt) => prompt.dismiss());
  await page.keyboard.press("Escape");
  await expect(given).toHaveValue("Éléonore");

  api.failNameSave(true);
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("Impossibile salvare");
  await expect(family).toHaveValue("李");
  api.failNameSave(false);
  api.changeNames({ given_name: "Altra scheda", family_name: null });
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("Il profilo è cambiato");
  await expect(given).toHaveValue("Éléonore");
  page.once("dialog", (prompt) => prompt.accept());
  await dialog.getByRole("button", { name: "Ricarica profilo" }).click();
  await expect(given).toHaveValue("Altra scheda");
  await given.fill("Éléonore");
  await family.fill("李");
  await save.click();
  await expect(dialog.getByRole("status")).toContainText("Profilo salvato");
  await dialog.getByRole("button", { name: "Chiudi" }).click();
  await expect(trigger).toHaveText("É李");
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => [Object.keys(localStorage), Object.keys(sessionStorage)])).toEqual([
    ["sb-auth-test-auth-token"], [],
  ]);
  await page.reload();
  await expect(trigger).toHaveText("É李");
  await openProfile();
  await given.fill("");
  await save.click();
  await expect(dialog.getByRole("status")).toContainText("Profilo salvato");
  await dialog.getByRole("button", { name: "Chiudi" }).click();
  await expect(trigger).toHaveText("李");
  await signOut(page);
  await expect(trigger).toHaveCount(0);
});

test("legal pages are public, bilingual and introduce no browser cookies or storage", async ({ page, context }) => {
  const api = await mock(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/#privacy");
  await expect(page.getByRole("heading", { name: "Informativa sulla privacy" })).toBeVisible();
  const contact = page.getByRole("link", { name: "alexungaro.dev@gmail.com" });
  await expect(contact).toHaveAttribute("href", "mailto:alexungaro.dev@gmail.com");
  await expect(page.getByText(/Alessandro Ungaro.*Irlanda/)).toBeVisible();
  await expect(page.getByText(/Esporta i miei dati prepara un JSON.*64 MiB/)).toBeVisible();
  await expect(page.getByText(/conferma con la parola richiesta e la password attuale/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Da completare prima degli inviti" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await page.getByRole("combobox", { name: "Lingua" }).selectOption("en");
  await expect(page.getByRole("heading", { name: "Privacy policy" })).toBeVisible();
  await expect(contact).toBeVisible();
  await expect(page.getByText(/Export my data prepares a JSON file.*64 MiB/)).toBeVisible();
  await expect(page.getByText(/confirm with the requested word and your current password/)).toBeVisible();
  await expect(page.getByText(/Ireland’s Data Protection Commission/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Before inviting users" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("link", { name: "Tobacco disclaimer" }).click();
  await expect(page.getByRole("heading", { name: "Tobacco disclaimer" })).toBeFocused();
  await expect(page.getByText(/does not sell or distribute/)).toBeVisible();
  await expect(page.getByText(/does not verify identity or age/)).toBeVisible();
  await page.getByRole("combobox", { name: "Language" }).selectOption("it");
  await expect(page.getByRole("heading", { name: "Disclaimer sul tabacco" })).toBeVisible();
  await expect(page.getByText(/non costituisce una verifica dell’età o dell’identità/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(api.requests.some(({ path }) => path.startsWith("/rest/v1/"))).toBeFalsy();
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => [Object.keys(localStorage), Object.keys(sessionStorage)])).toEqual([["tj-language"], []]);
});

test("signed-in users can open both public documents from the Account menu on mobile", async ({ page }) => {
  await mock(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await login(page);

  for (const title of ["Informativa sulla privacy", "Disclaimer sul tabacco"]) {
    await openAccountMenu(page);
    await page.getByRole("button", { name: title, exact: true }).click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});

test("failed password save ends the isolated session and offers recovery in English", async ({ page }) => {
  const api = await mock(page);
  await page.route(origin + "/auth/v1/user", route => route.fulfill({
    status: 422, json: { message: "private details" },
  }));
  await page.goto(invitation);
  await page.locator("select.language").selectOption("en");
  await fillInvitation(page);
  const submit = page.getByRole("button", { name: /Accept invitation/ });
  await page.getByRole("checkbox").uncheck();
  await submit.click();
  expect(api.requests).toHaveLength(0);
  await page.getByRole("checkbox").check();
  await submit.click();
  await expect(page.getByRole("status")).toContainText("password recovery");
  await expect(page.getByText("private details")).toHaveCount(0);
  expect(api.requests.map(r => r.path)).toEqual(["/auth/v1/verify", "/auth/v1/logout?scope=local"]);
  expect(await page.evaluate(() => localStorage.getItem("sb-auth-test-auth-token"))).toBeNull();
});

test("refresh drops the fragment and reopening in the same tab resets the form", async ({ page }) => {
  const api = await mock(page);
  await page.goto("/auth/invite/#token_hash=" + hash + "&type=invite");
  await expect(page.locator("#given_name")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("status")).toContainText("Link incompleto");
  await page.goto(invitation);
  await fillInvitation(page);
  await page.goto(invitation.replace(hash, "b".repeat(56)));
  await expect(page.locator("#password")).toHaveValue("");
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await expect(page).toHaveURL(/\/auth\/invite$/);
  expect(api.requests).toEqual([]);
});

test("blank optional names do not write metadata", async ({ page }) => {
  const api = await mock(page);
  await page.goto(invitation);
  await fillInvitation(page);
  await page.getByRole("button", { name: /Accetta invito/ }).click();
  await expect(page.getByRole("status")).toContainText("Account attivato");
  expect(api.requests[1].body).not.toHaveProperty("data");
});

test("network failure at verification does not report an expired link", async ({ page }) => {
  const api = await mock(page);
  await page.route(origin + "/auth/v1/verify", route => route.abort());
  await page.goto(invitation);
  await fillInvitation(page);
  await page.getByRole("button", { name: /Accetta invito/ }).click();
  await expect(page.getByRole("status")).toContainText("Errore di rete");
  expect(api.requests).toEqual([]);
});

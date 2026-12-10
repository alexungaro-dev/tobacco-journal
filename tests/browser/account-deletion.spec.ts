import { expect, test, type Page } from "@playwright/test";
import { AUTH_ORIGIN, OWNER_A, authSession, cloudMock, openAccountMenu, signIn } from "./cloudMock";

const proofPassword = "Synthetic-deletion-password!";

async function mockPasswordProof(page: Page) {
  let checks = 0;
  await page.route(AUTH_ORIGIN + "/auth/v1/token?grant_type=password", async (route) => {
    const { email, password } = route.request().postDataJSON();
    if (password === "A-long-synthetic-password-123") return route.fallback();
    expect(email).toBe("reader@example.test");
    checks++;
    if (password !== proofPassword)
      return route.fulfill({ status: 400, json: { code: "invalid_credentials", message: "Invalid" } });
    const proof = authSession(OWNER_A, email);
    return route.fulfill({ json: {
      ...proof,
      access_token: proof.access_token.replace(/synthetic$/, `proof-${checks}`),
      refresh_token: "isolated-proof-refresh",
    } });
  });
  return () => checks;
}

test("requires explicit confirmation and logs out only after confirmed completion", async ({ page }) => {
  const mock = await cloudMock(page);
  const checks = await mockPasswordProof(page);
  const mainLogout = () => mock.requests.some(({ path, headers }) =>
    path.startsWith("/auth/v1/logout") && headers.authorization?.endsWith(".synthetic"));
  const responses = [
    { status: 503, result: "retry" },
    { status: 202, result: "pending" },
    { status: 200, result: "deleted" },
  ];
  let requests = 0;
  let finish!: () => void;
  const waitForFinish = new Promise<void>((resolve) => { finish = resolve; });
  await page.route(AUTH_ORIGIN + "/functions/v1/delete-account", async (route) => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    expect(request.postDataJSON()).toEqual({ confirm: "delete-account", proof: expect.stringMatching(/\.proof-\d+$/) });
    expect(request.headers().authorization).toMatch(/\.synthetic$/);
    const bearer = request.headers().authorization.split(".")[1];
    expect(JSON.parse(Buffer.from(bearer, "base64url").toString()).sub).toBe(OWNER_A);
    const response = responses[requests++];
    if (response.result === "deleted") await waitForFinish;
    await route.fulfill({ status: response.status, json: { status: response.result } });
  });

  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await signIn(page);
  await openAccountMenu(page);
  await page.getByRole("button", { name: "Account", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Eliminazione definitiva dell’account", { exact: true }).press("Enter");
  await expect(dialog.getByText(/L’operazione è irreversibile.*Esporta i miei dati/)).toBeVisible();
  const confirmation = dialog.getByLabel("Digita ELIMINA per confermare");
  const submit = dialog.getByRole("button", { name: "Elimina il mio account" });
  await confirmation.fill("DELETE");
  await expect(submit).toBeDisabled();
  await confirmation.press("Enter");
  expect(requests).toBe(0);
  await confirmation.fill("ELIMINA");
  await expect(submit).toBeDisabled();
  const password = dialog.getByLabel("Password attuale");
  await password.fill("wrong");
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("Impossibile verificare la password");
  await expect(password).toHaveValue("");
  expect(requests).toBe(0);
  await password.fill(proofPassword);
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("Il server non ha confermato");
  await expect(submit).toBeDisabled();
  expect(mainLogout()).toBe(false);
  await password.fill(proofPassword);
  await submit.click();
  await expect.poll(() => requests).toBe(3);
  try {
    await expect(dialog.getByText("Eliminazione in corso…")).toBeVisible();
    await expect(submit).toBeDisabled();
    expect(checks()).toBe(3);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("isolated-proof-refresh");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    expect(mainLogout()).toBe(false);
  } finally {
    finish();
  }
  await expect(page.getByRole("heading", { name: "Bentornato" })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect.poll(mainLogout).toBe(true);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("sb-")))).toBe(false);
});

test("English confirmation and an unverified outcome leave the account open", async ({ page }) => {
  await cloudMock(page);
  await mockPasswordProof(page);
  await page.route(AUTH_ORIGIN + "/functions/v1/delete-account", (route) =>
    route.fulfill({ status: 403, json: { status: "reauth_required" } }));
  await page.goto("/");
  await signIn(page);
  await page.getByRole("combobox", { name: "Lingua" }).selectOption("en");
  await page.getByRole("button", { name: "Account menu" }).press("Enter");
  await page.getByRole("button", { name: "Account", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Permanently delete your account", { exact: true }).press("Enter");
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByLabel("Current password").fill(proofPassword);
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(dialog.getByRole("alert")).toContainText("The recent verification is no longer valid");
  await expect(dialog).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { AUTH_ORIGIN, OWNER_A, cloudMock, openAccountMenu, signIn } from "./cloudMock";

test("requires explicit confirmation and logs out only after confirmed completion", async ({ page }) => {
  const mock = await cloudMock(page);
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
    expect(request.postDataJSON()).toEqual({ confirm: "delete-account" });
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
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("Il server non ha confermato");
  await expect(submit).toBeEnabled();
  expect(mock.requests.some(({ path }) => path.startsWith("/auth/v1/logout"))).toBe(false);

  await submit.click();
  await expect.poll(() => requests).toBe(3);
  try {
    await expect(dialog.getByText("Eliminazione in corso…")).toBeVisible();
    await expect(submit).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    expect(mock.requests.some(({ path }) => path.startsWith("/auth/v1/logout"))).toBe(false);
  } finally {
    finish();
  }
  await expect(page.getByRole("heading", { name: "Bentornato" })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => mock.requests.some(({ path }) => path.startsWith("/auth/v1/logout"))).toBe(true);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("sb-")))).toBe(false);
});

test("English confirmation and an unverified outcome leave the account open", async ({ page }) => {
  await cloudMock(page);
  await page.route(AUTH_ORIGIN + "/functions/v1/delete-account", (route) =>
    route.fulfill({ status: 401, json: { status: "unauthorized" } }));
  await page.goto("/");
  await signIn(page);
  await page.getByRole("combobox", { name: "Lingua" }).selectOption("en");
  await page.getByRole("button", { name: "Account menu" }).press("Enter");
  await page.getByRole("button", { name: "Account", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Permanently delete your account", { exact: true }).press("Enter");
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(dialog.getByRole("alert")).toContainText("The server did not confirm deletion");
  await expect(dialog).toBeVisible();
});

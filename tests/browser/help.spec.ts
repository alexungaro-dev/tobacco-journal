import { expect, test } from "@playwright/test";
import { cloudMock, openAccountMenu, signIn } from "./cloudMock";

test("public help supports keyboard disclosure, local search and both languages on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).origin));
  await page.goto("/");
  await page.getByRole("link", { name: "Guida all’utilizzo" }).click();
  await expect(page).toHaveURL(/#help$/);
  await expect(page.getByRole("heading", { name: "Guida all’utilizzo" })).toBeFocused();
  await expect(page.locator("details")).toHaveCount(9);
  await expect(page.locator("details[open]")).toHaveCount(0);

  const backup = page.locator("summary").filter({ hasText: "Backup e importazione" });
  await backup.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Un backup completo del database Supabase/)).toBeVisible();
  await expect(page.getByText(/Account scegli Esporta i miei dati.*64 MiB/)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText(/Un backup completo del database Supabase/)).toBeHidden();

  const search = page.getByRole("searchbox", { name: "Cerca nella guida" });
  await search.fill("umidita");
  await expect(page.locator("summary")).toHaveText("Sigari");
  await expect(page.getByText(/Filtra per formato o paese/)).toBeVisible();
  await search.fill("zzzzz");
  await expect(page.getByRole("status")).toHaveText("Nessun argomento trovato.");
  await search.clear();

  await page.locator("select.language").selectOption("en");
  await expect(page.getByRole("heading", { name: "Help", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search the guide" }).fill("database backup");
  await expect(page.locator("summary")).toHaveText("Backup and import");
  await expect(page.getByText(/A full Supabase database backup/)).toBeVisible();
  await expect(page.getByText(/Choose Export my data in Account.*64 MiB/)).toBeVisible();
  await page.getByRole("searchbox", { name: "Search the guide" }).fill("current password");
  await expect(page.locator("summary")).toHaveText("Account");
  await expect(page.getByText(/type DELETE and enter your current password/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Dashboard" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(new Set(requests)).toEqual(new Set([new URL(page.url()).origin]));

  await page.getByRole("searchbox").fill("tobacco disclaimer");
  await page.getByRole("link", { name: "Tobacco disclaimer" }).first().click();
  await expect(page).toHaveURL(/#disclaimer$/);
});

test("signed-in users open help from the Account menu and follow a catalogue link", async ({ page }) => {
  await cloudMock(page);
  await page.goto("/#dashboard");
  await signIn(page);
  await openAccountMenu(page);
  await page.getByRole("button", { name: "Guida all’utilizzo" }).click();
  await expect(page.getByRole("heading", { name: "Guida all’utilizzo" })).toBeFocused();
  await page.locator("summary").filter({ hasText: /^Pipe$/ }).click();
  await page.getByRole("link", { name: "Apri Pipe", exact: true }).click();
  await expect(page).toHaveURL(/#pipes$/);
  await expect(page.getByRole("heading", { name: "Le mie pipe" })).toBeVisible();
});

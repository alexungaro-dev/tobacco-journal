import { expect, test, type Page } from "@playwright/test";
import { cloudMock, openAccountMenu, signIn } from "./cloudMock";

const subtitle = "Your Personal Tobacco Compendium";

async function expectBrand(page: Page) {
  const header = page.getByRole("banner");
  await expect(header.getByText("Tobacodex", { exact: true })).toBeVisible();
  const tagline = header.getByText(subtitle, { exact: true });
  await expect(tagline).toBeInViewport({ ratio: 1 });
  await expect(tagline).toHaveAttribute("lang", "en");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

for (const width of [320, 1280]) {
  test(`Tobacodex is legible in Italian and English at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await cloudMock(page);
    await page.goto("/");
    const language = page.getByRole("banner").getByRole("combobox");
    const footer = page.getByRole("contentinfo");
    await expect(page.locator('meta[name="application-name"]')).toHaveAttribute("content", "Tobacodex");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", `Tobacodex — ${subtitle}`);

    await expectBrand(page);
    await expect(page).toHaveTitle("Tobacodex — Accedi");
    await expect(footer).toHaveAccessibleName("Informazioni legali di Tobacodex");

    await language.selectOption("en");
    await expectBrand(page);
    await expect(page).toHaveTitle("Tobacodex — Sign in");
    await expect(footer).toHaveAccessibleName("Tobacodex legal information");
    await expect(footer.getByText("Tobacodex", { exact: true })).toBeVisible();

    await language.selectOption("it");
    await signIn(page);
    await expect(page).toHaveTitle("Tobacodex — Dashboard");
    await expectBrand(page);
    await openAccountMenu(page);
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectBrand(page);
    await page.getByRole("dialog").getByRole("button", { name: "Chiudi" }).click();

    await language.selectOption("en");
    await expect(page).toHaveTitle("Tobacodex — Dashboard");
    await expectBrand(page);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectBrand(page);
  });
}

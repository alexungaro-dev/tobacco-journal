import { expect, test, type Page } from "@playwright/test";
import { cloudMock, openAccountMenu, signIn } from "./cloudMock";

const subtitle = "Your Personal Tobacco Compendium";

test("the book favicon stays the same when the language changes", async ({ page }) => {
  await page.goto("/");
  const icon = page.locator('link[rel="icon"]');
  await expect(icon).toHaveAttribute("href", "/favicon.png");
  await page.getByRole("combobox", { name: "Lingua" }).selectOption("en");
  await expect(icon).toHaveAttribute("href", "/favicon.png");
  const dimensions = await icon.evaluate(async (element: HTMLLinkElement) => {
    const image = new Image();
    image.src = element.href;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  expect(dimensions).toEqual([64, 64]);
});

async function expectBrand(page: Page, locale: "it" | "en", signedIn = false) {
  const header = page.getByRole("banner");
  const alt = signedIn
    ? { it: "Marchio Tobacodex", en: "Tobacodex wordmark" }
    : {
        it: "Tobacodex. Pipe, sigari, tabacchi. Diario, catalogo, guida.",
        en: "Tobacodex. Pipes, cigars, tobaccos. Journal, catalog, guide.",
      };
  const image = (signedIn ? header : page.getByRole("main")).getByRole("img", { name: alt[locale], exact: true });
  await expect(image).toBeInViewport({ ratio: 1 });
  const asset = signedIn ? `wordmark-${locale}.*\\.webp` : `logo-${locale}-(480|960).*\\.webp`;
  await expect.poll(() => image.evaluate((img: HTMLImageElement) =>
    img.complete && img.naturalWidth > 0 ? img.currentSrc : "",
  )).toMatch(new RegExp(asset));
  if (signedIn) {
    await expect(header.getByText("Tobacodex", { exact: true })).toHaveCount(0);
    await expect(page.locator(".auth-logo")).toHaveCount(0);
  } else {
    await expect(image).toHaveCSS("object-fit", "contain");
    await expect(image).toHaveCSS("border-radius", "0px");
    await expect(image).toHaveCSS("clip-path", "none");
    const { naturalRatio, displayedRatio, inset } = await image.evaluate((img: HTMLImageElement) => {
      const bounds = img.getBoundingClientRect();
      const frame = img.parentElement!.getBoundingClientRect();
      return {
        naturalRatio: img.naturalWidth / img.naturalHeight,
        displayedRatio: bounds.width / bounds.height,
        inset: Math.min(bounds.left - frame.left, bounds.top - frame.top, frame.right - bounds.right, frame.bottom - bounds.bottom),
      };
    });
    expect(naturalRatio).toBeCloseTo(1.5, 2);
    expect(displayedRatio).toBeCloseTo(naturalRatio, 2);
    expect(inset).toBeGreaterThanOrEqual(12);
  }
  const tagline = header.getByText(subtitle, { exact: true });
  await expect(tagline).toBeInViewport({ ratio: 1 });
  await expect(tagline).toHaveAttribute("lang", "en");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

for (const width of [320, 390, 768, 1280]) {
  test(`Tobacodex is legible in Italian and English at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await cloudMock(page);
    await page.goto("/");
    const initialDocument = await page.evaluate(() => performance.timeOrigin);
    const language = page.getByRole("banner").getByRole("combobox");
    const footer = page.getByRole("contentinfo");
    await expect(page.locator('meta[name="application-name"]')).toHaveAttribute("content", "Tobacodex");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", `Tobacodex — ${subtitle}`);

    await expectBrand(page, "it");
    await expect(page).toHaveTitle("Tobacodex — Accedi");
    await expect(footer).toHaveAccessibleName("Informazioni legali di Tobacodex");

    await language.selectOption("en");
    await expectBrand(page, "en");
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(initialDocument);
    await expect(page).toHaveTitle("Tobacodex — Sign in");
    await expect(footer).toHaveAccessibleName("Tobacodex legal information");
    await expect(footer.getByText("Tobacodex", { exact: true })).toBeVisible();

    await language.selectOption("it");
    await signIn(page);
    await expect(page).toHaveTitle("Tobacodex — Dashboard");
    await expectBrand(page, "it", true);
    await openAccountMenu(page);
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectBrand(page, "it", true);
    await page.getByRole("dialog").getByRole("button", { name: "Chiudi" }).click();

    await language.selectOption("en");
    await expect(page).toHaveTitle("Tobacodex — Dashboard");
    await expectBrand(page, "en", true);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(initialDocument);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectBrand(page, "en", true);
  });
}

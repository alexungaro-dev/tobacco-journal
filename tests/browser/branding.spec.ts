import { expect, test, type Page } from "@playwright/test";
import { cloudMock, openAccountMenu, signIn } from "./cloudMock";

const subtitles = {
  it: "Il tuo compendio personale del tabacco",
  en: "Your Personal Tobacco Compendium",
};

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
  if (signedIn) {
    const wordmark = header.getByText("Tobacodex", { exact: true });
    const controls = header.getByRole("combobox");
    await expect(wordmark).toHaveCount(1);
    await expect(wordmark).toBeInViewport({ ratio: 1 });
    await expect(wordmark).toHaveCSS("text-transform", "uppercase");
    await expect(header.getByRole("img")).toHaveCount(0);
    await expect(page.locator(".auth-logo")).toHaveCount(0);

    const markBounds = await wordmark.boundingBox();
    const controlsBounds = await controls.boundingBox();
    expect(markBounds!.x + markBounds!.width).toBeLessThan(controlsBounds!.x);
    expect(await wordmark.evaluate((mark) => mark.parentElement!.scrollWidth)).toBeLessThanOrEqual(
      await wordmark.evaluate((mark) => mark.parentElement!.clientWidth),
    );
  } else {
    const image = page.getByRole("main").getByRole("img", { name: "Tobacodex", exact: true });
    await expect(image).toBeInViewport({ ratio: 1 });
    await expect.poll(() => image.evaluate((img: HTMLImageElement) =>
      img.complete && img.naturalWidth > 0 ? img.currentSrc : "",
    )).toMatch(/logo-(480|720|960).*\.webp$/);
    await expect(image).toHaveCSS("object-fit", "contain");
    await expect(image).toHaveCSS("border-radius", "0px");
    await expect(image).toHaveCSS("clip-path", "none");
    const box = await image.boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(1.5, 2);
  }
  const tagline = page.getByText(subtitles[locale], { exact: true });
  await expect(tagline).toHaveCount(1);
  await expect(tagline).toBeInViewport({ ratio: 1 });
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(page.getByText(subtitles[locale === "it" ? "en" : "it"], { exact: true })).toHaveCount(0);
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
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", `Tobacodex — ${subtitles.en}`);

    await expectBrand(page, "it");
    await expect(page).toHaveTitle("Tobacodex — Accedi");
    await expect(footer).toHaveAccessibleName("Informazioni legali di Tobacodex");

    const logo = page.getByRole("main").getByRole("img", { name: "Tobacodex", exact: true });
    const initialLogo = await logo.evaluate((image: HTMLImageElement) => image.currentSrc);
    await language.selectOption("en");
    await expectBrand(page, "en");
    expect(await logo.evaluate((image: HTMLImageElement) => image.currentSrc)).toBe(initialLogo);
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

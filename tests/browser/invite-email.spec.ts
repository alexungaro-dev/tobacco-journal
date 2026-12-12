import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

test("bilingual email renders on mobile and links to activation and permanent login", async ({ page }) => {
  const html = readFileSync("supabase/templates/invite.html", "utf8")
    .replaceAll("{{ .SiteURL }}", "https://example.test")
    .replace("{{ .TokenHash }}", "c".repeat(56));
  await page.setViewportSize({ width: 320, height: 740 });
  await page.setContent(html);
  await expect(page.getByText(/Benvenuto in Tobacodex/).first()).toBeVisible();
  await expect(page.getByText(/Welcome to Tobacodex/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Attiva account/ })).toHaveAttribute(
    "href", "https://example.test/auth/invite#token_hash=" + "c".repeat(56) + "&type=invite",
  );
  await expect(page.getByRole("link").last()).toHaveAttribute("href", "https://example.test");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

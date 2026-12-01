import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

test("signed-out visitors see the Slice front page with Google sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Slice Consulting", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in with Google" })).toHaveAttribute(
    "href",
    "/api/auth/google/start",
  );
  await expect(page.getByRole("heading", { name: "Applications" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Slice OS home" })).toBeVisible();
  for (const [name, width, height] of [
    ["desktop", 1280, 960],
    ["mobile", 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(results.violations.map(({ id }) => id)).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`front-page-${name}.png`),
      fullPage: true,
    });
  }
});

test("signed-in people still land on the launcher", async ({ browser }) => {
  const context = await browser.newContext({
    extraHTTPHeaders: { "Cf-Access-Jwt-Assertion": await identityToken("visitor@example.test") },
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Applications", level: 1 })).toBeVisible();
    // The logo names the product once: the slice, then "Slice OS", and no second label.
    const logo = page.getByRole("banner").getByRole("link", { name: "Slice OS home" });
    // Two pictures, the slice then the words: both loaded, the words centred on the slice and
    // starting just inside its picture, where the slice is open.
    await expect(logo.locator("img")).toHaveCount(2);
    const fit = await logo.evaluate(async (link) => {
      const [slice, words] = [...link.querySelectorAll("img")];
      await Promise.all([slice.decode(), words.decode()]);
      const [a, b] = [slice.getBoundingClientRect(), words.getBoundingClientRect()];
      return {
        loaded: slice.naturalWidth > 0 && words.naturalWidth > 0,
        sliceHeight: a.height,
        offCentre: Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)),
        gap: b.left - a.right,
        wordsHeight: b.height,
      };
    });
    expect(fit.loaded).toBe(true);
    expect(fit.sliceHeight).toBe(32);
    expect(fit.offCentre).toBeLessThan(0.6);
    // The words start 7% of the slice's height inside its picture and are 31% as tall as it.
    expect(fit.gap).toBeGreaterThan(-3);
    expect(fit.gap).toBeLessThan(-1.7);
    expect(fit.wordsHeight).toBeGreaterThan(9.5);
    expect(fit.wordsHeight).toBeLessThan(10.5);
    await expect(page.getByText("App Launcher")).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath("header-desktop.png") });
    await expect(page.getByRole("link", { name: "Sign in with Google" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

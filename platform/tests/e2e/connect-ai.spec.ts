import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  agentInstructions,
  agentMessage,
  connectionAddress,
} from "../../src/connect-ai/instructions";
import { TOUR_SEEN_KEY } from "../../src/connect-ai/tour";
import { identityToken } from "./identity";

test("consultants can find, copy and read honest AI setup guidance on desktop and mobile", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // Nothing in the side bar or under the app list is called Build with AI: the page is reached
  // from the AI button at the foot of the side bar (tests/e2e/membership.spec.ts follows it).
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Build with AI", exact: true })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Project resources" })).toHaveCount(0);
  await page.goto("/connect-ai");
  await expect(page.getByRole("heading", { name: "Build with AI", exact: true })).toBeVisible();
  // Three parts in order: connect the AI, build with it, and use a skill someone else wrote.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "1. Connect your AI",
    "2. Build with your AI",
    "3. Use a skill",
    "You stay in control",
  ]);
  await expect(page.getByText("Awaiting platform setup", { exact: true })).toBeVisible();
  // What a person is shown is one line that points their AI at the guide.
  const message = page.getByLabel("Message for your AI", { exact: true });
  await expect(message).toHaveValue(agentMessage);
  await page.getByRole("button", { name: "Copy the message", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").first()).toHaveText("Copied. Paste it into your AI app.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(agentMessage);
  // Doing it by hand, and the long message, are there for whoever needs them, and closed.
  await expect(page.getByRole("link", { name: "Open your account", exact: true })).toBeHidden();
  await page.getByText("Set it up yourself", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Open your account", exact: true })).toHaveAttribute(
    "href",
    "/account",
  );
  await page.getByRole("button", { name: "Copy server address" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(connectionAddress);
  await page.getByText("If your AI cannot open links", { exact: true }).click();
  await page.getByRole("button", { name: "Copy the whole message" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(agentInstructions);
  await expect(page.getByRole("link", { name: /the setup guide/ })).toHaveAttribute(
    "href",
    /github.com\/sliceconsultingsu\/slice-launcher\/blob\/main\/docs\/connect-your-ai.md$/,
  );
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
    expect(
      results.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map((node) => node.target),
      })),
    ).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`connect-ai-${name}.png`),
      fullPage: true,
    });
  }
  // Browser restrictions must leave a usable manual copy path instead of claiming success.
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Blocked by browser");
        },
      },
    }),
  );
  await page.getByRole("button", { name: "Copy the message", exact: true }).click();
  await expect(page.getByRole("status").first()).toContainText("copy it manually");
  await expect(message).toHaveValue(agentMessage);
  await expect(message).toHaveAttribute("readonly", "");
  // The side bar is the same as on the launcher: its tabs lead back there.
  const bar = page.getByRole("navigation", { name: "Which apps to show" });
  await expect(bar.getByRole("link")).toHaveText([
    /All apps/,
    /Your apps/,
    /Slice apps/,
    /Shared with you/,
  ]);
  await bar.getByRole("link", { name: /All apps/ }).click();
  // This visitor is not signed in, so home shows the front page instead of the launcher.
  await expect(page.getByRole("heading", { name: "Slice Consulting", level: 1 })).toBeVisible();
});

test("the walkthrough for connecting an AI steps through, can be left, and is always there", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/connect-ai");
  const tour = page.getByRole("dialog", { name: "Connect your AI" });
  await expect(tour).toBeHidden();
  await page.getByRole("button", { name: "Open the walkthrough", exact: true }).click();
  await expect(tour.getByText("Step 1 of 4", { exact: true })).toBeVisible();
  // The steps are a list, and the one a person is on is marked for a screen reader.
  await expect(
    tour.getByRole("listitem").filter({ hasText: "Choose your AI app" }),
  ).toHaveAttribute("aria-current", "step");
  // What a step says follows the AI app that was chosen.
  await tour.getByLabel("ChatGPT", { exact: true }).check();
  await tour.getByRole("button", { name: "Next", exact: true }).click();
  await expect(tour.getByRole("heading", { name: "Add Slice to ChatGPT", level: 3 })).toBeFocused();
  await expect(tour.getByText("Choose Add custom MCP server.", { exact: false })).toBeVisible();
  await tour.getByRole("button", { name: "Copy address", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(connectionAddress);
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
    expect(
      results.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map((node) => node.target),
      })),
    ).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`connect-ai-tour-${name}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 960 });
  await tour.getByRole("button", { name: "Next", exact: true }).click();
  await expect(tour.getByRole("heading", { name: "Sign in and choose Allow" })).toBeVisible();
  await tour.getByRole("button", { name: "Back", exact: true }).click();
  await expect(tour.getByRole("heading", { name: "Add Slice to ChatGPT" })).toBeVisible();
  await tour.getByRole("button", { name: "Next", exact: true }).click();
  await tour.getByRole("button", { name: "Next", exact: true }).click();
  // Connecting is switched off in this test run, so the last step says it cannot see it.
  await expect(tour.getByRole("heading", { name: "Check it worked" })).toBeVisible();
  await expect(tour.getByRole("status").last()).toHaveText(
    "Slice OS cannot see connections from here right now.",
  );
  await expect(tour.getByRole("button", { name: "Skip for now" })).toBeHidden();
  await tour.getByRole("button", { name: "Done", exact: true }).click();
  await expect(tour).toBeHidden();
  // Leaving it is remembered in this browser, and the address that opens it still does.
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), TOUR_SEEN_KEY))
    .toBe("seen");
  await page.goto("/connect-ai#walkthrough");
  await expect(tour.getByText("Step 1 of 4", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toBeHidden();
  await page.getByRole("button", { name: "Open the walkthrough", exact: true }).click();
  await tour.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect(tour).toBeHidden();
});

test("the walkthrough opens once by itself for a member with no AI connected", async ({
  browser,
}) => {
  // Several page loads, and a wait for the walkthrough's own five-second check.
  test.slow();
  const context = await browser.newContext({
    extraHTTPHeaders: { "Cf-Access-Jwt-Assertion": await identityToken("visitor@example.test") },
  });
  try {
    const page = await context.newPage();
    const tour = page.getByRole("dialog", { name: "Connect your AI" });
    // Where connecting is switched off, as in this test run, nothing opens by itself.
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(tour).toBeHidden();
    expect(await page.evaluate((key) => localStorage.getItem(key), TOUR_SEEN_KEY)).toBeNull();
    // With connecting switched on and no AI connected, it opens on the home page.
    let connections: unknown[] = [];
    await page.route("**/api/membership/connections", (route) =>
      route.fulfill({ json: { enabled: true, connections } }),
    );
    await page.reload();
    await expect(tour.getByText("Step 1 of 4", { exact: true })).toBeVisible();
    await tour.getByRole("button", { name: "Skip for now", exact: true }).click();
    await expect(tour).toBeHidden();
    // Only once: the same browser is not shown it again.
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(tour).toBeHidden();
    // Opened by hand, the last step notices a connection by itself.
    await page.goto("/connect-ai#walkthrough");
    for (let step = 0; step < 3; step++)
      await tour.getByRole("button", { name: "Next", exact: true }).click();
    await expect(tour.getByRole("status")).toContainText("Waiting for your AI to connect.");
    const soon = new Date(Date.now() + 86_400_000 * 30).toISOString();
    connections = [
      {
        id: "c1",
        name: "Claude",
        hostedAI: true,
        connectedAt: new Date().toISOString(),
        lastUsedAt: new Date().toISOString(),
        tokenExpiresAt: soon,
        lapsesAt: soon,
      },
    ];
    await expect(tour.getByText("Your AI is connected.", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    // Every step is ticked once the connection is there and the person is on the last one. Back
    // on the first step nothing is ticked, the last one included: it is not marked early.
    const ticked = tour.locator("li[data-done]");
    await expect(ticked).toHaveCount(4);
    for (let step = 0; step < 3; step++)
      await tour.getByRole("button", { name: "Back", exact: true }).click();
    await expect(tour.getByText("Step 1 of 4", { exact: true })).toBeVisible();
    await expect(ticked).toHaveCount(0);
  } finally {
    await context.close();
  }
});

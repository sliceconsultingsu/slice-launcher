import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  agentInstructions,
  agentMessage,
  connectionAddress,
} from "../../src/connect-ai/instructions";

test("consultants can find, copy and read honest AI setup guidance on desktop and mobile", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("link", { name: "Build with AI", exact: true }).click();
  await expect(page).toHaveURL(/\/connect-ai$/);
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
  await page.getByRole("link", { name: "Applications", exact: true }).click();
  // This visitor is not signed in, so home shows the front page instead of the launcher.
  await expect(page.getByRole("heading", { name: "Slice Consulting", level: 1 })).toBeVisible();
});

import { test, expect, type Browser, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

async function signedPage(browser: Browser, email: string) {
  const context = await browser.newContext({
    extraHTTPHeaders: { "Cf-Access-Jwt-Assertion": await identityToken(email) },
  });
  const page = await context.newPage();
  await page.goto("/account");
  return { context, page };
}
async function accessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
  ).toEqual([]);
}
async function saveAccess(page: Page) {
  await page.getByRole("button", { name: "Save access", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Changes saved.");
}
test("onboarding, approval, persistent profile, permission changes, revocation and suspension", async ({
  browser,
}) => {
  const { context: memberContext, page: member } = await signedPage(browser, "member@example.test");
  const { context: ownerContext, page: owner } = await signedPage(browser, "owner@example.test");
  try {
    await expect(member.getByRole("heading", { name: "Create your member profile" })).toBeVisible();
    await accessible(member);
    await member.getByRole("button", { name: "Continue", exact: true }).click();
    // The account opens on the overview, which says what is missing and leads to the profile.
    const tabs = (page: Page) =>
      page.getByRole("navigation", { name: "Account sections" }).getByRole("button");
    await expect(tabs(member)).toHaveText(["Overview", "My profile"]);
    await expect(member.getByRole("heading", { name: "About you" })).toBeVisible();
    await member.getByRole("button", { name: "Add your details" }).click();
    await expect(member).toHaveURL(/\/account#profile$/);
    await expect(member.getByText("Pending approval", { exact: true })).toBeVisible();
    await expect(member.getByRole("button", { name: "Members", exact: true })).toHaveCount(0);
    expect((await memberContext.request.get("/api/membership?view=history")).status()).toBe(403);
    const pending = await (await memberContext.request.get("/api/membership")).json();
    expect(
      (
        await memberContext.request.post("/api/membership", {
          headers: { origin: new URL(member.url()).origin },
          data: {
            revision: pending.revision,
            command: { type: "level.save", name: "Escalation", permissions: ["members.manage"] },
          },
        })
      ).status(),
    ).toBe(403);
    await member.getByLabel("Name", { exact: true }).fill("Synthetic Member");
    await member.getByLabel("Role", { exact: true }).fill("Consultant");
    await member.getByLabel("Phone").fill("+1 (315) 555-0100");
    await member.getByLabel("University").fill("Syracuse University");
    await member.getByLabel("School", { exact: true }).fill("Whitman");
    await member.getByLabel("Major").fill("Finance");
    await member.getByRole("combobox", { name: /^Year/ }).selectOption("Junior");
    await member.getByLabel("Semester you joined the firm").selectOption({ index: 1 });
    await member.getByLabel("Graduation semester").selectOption({ index: 5 });
    await member.getByLabel(/^Skills/).fill("Excel, SQL, excel");
    await member.getByRole("button", { name: "Save profile" }).click();
    await expect(member.getByRole("status")).toHaveText("Changes saved.");
    // A reload stays on the tab that was open.
    await member.reload();
    await expect(member.getByLabel("Name", { exact: true })).toHaveValue("Synthetic Member");
    await expect(member.getByLabel(/^Skills/)).toHaveValue("Excel, SQL");
    await member.setViewportSize({ width: 390, height: 844 });
    await accessible(member);
    await member.screenshot({
      path: test.info().outputPath("account-profile-mobile.png"),
      fullPage: true,
    });
    await member.setViewportSize({ width: 1280, height: 720 });
    await member.screenshot({
      path: test.info().outputPath("account-profile-desktop.png"),
      fullPage: true,
    });
    // The overview repeats it back, with what the person did.
    await tabs(member).filter({ hasText: "Overview" }).click();
    await expect(member.getByText("+1 (315) 555-0100")).toBeVisible();
    await expect(member.getByText("Excel, SQL", { exact: true })).toBeVisible();
    await expect(member.getByText("Updated your profile")).toBeVisible();
    await expect(member.getByRole("button", { name: "Edit profile" })).toBeVisible();
    await accessible(member);
    await member.screenshot({
      path: test.info().outputPath("account-overview-desktop.png"),
      fullPage: true,
    });
    await member.setViewportSize({ width: 390, height: 844 });
    await accessible(member);
    expect(
      await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await member.screenshot({
      path: test.info().outputPath("account-overview-mobile.png"),
      fullPage: true,
    });
    await member.setViewportSize({ width: 1280, height: 720 });
    await tabs(member).filter({ hasText: "My profile" }).click();
    await expect(member.getByLabel("Email", { exact: true })).toHaveAttribute("readonly", "");
    await accessible(member);

    await owner.getByRole("button", { name: "Continue", exact: true }).click();
    // An active member also has the tab for what their AI is connected to, with the way to
    // the page about building with it. A link to the account can open that tab.
    await expect(tabs(owner).first()).toHaveText("Overview");
    await tabs(owner).filter({ hasText: "Connected apps" }).click();
    // The list itself appears once AI connections are switched on, which this harness leaves off.
    await expect(owner.getByRole("heading", { name: "Build with AI" })).toBeVisible();
    await expect(owner.getByRole("link", { name: "Build with your AI" })).toHaveAttribute(
      "href",
      "/connect-ai#make-an-app",
    );
    await accessible(owner);
    await owner.screenshot({ path: test.info().outputPath("account-connected-desktop.png") });
    await owner.goto("/");
    await owner.goto("/account#connected-apps");
    await expect(owner.getByRole("heading", { name: "Build with AI" })).toBeVisible();
    // A Slice admin is shown what the member said about themselves.
    const asAdmin = await (await ownerContext.request.get("/api/membership")).json();
    expect(
      asAdmin.members.find((m: { email: string }) => m.email === "member@example.test").details,
    ).toMatchObject({ phone: "+1 (315) 555-0100", skills: ["Excel", "SQL"] });
    await tabs(owner).filter({ hasText: "My profile" }).click();
    await expect(owner.getByLabel("Your organization role")).toHaveText("Slice admin");
    await accessible(owner);
    await owner.screenshot({ path: test.info().outputPath("owner-desktop.png"), fullPage: true });
    await owner.setViewportSize({ width: 390, height: 844 });
    await accessible(owner);
    await owner.screenshot({ path: test.info().outputPath("owner-mobile.png"), fullPage: true });
    await owner.setViewportSize({ width: 1280, height: 720 });
    await owner.getByRole("button", { name: "Members", exact: true }).click();
    await owner.getByRole("button", { name: /Synthetic Member member@example.test/ }).click();
    await owner.getByRole("combobox", { name: /^Status/ }).selectOption("active");
    await owner.getByRole("combobox", { name: /^Base access level/ }).selectOption("member");
    await accessible(owner);
    await saveAccess(owner);
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(member.getByText("active", { exact: true })).toBeVisible();
    await expect(member.getByLabel("Your organization role")).toHaveText("Member");
    await member.screenshot({ path: test.info().outputPath("member-desktop.png"), fullPage: true });
    await expect(member.getByRole("button", { name: "Access levels", exact: true })).toHaveCount(0);
    await expect(member.getByRole("button", { name: "Activity", exact: true })).toHaveCount(0);
    const ordinary = await (await memberContext.request.get("/api/membership")).json();
    for (const command of [
      { type: "level.save", name: "Escalation", permissions: ["members.manage"] },
      { type: "member.add", email: "forbidden@example.test", name: "Forbidden", levelId: "member" },
    ]) {
      expect(
        (
          await memberContext.request.post("/api/membership", {
            headers: { origin: new URL(member.url()).origin },
            data: { revision: ordinary.revision, command },
          })
        ).status(),
      ).toBe(403);
    }
    expect((await memberContext.request.get("/api/membership?view=history")).status()).toBe(403);
    await member.getByRole("button", { name: "Members", exact: true }).click();
    await expect(member.getByRole("button", { name: "Add member", exact: true })).toHaveCount(0);
    await expect(member.getByText("Synthetic Member", { exact: true })).toBeVisible();
    expect(
      (await (await memberContext.request.get("/api/membership")).json()).members.every(
        (entry: Record<string, unknown>) => !("email" in entry),
      ),
    ).toBe(true);

    await owner.getByRole("button", { name: "Access levels", exact: true }).click();
    await owner.getByRole("button", { name: "Create access level", exact: true }).click();
    await owner.getByLabel("Name", { exact: true }).fill("History reader");
    await owner.getByLabel("View member directory", { exact: true }).check();
    await owner.getByLabel("View access history", { exact: true }).check();
    await owner.getByRole("button", { name: "Create access level", exact: true }).last().click();
    await expect(owner.getByRole("status")).toHaveText("Changes saved.");
    await owner.getByRole("button", { name: "Members", exact: true }).click();
    await owner.getByRole("button", { name: /Synthetic Member member@example.test/ }).click();
    await owner
      .getByRole("combobox", { name: /^Base access level/ })
      .selectOption({ label: "History reader" });
    await saveAccess(owner);
    expect((await memberContext.request.get("/api/membership?view=history")).status()).toBe(200);
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    await member.getByRole("button", { name: "Activity", exact: true }).click();
    await expect(member.getByRole("heading", { name: "Recent activity" })).toBeVisible();
    // The member saved their own profile earlier. That edit stays out of view until asked for.
    const activity = member.locator(".activity-list");
    await expect(activity.getByText("member update").first()).toBeVisible();
    await expect(activity.getByText("profile update")).toHaveCount(0);
    await member.getByLabel("Include profile edits").check();
    await expect(activity.getByText("profile update").first()).toBeVisible();
    await expect(member.getByRole("button", { name: "Show older activity" })).toHaveCount(0);

    await owner.locator('input[name="deny"][value="audit.read"]').check();
    await saveAccess(owner);
    expect((await memberContext.request.get("/api/membership?view=history")).status()).toBe(403);
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(member.getByRole("button", { name: "Activity", exact: true })).toHaveCount(0);
    await owner.getByRole("combobox", { name: /^Status/ }).selectOption("suspended");
    await saveAccess(owner);
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    // The tab they were on is gone, so they are back on the overview; their profile is locked.
    await expect(member.getByRole("heading", { name: "About you" })).toBeVisible();
    await tabs(member).filter({ hasText: "My profile" }).click();
    await expect(member.getByRole("button", { name: "Save profile" })).toBeDisabled();
    await expect(member.getByRole("button", { name: "Members", exact: true })).toHaveCount(0);
    const suspended = await (await memberContext.request.get("/api/membership")).json();
    expect(suspended.permissions).toEqual([]);
    expect(
      (
        await memberContext.request.post("/api/membership", {
          headers: { origin: new URL(member.url()).origin },
          data: {
            revision: suspended.revision,
            command: { type: "profile.update", name: "Unauthorized", title: "" },
          },
        })
      ).status(),
    ).toBe(403);
    await member.getByRole("link", { name: "Applications", exact: true }).click();
    await expect(member.getByRole("heading", { name: "Applications", exact: true })).toBeVisible();
    await accessible(member);
    await member.getByRole("link", { name: /Synthetic Member/ }).click();
    // The account says so on whichever tab it opens.
    await expect(member.getByText("Your access has been suspended.")).toBeVisible();

    // Removal asks for confirmation, deletes the record, and leaves the person free to ask again.
    await owner.getByRole("button", { name: "Remove member", exact: true }).click();
    await accessible(owner);
    await owner.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(owner.getByRole("button", { name: /member@example.test/ })).toHaveCount(1);
    await owner.getByRole("button", { name: "Remove member", exact: true }).click();
    await owner.getByRole("button", { name: /^Yes, remove Synthetic Member/ }).click();
    await expect(owner.getByRole("status")).toHaveText("Changes saved.");
    await expect(owner.getByRole("button", { name: /member@example.test/ })).toHaveCount(0);
    await expect(owner.getByRole("button", { name: "Remove member", exact: true })).toHaveCount(0);
    expect(await (await memberContext.request.get("/api/membership")).json()).toEqual({
      needsEnrollment: true,
    });
  } finally {
    await Promise.allSettled([memberContext.close(), ownerContext.close()]);
  }
});
test("unsigned, tampered and service identities cannot read membership or protected views", async ({
  browser,
  request,
  page,
}) => {
  expect((await request.get("/api/membership")).status()).toBe(401);
  const valid = await identityToken("tampered@example.test");
  for (const token of [
    "unsigned",
    valid.slice(0, -10) + "xxxxxxxxxx",
    await identityToken("service@example.test", { common_name: "synthetic-service" }),
  ]) {
    expect(
      (
        await request.get("/api/membership?view=history", {
          headers: { "Cf-Access-Jwt-Assertion": token },
        })
      ).status(),
    ).toBe(401);
  }
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Sign in to Slice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Members", exact: true })).toHaveCount(0);
  await accessible(page);
  const { context, page: unrelated } = await signedPage(browser, "unrelated@example.test");
  await expect(
    unrelated.getByRole("heading", { name: "Create your member profile" }),
  ).toBeVisible();
  await context.close();
});

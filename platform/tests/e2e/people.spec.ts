import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

// An app's owners on its card, and one person's profile, with invented people: a Slice admin,
// Morgan (who owns the alumni directory) and Olive (an ordinary member it is shared with).
async function signIn(browser: Browser, email: string) {
  const context = await browser.newContext({
    extraHTTPHeaders: { "Cf-Access-Jwt-Assertion": await identityToken(email) },
  });
  return { context, page: await context.newPage() };
}
async function send(context: BrowserContext, command: unknown) {
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const current = await (await context.request.get("/api/membership")).json();
  const response = await context.request.post("/api/membership", {
    headers: { origin },
    data: { revision: current.revision, command },
  });
  expect(response.status(), JSON.stringify(command)).toBe(200);
  return response.json();
}
/** Joins as this person, says who they are, and has the admin approve them. */
async function member(
  admin: BrowserContext,
  context: BrowserContext,
  profile: { name: string; title: string; phone?: string },
) {
  const joined = await send(context, { type: "join" });
  await send(context, {
    type: "profile.update",
    name: profile.name,
    title: profile.title,
    details: {
      phone: profile.phone ?? "",
      university: "Syracuse University",
      school: "",
      major: "Finance",
      year: "Junior",
      joinedSemester: "",
      graduationSemester: "",
      skills: ["Excel"],
    },
  });
  await send(admin, {
    type: "member.update",
    id: joined.me.id,
    status: "active",
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
  });
  return joined.me.id as string;
}
async function accessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
  ).toEqual([]);
}
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a member sees who owns an app on its card and opens that person's profile", async ({
  browser,
}) => {
  const admin = await signIn(browser, "owner@example.test");
  const morgan = await signIn(browser, "morgan@example.test");
  const olive = await signIn(browser, "olive@example.test");
  try {
    await send(admin.context, { type: "join" });
    const morganId = await member(admin.context, morgan.context, {
      name: "Morgan Example",
      title: "Project manager",
      phone: "+1 (315) 555-0142",
    });
    const oliveId = await member(admin.context, olive.context, {
      name: "Olive Example",
      title: "Consultant",
    });
    await send(admin.context, {
      type: "app.update",
      id: "alumni",
      visibility: "private",
      managers: [morganId],
      people: [{ memberId: oliveId, powers: [] }],
    });

    // On the card: Morgan's letter in the lower right corner, with nothing else said until it is
    // pointed at or focused.
    await olive.page.setViewportSize({ width: 1280, height: 720 });
    await olive.page.goto("/");
    const card = olive.page.locator(".app-card", { hasText: "Alumni directory" });
    const owners = card.getByRole("list", { name: "Owners of Alumni directory" });
    const icon = owners.getByRole("link");
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveAttribute("href", `/people/${morganId}`);
    // Read out as who she is, her role, what she is on the app, and where the link goes.
    await expect(icon).toHaveAccessibleName(
      /^Morgan Example ?\. Project manager ?\. Owner ?\. View profile$/,
    );
    const note = card.locator(".owner-note");
    const noteBox = () => note.boundingBox().then((box) => box!);
    expect((await noteBox()).width).toBeLessThan(2);
    const within = (await card.boundingBox())!;
    const avatar = (await card.locator(".owner-avatar").boundingBox())!;
    expect(Math.round(avatar.width)).toBe(32);
    // It sits in the card's lower right corner, inside the card's padding.
    expect(within.x + within.width - (avatar.x + avatar.width)).toBeCloseTo(25, 0);
    expect(within.y + within.height - (avatar.y + avatar.height)).toBeCloseTo(25, 0);

    await icon.hover();
    await expect.poll(async () => (await noteBox()).width).toBeGreaterThan(100);
    await expect(note).toContainText("Morgan Example");
    await expect(note).toContainText("Project manager");
    await expect(note).toContainText("View profile");
    // The note opens upward and stays inside its card.
    const shown = await noteBox();
    expect(shown.x).toBeGreaterThanOrEqual(within.x);
    expect(shown.x + shown.width).toBeLessThanOrEqual(within.x + within.width);
    expect(shown.y).toBeGreaterThanOrEqual(within.y);
    expect(shown.y + shown.height).toBeLessThanOrEqual(avatar.y);
    await accessible(olive.page);
    await olive.page.screenshot({ path: test.info().outputPath("owner-note-desktop.png") });
    // Escape puts the note away, and moving off and on again brings it back.
    await olive.page.keyboard.press("Escape");
    await expect.poll(async () => (await noteBox()).width).toBeLessThan(2);
    await olive.page.mouse.move(0, 0);
    // Keyboard focus shows it too.
    await icon.focus();
    await expect.poll(async () => (await noteBox()).width).toBeGreaterThan(100);
    await olive.page.keyboard.press("Escape");
    await expect.poll(async () => (await noteBox()).width).toBeLessThan(2);
    // It stays away until focus has left the icon and come back.
    await icon.blur();
    // The card still opens its app from its name.
    await expect(card.getByRole("link", { name: "Alumni directory" })).toHaveAttribute(
      "href",
      "/apps/alumni",
    );
    // What can be pressed is at least 44px tall, though the icon is 32px.
    const target = await icon.evaluate((link) => {
      const box = link.getBoundingClientRect();
      const hit = getComputedStyle(link, "::before");
      return box.height - parseFloat(hit.top) - parseFloat(hit.bottom);
    });
    expect(target).toBeGreaterThanOrEqual(44);

    // On a phone the card keeps the icon, and nothing scrolls sideways.
    await olive.page.setViewportSize({ width: 390, height: 844 });
    await expect(icon).toBeVisible();
    expect(await sideways(olive.page)).toBe(0);
    await icon.focus();
    await expect.poll(async () => (await noteBox()).width).toBeGreaterThan(100);
    const onPhone = await noteBox();
    expect(onPhone.x).toBeGreaterThanOrEqual(0);
    expect(onPhone.x + onPhone.width).toBeLessThanOrEqual(390);
    expect(await sideways(olive.page)).toBe(0);
    await accessible(olive.page);
    await olive.page.screenshot({ path: test.info().outputPath("owner-note-mobile.png") });
    await olive.page.setViewportSize({ width: 1280, height: 720 });

    // The icon opens Morgan's profile: her name, role and the app, and nothing she said about
    // herself.
    await icon.click();
    await expect(olive.page).toHaveURL(new RegExp(`/people/${morganId}$`));
    await expect(olive.page.getByRole("heading", { level: 1 })).toHaveText("Morgan Example");
    await expect(olive.page.getByRole("link", { name: "Slice OS home" })).toBeVisible();
    const main = olive.page.getByRole("main");
    await expect(main.getByText("Project manager", { exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: "Alumni directory" })).toHaveAttribute(
      "href",
      "/apps/alumni",
    );
    await expect(main).not.toContainText("555");
    await expect(main).not.toContainText("@");
    await expect(main).not.toContainText("Syracuse");
    await expect(main.getByRole("link", { name: "Edit profile" })).toHaveCount(0);
    await accessible(olive.page);
    await olive.page.screenshot({
      path: test.info().outputPath("profile-member-desktop.png"),
      fullPage: true,
    });
    await olive.page.setViewportSize({ width: 390, height: 844 });
    expect(await sideways(olive.page)).toBe(0);
    await accessible(olive.page);
    await olive.page.screenshot({
      path: test.info().outputPath("profile-member-mobile.png"),
      fullPage: true,
    });
    await olive.page.setViewportSize({ width: 1280, height: 720 });
    // The server never sent it: what Olive is told about Morgan holds no phone or address.
    const olivesView = JSON.stringify(
      await (await olive.context.request.get("/api/membership")).json(),
    );
    expect(olivesView).not.toContain("555-0142");
    expect(olivesView).not.toContain("morgan@example.test");

    // Her own profile says it is hers, shows all of it, and leads to where she changes it.
    await olive.page.goto(`/people/${oliveId}`);
    await expect(olive.page.getByRole("heading", { level: 1 })).toHaveText("Olive Example");
    await expect(main.getByText("olive@example.test")).toBeVisible();
    await expect(main.getByText("Only you and Slice admins see the rest.")).toBeVisible();
    await main.getByRole("link", { name: "Edit profile" }).click();
    await expect(olive.page).toHaveURL(/\/account#profile$/);
    await expect(olive.page.getByLabel("Name", { exact: true })).toHaveValue("Olive Example");
    // The member directory opens a person's profile too.
    await olive.page.getByRole("button", { name: "Members", exact: true }).click();
    await olive.page.getByRole("link", { name: /Morgan Example/ }).click();
    await expect(olive.page).toHaveURL(new RegExp(`/people/${morganId}$`));

    // An address that is nobody she can see says who can be seen, and nothing else.
    await olive.page.goto("/people/not-a-member");
    await expect(olive.page.getByRole("heading", { level: 1 })).toHaveText("Profile not available");
    await accessible(olive.page);

    // A Slice admin sees what Morgan said about herself, and reaches her profile from the
    // member's settings and from the app's page.
    await admin.page.goto("/account#members");
    await admin.page.getByRole("button", { name: /Morgan Example/ }).click();
    await admin.page.getByRole("link", { name: "View profile" }).click();
    await expect(admin.page).toHaveURL(new RegExp(`/people/${morganId}$`));
    const adminMain = admin.page.getByRole("main");
    await expect(adminMain.getByText("+1 (315) 555-0142")).toBeVisible();
    await expect(adminMain.getByText("morgan@example.test")).toBeVisible();
    await expect(
      adminMain.getByText("Only this person and Slice admins see the rest."),
    ).toBeVisible();
    await accessible(admin.page);
    await admin.page.screenshot({
      path: test.info().outputPath("profile-admin-desktop.png"),
      fullPage: true,
    });
    await admin.page.goto("/about/alumni");
    await admin.page
      .locator(".about-summary")
      .getByRole("link", { name: "Morgan Example" })
      .click();
    await expect(admin.page).toHaveURL(new RegExp(`/people/${morganId}$`));

    // Signed out, the page offers sign-in and names nobody.
    const visitor = await browser.newContext();
    const anyone = await visitor.newPage();
    await anyone.goto(`/people/${morganId}`);
    await expect(anyone.getByRole("link", { name: /Sign in with Google/ })).toBeVisible();
    await expect(anyone.getByRole("main")).not.toContainText("Morgan");
    await visitor.close();
  } finally {
    await admin.context.close();
    await morgan.context.close();
    await olive.context.close();
  }
});

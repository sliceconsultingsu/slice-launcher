import {
  test,
  expect,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

// App settings end to end, with invented people: an owner, Morgan (who comes to run the app)
// and Olive (an ordinary member).
const POWER = "Manage the example records";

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
/** Joins as this person, names them, and has the owner approve them. */
async function member(owner: BrowserContext, context: BrowserContext, name: string) {
  const joined = await send(context, { type: "join" });
  await send(context, { type: "profile.update", name, title: "Consultant" });
  await send(owner, {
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
/** Where the note beside the word Private is drawn; 1px wide while it is put away. */
const noteBox = (hint: Locator) =>
  hint.locator(".private-hint-note").evaluate((note) => {
    const { left, right, width } = note.getBoundingClientRect();
    return { left, right, width };
  });

async function accessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
  ).toEqual([]);
}
async function saved(page: Page) {
  await expect(page.getByRole("status")).toHaveText("Changes saved.");
}

test("a Slice admin opens an app to everyone, then to named people, and hands it to an owner", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const morgan = await signIn(browser, "morgan@example.test");
  const olive = await signIn(browser, "olive@example.test");
  try {
    await send(owner.context, { type: "join" });
    const morganId = await member(owner.context, morgan.context, "Morgan Example");
    await member(owner.context, olive.context, "Olive Example");
    // Start from an app nobody has been given.
    await send(owner.context, {
      type: "app.update",
      id: "example",
      visibility: "private",
      managers: [],
      people: [],
    });

    // A member with no apps sees none, and is told who to ask on the app's page.
    await olive.page.goto("/");
    await expect(olive.page.getByText("No apps have been shared with you yet.")).toBeVisible();
    await expect(olive.page.getByRole("link", { name: /^Open/ })).toHaveCount(0);
    await accessible(olive.page);
    await olive.page.goto("/about/example");
    await expect(olive.page.getByText("This app is private.")).toBeVisible();
    await expect(olive.page.getByText("Ask a Slice admin for access.")).toBeVisible();
    await expect(olive.page.getByRole("heading", { name: "Manage this app" })).toHaveCount(0);
    await accessible(olive.page);
    expect((await olive.context.request.get("/api/membership")).status()).toBe(200);

    // The owner opens it to everyone, after being told how many people that reaches.
    await owner.page.goto("/about/example");
    await expect(owner.page.getByRole("heading", { name: "Manage this app" })).toBeVisible();
    await accessible(owner.page);
    await owner.page.screenshot({
      path: test.info().outputPath("app-page-owner-desktop.png"),
      fullPage: true,
    });
    await owner.page.getByRole("radio", { name: /^Public/ }).check();
    await owner.page.getByRole("button", { name: "Save changes" }).click();
    await expect(owner.page.getByRole("alert")).toContainText(
      /This opens Example app to all \d+ active members/,
    );
    await accessible(owner.page);
    await owner.page.getByRole("button", { name: "Cancel" }).click();
    await expect(owner.page.getByRole("button", { name: "Save changes" })).toBeVisible();
    await owner.page.getByRole("button", { name: "Save changes" }).click();
    await owner.page.getByRole("button", { name: "Open to everyone" }).click();
    await saved(owner.page);
    await expect(owner.page.getByText(/^Public · Managed by Slice's admins/)).toBeVisible();

    await olive.page.goto("/");
    await expect(olive.page.getByRole("heading", { name: "Example app" })).toBeVisible();
    await expect(
      olive.page.getByRole("link", { name: "Example app", exact: true }),
    ).toHaveAttribute("href", "/apps/example");
    // Its guide is behind the card's three dots; she does not run it, so there are no settings.
    await olive.page.getByRole("button", { name: "More for Example app" }).click();
    await expect(olive.page.getByRole("button", { name: "Settings for Example app" })).toHaveCount(
      0,
    );
    await olive.page.getByRole("button", { name: "Details for Example app" }).click();
    const details = olive.page.getByRole("dialog", { name: "Example app" });
    await expect(
      details.getByText("Public · Managed by Slice's admins · Open to every member."),
    ).toBeVisible();
    await accessible(olive.page);
    await details.getByRole("button", { name: "Close" }).click();
    await expect(details).toHaveCount(0);
    await accessible(olive.page);
    await olive.page.screenshot({
      path: test.info().outputPath("launcher-member-desktop.png"),
      fullPage: true,
    });

    // The app's own pages carry the bar a member app's workspace has. A member is offered the
    // way back and the app's details; nothing about sharing it or where its code is.
    await olive.page.goto("/apps/example");
    const olivesBar = olive.page.getByRole("banner");
    // The Slice OS logo is on an app's pages too, small, at the start of the bar.
    await expect(olivesBar.getByRole("link", { name: "Slice OS home" })).toHaveAttribute(
      "href",
      "/",
    );
    await expect(olivesBar.getByRole("link", { name: "Slice OS home" }).locator("img")).toHaveCount(
      2,
    );
    await expect(olivesBar.getByRole("link", { name: "Applications" })).toHaveAttribute(
      "href",
      "/",
    );
    await expect(olivesBar.getByText("Example app", { exact: true })).toBeVisible();
    await expect(olivesBar.getByText("Public", { exact: true })).toBeVisible();
    await expect(olivesBar.getByRole("button", { name: "Share" })).toHaveCount(0);
    await expect(olivesBar.getByText(/on GitHub/)).toHaveCount(0);
    await expect(olivesBar.getByRole("button", { name: /^(History|Code) of/ })).toHaveCount(0);
    await olivesBar.getByRole("button", { name: "More for Example app" }).click();
    await olive.page.getByRole("button", { name: "Details for Example app" }).click();
    const fromBar = olive.page.getByRole("dialog", { name: "Example app" });
    await expect(fromBar.getByText(/^Public · Managed by Slice's admins/)).toBeVisible();
    // Already in the app, so its details offer no way into it.
    await expect(fromBar.getByRole("link", { name: /^Open/ })).toHaveCount(0);
    await accessible(olive.page);
    await fromBar.getByRole("button", { name: "Close" }).click();

    // Whoever runs the app gets the buttons a member app's bar has: History, Share and Code, in
    // that order. A built-in app's history and code are on GitHub, and the bar says so.
    await owner.page.goto("/apps/example/example/example");
    const ownersBar = owner.page.getByRole("banner");
    await expect(
      ownersBar.getByText("Built into Slice, so its code and history are on GitHub."),
    ).toBeVisible();
    await expect(ownersBar.locator("button.secondary-button")).toHaveText([
      "History",
      "Share",
      "Code",
    ]);
    await expect(
      ownersBar.getByRole("button", { name: "History of Example app, on GitHub" }),
    ).toBeVisible();
    await expect(
      ownersBar.getByRole("button", { name: "Code of Example app, on GitHub" }),
    ).toBeVisible();
    await accessible(owner.page);
    await owner.page.screenshot({ path: test.info().outputPath("built-in-bar-desktop.png") });
    await ownersBar.getByRole("button", { name: "Share" }).click();
    const sharing = owner.page.getByRole("dialog", { name: "Settings for Example app" });
    await expect(sharing.getByRole("radio", { name: /^Public/ })).toBeChecked();
    await accessible(owner.page);
    await sharing.getByRole("button", { name: "Close" }).click();
    await owner.page.setViewportSize({ width: 390, height: 844 });
    await accessible(owner.page);
    await owner.page.screenshot({ path: test.info().outputPath("built-in-bar-mobile.png") });
    await owner.page.setViewportSize({ width: 1280, height: 720 });
    await owner.page.goto("/about/example");
    await expect(owner.page.getByRole("heading", { name: "Manage this app" })).toBeVisible();

    // Back to private: Olive is added by name with one extra power, and Morgan owns the app.
    await owner.page.getByRole("radio", { name: /^Private/ }).check();
    await owner.page
      .getByLabel("Add a person")
      .selectOption({ label: "Olive Example (olive@example.test)" });
    await owner.page.getByRole("button", { name: "Add person" }).click();
    await owner.page.getByRole("checkbox", { name: `${POWER} for Olive Example` }).check();
    // Everyone is added as a viewer; an owner is made in their row. A built-in app has no code
    // to change on Slice, so there is no editor to make.
    await owner.page
      .getByLabel("Add a person")
      .selectOption({ label: "Morgan Example (morgan@example.test)" });
    await owner.page.getByRole("button", { name: "Add person" }).click();
    const role = owner.page.getByLabel("Role for Morgan Example");
    await expect(role).toHaveValue("viewer");
    await expect(role.locator("option")).toHaveText(["Viewer", "Owner"]);
    await role.selectOption("owner");
    // An owner holds every power, so Morgan's row loses its tick boxes and Olive's keeps hers.
    await expect(
      owner.page.getByRole("checkbox", { name: `${POWER} for Morgan Example` }),
    ).toHaveCount(0);
    await expect(
      owner.page.getByRole("checkbox", { name: `${POWER} for Olive Example` }),
    ).toBeChecked();
    await owner.page.getByRole("button", { name: "Save changes" }).click();
    await saved(owner.page);
    await expect(owner.page.getByText(/^Private\..* · Owned by Morgan Example/)).toBeVisible();
    // The word Private says nothing about Slice's admins until it is pointed at, focused or
    // tapped; then a note says they can open the app too. Escape puts the note away.
    const badge = owner.page
      .getByRole("navigation", { name: "App page actions" })
      .locator(".private-hint");
    await expect(badge).toContainText("Slice admins can still see and open this app.");
    expect((await noteBox(badge)).width).toBeLessThan(2);
    await badge.hover();
    await expect.poll(async () => (await noteBox(badge)).width).toBeGreaterThan(100);
    await accessible(owner.page);
    await owner.page.screenshot({ path: test.info().outputPath("private-note-desktop.png") });
    await owner.page.mouse.move(0, 0);
    await expect.poll(async () => (await noteBox(badge)).width).toBeLessThan(2);
    await badge.focus();
    await expect.poll(async () => (await noteBox(badge)).width).toBeGreaterThan(100);
    await owner.page.keyboard.press("Escape");
    await expect.poll(async () => (await noteBox(badge)).width).toBeLessThan(2);
    await owner.page.keyboard.press("Tab");
    // The settings say it in words, where the choice is made.
    await expect(
      owner.page.getByText(
        "Only the people you add below. Slice admins can still see and open this app.",
      ),
    ).toBeVisible();
    // On a phone the note slides sideways to stay inside the window.
    await owner.page.setViewportSize({ width: 390, height: 844 });
    await badge.focus();
    await expect.poll(async () => (await noteBox(badge)).width).toBeGreaterThan(100);
    const shown = await noteBox(badge);
    expect(shown.left).toBeGreaterThanOrEqual(0);
    expect(shown.right).toBeLessThanOrEqual(390);
    await accessible(owner.page);
    await owner.page.screenshot({ path: test.info().outputPath("private-note-mobile.png") });
    await owner.page.keyboard.press("Tab");
    await owner.page.setViewportSize({ width: 1280, height: 720 });
    // On the app's launcher card the note stays inside the card, and the card still opens
    // the app from its name.
    await owner.page.goto("/");
    const tile = owner.page.locator(".app-card", { hasText: "Example app" });
    const onTile = tile.locator(".private-hint");
    await onTile.hover();
    await expect.poll(async () => (await noteBox(onTile)).width).toBeGreaterThan(100);
    const within = await tile.boundingBox();
    const drawn = await noteBox(onTile);
    expect(drawn.left).toBeGreaterThanOrEqual(within!.x);
    expect(drawn.right).toBeLessThanOrEqual(within!.x + within!.width);
    await accessible(owner.page);
    await owner.page.screenshot({ path: test.info().outputPath("private-note-card.png") });
    await owner.page.mouse.move(0, 0);
    await expect(tile.getByRole("link", { name: "Example app" })).toHaveAttribute(
      "href",
      "/apps/example",
    );
    await owner.page.goto("/about/example");
    await expect(owner.page.getByRole("heading", { name: "Manage this app" })).toBeVisible();
    await owner.page.setViewportSize({ width: 390, height: 844 });
    await accessible(owner.page);
    await owner.page.screenshot({
      path: test.info().outputPath("app-page-owner-mobile.png"),
      fullPage: true,
    });
    await owner.page.setViewportSize({ width: 1280, height: 720 });
    const olivesView = await (await olive.context.request.get("/api/membership")).json();
    expect(olivesView.permissions).toContain("app.example.admin");
    expect(olivesView.permissions).not.toContain("app.example.refresh.run");

    // Olive sees the guide and the way in, with no settings. Morgan sees the settings.
    await olive.page.goto("/about/example");
    await expect(olive.page.getByText(/^Private\..* · Owned by Morgan Example/)).toBeVisible();
    await expect(olive.page.getByRole("link", { name: "Open Example app" })).toBeVisible();
    await expect(olive.page.getByRole("heading", { name: "Manage this app" })).toHaveCount(0);
    await olive.page.setViewportSize({ width: 390, height: 844 });
    await accessible(olive.page);
    await olive.page.screenshot({
      path: test.info().outputPath("app-page-member-mobile.png"),
      fullPage: true,
    });
    // Morgan is named as the app's owner, so it is with her own apps as well as the firm's. The
    // Slice admin can run it without being named, so it is not one of the admin's own.
    const tabs = (page: Page) =>
      page.getByRole("navigation", { name: "Which apps to show" }).getByRole("button");
    const directory = (page: Page, name: string) =>
      page
        .getByRole("region", { name, exact: true })
        .getByRole("link", { name: "Example app", exact: true });
    await morgan.page.goto("/");
    for (const name of ["Your apps", "Slice apps"]) {
      await tabs(morgan.page).filter({ hasText: name }).click();
      await expect(directory(morgan.page, name)).toBeVisible();
    }
    await owner.page.goto("/");
    await tabs(owner.page).filter({ hasText: "Slice apps" }).click();
    await expect(directory(owner.page, "Slice apps")).toBeVisible();
    await tabs(owner.page).filter({ hasText: "Your apps" }).click();
    await expect(owner.page.getByRole("region", { name: "Your apps" })).toBeVisible();
    await expect(directory(owner.page, "Your apps")).toHaveCount(0);

    // The side bar is the same on every page. On Organization the launcher's tabs are still
    // listed under Applications, with the same numbers, and each leads to the launcher with that
    // tab open; the firm's pages are under Slice Consulting on both.
    const bar = (page: Page) => page.getByRole("navigation", { name: "Slice OS" });
    const names = async (page: Page) =>
      (await bar(page).locator(":is(a, button, .site-nav-label):visible").allInnerTexts()).map(
        (text) => text.replace(/\s+/g, " ").trim(),
      );
    await tabs(owner.page).filter({ hasText: "All apps" }).click();
    await expect(bar(owner.page).getByRole("link", { name: "Organization" })).toBeVisible();
    const onLauncher = await names(owner.page);
    expect(onLauncher.slice(0, 2)).toEqual([
      "Applications",
      expect.stringMatching(/^All apps \d+$/),
    ]);
    expect(onLauncher).toContain("Slice Consulting");
    await bar(owner.page).getByRole("link", { name: "Organization" }).click();
    await expect(owner.page).toHaveURL(/\/organization$/);
    const links = bar(owner.page)
      .getByRole("navigation", { name: "Which apps to show" })
      .getByRole("link");
    await expect(links.first()).toHaveText(/All apps\s*\d+/);
    expect(await names(owner.page)).toEqual(onLauncher);
    await accessible(owner.page);
    await owner.page.screenshot({
      path: test.info().outputPath("side-bar-organization-desktop.png"),
    });
    await links.filter({ hasText: "Slice apps" }).click();
    await expect(owner.page).toHaveURL(/\/#firmwide$/);
    await expect(tabs(owner.page).filter({ hasText: "Slice apps" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(directory(owner.page, "Slice apps")).toBeVisible();
    // The address keeps the open tab, so a reload stays on it.
    await tabs(owner.page).filter({ hasText: "Your apps" }).click();
    await expect(owner.page).toHaveURL(/\/#yours$/);
    await owner.page.reload();
    await expect(tabs(owner.page).filter({ hasText: "Your apps" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await owner.page.screenshot({ path: test.info().outputPath("side-bar-launcher-desktop.png") });

    await morgan.page.goto("/about/example");
    await expect(morgan.page.getByRole("heading", { name: "Manage this app" })).toBeVisible();
    await accessible(morgan.page);
    // An owner sees names, never addresses.
    await expect(morgan.page.getByText("@example.test")).toHaveCount(0);

    // Morgan takes Olive off the app; Olive loses it at once.
    await morgan.page.getByRole("button", { name: "Remove Olive Example" }).click();
    await morgan.page.getByRole("button", { name: "Save changes" }).click();
    await saved(morgan.page);
    await olive.page.goto("/");
    await expect(olive.page.getByText("No apps have been shared with you yet.")).toBeVisible();

    // The server refuses a member who tries to change settings directly.
    const current = await (await olive.context.request.get("/api/membership")).json();
    const attempt = await olive.context.request.post("/api/membership", {
      headers: { origin: new URL(olive.page.url()).origin },
      data: {
        revision: current.revision,
        command: {
          type: "app.update",
          id: "example",
          visibility: "public",
          managers: [morganId],
          people: [],
        },
      },
    });
    expect(attempt.status()).toBe(403);

    // A save made from an out-of-date page is refused and says to reload.
    await owner.page.goto("/about/example");
    await expect(owner.page.getByRole("heading", { name: "Manage this app" })).toBeVisible();
    await send(morgan.context, {
      type: "app.update",
      id: "example",
      visibility: "private",
      managers: [morganId],
      people: [],
    });
    await owner.page.getByRole("radio", { name: /^Public/ }).check();
    await owner.page.getByRole("button", { name: "Save changes" }).click();
    await owner.page.getByRole("button", { name: "Open to everyone" }).click();
    await expect(owner.page.getByRole("alert")).toContainText("Reload");
    const after = await (await owner.context.request.get("/api/membership")).json();
    expect(after.apps.find((app: { id: string }) => app.id === "example").visibility).toBe(
      "private",
    );
  } finally {
    await owner.context.close();
    await morgan.context.close();
    await olive.context.close();
  }
});

test("someone with no profile, or not yet approved, is sent to their account", async ({
  browser,
}) => {
  const newcomer = await signIn(browser, "newcomer@example.test");
  try {
    await newcomer.page.goto("/");
    await expect(
      newcomer.page.getByText("Finish setting up your account to see your apps."),
    ).toBeVisible();
    await newcomer.page.goto("/about/example");
    await expect(newcomer.page.getByText(/membership is not active yet/)).toBeVisible();
    await send(newcomer.context, { type: "join" });
    await newcomer.page.goto("/about/example");
    await expect(newcomer.page.getByText(/membership is not active yet/)).toBeVisible();
    await expect(newcomer.page.getByRole("link", { name: "Go to your account" })).toBeVisible();
    await accessible(newcomer.page);
    await newcomer.page.goto("/");
    await expect(newcomer.page.getByText("No apps have been shared with you yet.")).toBeVisible();
  } finally {
    await newcomer.context.close();
  }
});

test("a signed-out visitor to an app's page is offered sign-in", async ({ page }) => {
  await page.goto("/about/example");
  await expect(page.getByRole("link", { name: "Sign in with Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Manage this app" })).toHaveCount(0);
});

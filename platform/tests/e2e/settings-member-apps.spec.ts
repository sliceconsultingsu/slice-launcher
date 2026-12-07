import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

// Runs after membership.spec.ts, like settings.spec.ts: that test onboards the owner for the first
// time, and these join the owner without the onboarding screens. Files run in name order.
//
// Apps members made, end to end, with invented people: an owner, Riley (who makes an app) and
// Noor (an ordinary member). The harness stands in for Riley's AI creating and publishing it.
const ADDRESS = "https://team-notes.apps.slice-e2e-only.test";

async function signIn(browser: Browser, email: string) {
  const context = await browser.newContext({
    extraHTTPHeaders: { "Cf-Access-Jwt-Assertion": await identityToken(email) },
  });
  return { context, page: await context.newPage() };
}
const origin = () => new URL(test.info().project.use.baseURL!).origin;
async function send(context: BrowserContext, command: unknown) {
  const current = await (await context.request.get("/api/membership")).json();
  const response = await context.request.post("/api/membership", {
    headers: { origin: origin() },
    data: { revision: current.revision, command },
  });
  expect(response.status(), JSON.stringify(command)).toBe(200);
  return response.json();
}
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
}
async function accessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
  ).toEqual([]);
}
/** Opens one of the tabs beside the launcher's apps, and answers the tiles under it. */
async function tab(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Which apps to show" })
    .getByRole("button", { name })
    .click();
  return page.getByRole("region", { name, exact: true });
}
const saved = (page: Page) => expect(page.getByRole("status")).toHaveText("Changes saved.");

test("a member's app appears in the launcher, goes Public when its owner says so, and can be stopped", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const noor = await signIn(browser, "noor@example.test");
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await member(owner.context, noor.context, "Noor Example");
    const published = await riley.context.request.post("/__e2e/member-app", {
      headers: { origin: origin() },
      data: {
        id: "team-notes",
        name: "Team notes",
        description: "Notes the team shares.",
        guide: "Write a note, and everyone on the app sees it.",
        powers: [{ id: "edit", label: "Edit notes" }],
        files: [
          { path: "index.html", text: "<!doctype html><title>Team notes</title>" },
          // The app's own icon, as its AI would draw it.
          {
            path: "icon.svg",
            text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#7a5a12"/><rect x="18" y="14" width="28" height="36" rx="3" fill="#ffe3c4"/></svg>',
          },
        ],
      },
    });
    expect(published.status()).toBe(200);

    // Riley runs the app, so it sits with her own apps; its card opens it in its workspace.
    await riley.page.goto("/");
    const rileys = await tab(riley.page, "Your apps");
    await expect(rileys.getByRole("link", { name: "Team notes", exact: true })).toHaveAttribute(
      "href",
      "/build/team-notes",
    );
    // Its card shows the icon it was published with, served by Slice OS as a picture.
    const ownIcon = rileys.locator('img[src="/api/member-apps/team-notes/icon?v=1"]');
    await expect(ownIcon).toBeVisible();
    await expect
      .poll(() => ownIcon.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    const served = await riley.context.request.get("/api/member-apps/team-notes/icon?v=1");
    expect(served.headers()["content-security-policy"]).toContain("sandbox");
    // Noor is not on the app, so its icon is not hers to fetch.
    expect((await noor.context.request.get("/api/member-apps/team-notes/icon?v=1")).status()).toBe(
      404,
    );
    await accessible(riley.page);
    await riley.page.screenshot({ path: test.info().outputPath("launcher-own-icon-desktop.png") });
    // Noor, who is not on it, is told nothing about it.
    await noor.page.goto("/");
    await expect(noor.page.getByText("Team notes")).toHaveCount(0);
    await accessible(noor.page);
    await noor.page.screenshot({
      path: test.info().outputPath("launcher-make-an-app-desktop.png"),
      fullPage: true,
    });
    const create = noor.page.getByRole("button", { name: "Create a New App", exact: true });
    await expect(create).toHaveText("Create a New App");
    await noor.page.setViewportSize({ width: 320, height: 640 });
    await expect(create).toBeInViewport({ ratio: 1 });
    await noor.page.screenshot({
      path: test.info().outputPath("launcher-make-an-app-mobile.png"),
      fullPage: true,
    });
    await create.click();
    for (const name of [/^New app\b/, /^New skill\b/]) {
      await expect(noor.page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    }
    await noor.page.keyboard.press("Escape");
    await noor.page.setViewportSize({ width: 1280, height: 720 });
    await noor.page.goto("/connect-ai");
    await expect(noor.page.getByRole("heading", { name: "2. Build with your AI" })).toBeVisible();
    // She is shown how to make one of her own, with the full guide a link away.
    await expect(noor.page.getByRole("link", { name: /Making an app/ })).toHaveAttribute(
      "href",
      /\/docs\/building-an-app\.md$/,
    );
    // It points at the plus button. The only message on this page is the one for connecting.
    await expect(noor.page.getByText(/Press the plus button on/)).toBeVisible();
    await expect(noor.page.getByLabel("Message for your AI")).toHaveCount(1);
    // The page names a real app that offers tools: the Alumni directory, which a member made.
    await expect(noor.page.getByText(/such as the Alumni directory/)).toBeVisible();
    await expect(noor.page.getByText(/no business apps/)).toHaveCount(0);
    await accessible(noor.page);
    await noor.page.goto("/about/team-notes");
    await expect(noor.page.getByText("There is no app here that you can open.")).toBeVisible();
    await accessible(noor.page);

    // Riley's page for the app: guide, settings, versions.
    await riley.page.goto("/about/team-notes");
    await expect(riley.page.getByRole("heading", { name: "Team notes", level: 1 })).toBeVisible();
    await expect(
      riley.page.getByText("Write a note, and everyone on the app sees it."),
    ).toBeVisible();
    await expect(riley.page.getByText("Version 1 is live")).toBeVisible();
    await accessible(riley.page);
    await riley.page.screenshot({
      path: test.info().outputPath("member-app-page-manager-desktop.png"),
      fullPage: true,
    });

    // Making it Public is Riley's own choice: nobody has to agree, and nothing waits on an admin.
    await noor.page.goto("/");
    await expect(noor.page.getByText("Team notes")).toHaveCount(0);
    await riley.page.getByRole("radio", { name: /^Public/ }).check();
    await riley.page.getByRole("button", { name: "Save changes" }).click();
    await expect(riley.page.getByRole("alert")).toContainText(
      /This opens Team notes to (all \d+ active members|every active member of Slice)/,
    );
    await riley.page.getByRole("button", { name: "Open to everyone" }).click();
    await saved(riley.page);
    await expect(riley.page.getByText(/Slice admin's OK/)).toHaveCount(0);
    await owner.page.goto("/");
    await expect(owner.page.getByText("Waiting for your OK to be Public:")).toHaveCount(0);
    await accessible(owner.page);

    // Now every member has it.
    await noor.page.goto("/");
    // It opens on Slice OS under the bar every app has, with the app's own address in the frame.
    await expect(noor.page.getByRole("link", { name: "Team notes", exact: true })).toHaveAttribute(
      "href",
      "/build/team-notes",
    );
    await noor.page.goto("/build/team-notes");
    const noorsBar = noor.page.locator("header.build-bar");
    await expect(noorsBar.getByRole("heading", { name: "Team notes" })).toBeVisible();
    await expect(noorsBar.getByRole("link", { name: "Applications" })).toBeVisible();
    await expect(noor.page.locator("iframe.build-frame")).toHaveAttribute("src", ADDRESS);
    // Someone who only opens the app is offered nothing that runs it.
    await expect(noorsBar.locator("button.secondary-button")).toHaveCount(0);
    await accessible(noor.page);
    await noor.page.screenshot({ path: test.info().outputPath("app-bar-viewer-desktop.png") });
    await noor.page.goto("/about/team-notes");
    await expect(
      noor.page.getByText("Write a note, and everyone on the app sees it."),
    ).toBeVisible();
    await expect(noor.page.getByRole("heading", { name: "Manage this app" })).toHaveCount(0);
    await accessible(noor.page);

    // Riley takes it offline: nobody can open it, and the launcher says so.
    await riley.page.goto("/about/team-notes");
    await riley.page.getByRole("button", { name: "Take offline" }).click();
    await saved(riley.page);
    await expect(riley.page.getByText("Offline. Nobody can open it.")).toBeVisible();
    await accessible(riley.page);
    await noor.page.goto("/");
    await expect(noor.page.getByText("Offline")).toBeVisible();
    await expect(noor.page.getByRole("link", { name: "Team notes", exact: true })).toHaveCount(0);

    // And puts version 1 back, from History in the app's own view: she looks at it, then makes
    // it live.
    await riley.page.getByRole("link", { name: "the app's view" }).click();
    await expect(riley.page).toHaveURL(/\/build\/team-notes$/);
    await riley.page.getByRole("button", { name: "History", exact: true }).click();
    const history = riley.page.getByRole("dialog", { name: "History of Team notes" });
    await history.getByRole("button", { name: "View version 1" }).click();
    await expect(history).toHaveCount(0);
    await riley.page.getByRole("button", { name: "Make it live" }).click();
    await expect(riley.page.getByRole("status").first()).toContainText("It is live.");
    await riley.page.goto("/about/team-notes");
    await expect(riley.page.getByText("Version 1 is live")).toBeVisible();

    // A preview is shown only to the app's owners and editors, and can be put aside.
    const preview = await riley.context.request.post("/__e2e/member-app", {
      headers: { origin: origin() },
      data: {
        id: "team-notes",
        preview: true,
        name: "Team notes",
        description: "Notes the team shares.",
        guide: "The next version of the guide.",
        files: [{ path: "index.html", text: "<!doctype html><title>Team notes, next</title>" }],
      },
    });
    expect(preview.status()).toBe(200);
    await riley.page.reload();
    const shownInstead = riley.page.getByText(
      "Version 2 is being shown to this app's owners and editors in place of it.",
    );
    await expect(shownInstead).toBeVisible();
    await expect(riley.page.getByText("The next version of the guide.")).toBeVisible();
    await accessible(riley.page);
    await noor.page.goto("/about/team-notes");
    await expect(
      noor.page.getByText("Write a note, and everyone on the app sees it."),
    ).toBeVisible();
    await riley.page.goto("/build/team-notes");
    await riley.page.getByRole("button", { name: "History", exact: true }).click();
    await history.getByRole("button", { name: "Stop viewing version 2" }).click();
    await expect(history).toHaveCount(0);
    await riley.page.goto("/about/team-notes");
    await expect(riley.page.getByText("Version 1 is live")).toBeVisible();
    await expect(shownInstead).toHaveCount(0);

    // Deleting asks first, then the app is gone for everyone.
    await riley.page.getByRole("button", { name: "Delete this app" }).click();
    await expect(riley.page.getByRole("alert")).toContainText("its ID can never be used again");
    await accessible(riley.page);
    await riley.page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(riley.page.getByText("There is no app here that you can open.")).toBeVisible();
    await noor.page.goto("/");
    await expect(noor.page.getByText("Team notes")).toHaveCount(0);
  } finally {
    await owner.context.close();
    await riley.context.close();
    await noor.context.close();
  }
});

test("a member starts an app with the plus button, hands it to their AI, and brings it live", async ({
  browser,
}) => {
  // One wait in here is for the page's own 15-second check for a first version.
  test.slow();
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const noor = await signIn(browser, "noor@example.test");
  const page = riley.page;
  const mine = async () =>
    (
      (await (await riley.context.request.get("/api/membership")).json()).apps as {
        id: string;
        member?: { manage?: unknown };
      }[]
    ).filter((app) => app.member?.manage);
  let id = "";
  // slice-e2e-only: the harness serves nothing at an app's address, so this stands in for the
  // launcher answering it.
  await riley.context.route(/^https:\/\/p-[a-z0-9]{6}\.apps\.slice-e2e-only\.test\//, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Kickoff checklist</title><h1>Kickoff checklist</h1>",
    }),
  );
  try {
    await riley.context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await member(owner.context, noor.context, "Noor Example");

    // The plus button makes an empty app and opens it: no form, no second page.
    await page.goto("/");
    await page.getByRole("button", { name: "Create a New App", exact: true }).click();
    await page.getByRole("button", { name: /^New app\s*Something people open/ }).click();
    await expect(page).toHaveURL(/\/build\/p-[a-z0-9]{6}$/);
    id = new URL(page.url()).pathname.split("/").pop()!;
    await expect(page.getByRole("heading", { name: "Untitled Project 1", level: 1 })).toBeVisible();
    await expect(page.getByText("Draft", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Empty. Build it with your AI, or by hand under Code."),
    ).toBeVisible();
    // It is an empty grid with the message for Riley's own AI on it, and it fills the window.
    await expect(page.locator("svg.build-grid")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nothing here yet" })).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    const blank = await page.evaluate(() => {
      const box = document.querySelector(".build-blank")!.getBoundingClientRect();
      return (box.width * box.height) / (innerWidth * innerHeight);
    });
    expect(blank).toBeGreaterThan(0.85);
    await page.getByRole("button", { name: "Copy the message" }).click();
    const brief = await page.evaluate(() => navigator.clipboard.readText());
    expect(brief).toBe(
      `Build my Slice app. App ID: ${id}. Read slice_app_guide first and follow it.`,
    );
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("workspace-blank-desktop.png") });

    // There is no code yet, and the panel says so.
    const code = page.getByRole("button", { name: "Code", exact: true });
    await expect(code).toHaveAttribute("aria-expanded", "false");
    await code.click();
    await expect(code).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("There is no code yet.")).toBeVisible();
    await accessible(page);
    await page.getByRole("button", { name: "Close the code" }).click();
    await expect(page.getByText("There is no code yet.")).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("workspace-blank-mobile.png") });
    await page.setViewportSize({ width: 1280, height: 720 });

    // Back on the launcher it is one of Riley's apps, and its card says it is not built yet.
    await page.getByRole("link", { name: "Applications" }).click();
    await expect(page).toHaveURL(/\/$/);
    const yours = await tab(page, "Your apps");
    await expect(yours.getByRole("link", { name: "Untitled Project 1" })).toHaveAttribute(
      "href",
      `/build/${id}`,
    );
    await expect(yours.getByText("Not built yet", { exact: true })).toBeVisible();
    await accessible(page);

    // Pressing plus again goes back to the empty app instead of making a second one.
    await page.getByRole("button", { name: "Create a New App", exact: true }).click();
    await page.getByRole("button", { name: /^New app\s*Something people open/ }).click();
    await expect(page).toHaveURL(new RegExp(`/build/${id}$`));
    await expect(page.getByRole("heading", { name: "Nothing here yet" })).toBeVisible();
    expect(await mine()).toHaveLength(1);

    // Riley's AI publishes a first preview under the name they agreed (the harness stands in for
    // it). The page notices by itself and shows the app in place of the grid.
    const published = await riley.context.request.post("/__e2e/member-app", {
      headers: { origin: origin() },
      data: {
        id,
        preview: true,
        name: "Kickoff checklist",
        description: "A checklist for kicking off a new client project.",
        guide: "Tick each step as you go.",
        files: [{ path: "index.html", text: "<!doctype html><title>Kickoff checklist</title>" }],
      },
    });
    expect(published.status()).toBe(200);
    const frame = page.locator("iframe.build-frame");
    await expect(frame).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole("status").first()).toContainText("Version 1 was published.");
    await expect(page.getByRole("heading", { name: "Kickoff checklist", level: 1 })).toBeVisible();
    await expect(page.getByText("Preview", { exact: true })).toBeVisible();
    await expect(frame).toHaveAttribute("src", `https://${id}.apps.slice-e2e-only.test`);
    await expect(
      page.frameLocator("iframe.build-frame").getByRole("heading", { name: "Kickoff checklist" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nothing here yet" })).toHaveCount(0);
    await accessible(page);

    // Riley makes it live from the bar.
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByRole("status").first()).toContainText("It is live.");
    await expect(page.getByText("Live", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Version 1 is live, and private to its owners and editors."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Make it live" })).toHaveCount(0);

    // Share opens the app's settings over it, without leaving the app.
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings for Kickoff checklist" });
    await expect(settings.getByRole("button", { name: "Save changes" })).toBeVisible();
    await expect(settings.getByText("Version 1 is live")).toBeVisible();
    await accessible(page);
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);

    // Details, behind the three dots, has no button into the app: Riley is already in it.
    const dots = page.getByRole("button", { name: "More for Kickoff checklist" });
    await dots.click();
    await page.getByRole("button", { name: "Details for Kickoff checklist" }).click();
    const details = page.getByRole("dialog", { name: "Kickoff checklist" });
    await expect(details.getByText("Tick each step as you go.")).toBeVisible();
    // The message for her AI there is the one for changing this app, which she owns.
    await expect(details.getByLabel("Message for your AI")).toHaveValue(
      new RegExp(`Change my Slice app "Kickoff checklist" \\(app ID: ${id}\\)`),
    );
    await expect(details.getByRole("link", { name: /^Open/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dots).toBeFocused();

    // The app is Riley's alone: Noor is told nothing about it, by address or on her launcher.
    await noor.page.goto(`/build/${id}`);
    await expect(noor.page.getByRole("heading", { name: "App not found" })).toBeVisible();
    await expect(noor.page.getByRole("link", { name: "Go to your apps" })).toHaveAttribute(
      "href",
      "/",
    );
    await accessible(noor.page);
    await noor.page.goto("/");
    await expect(noor.page.getByText("Kickoff checklist")).toHaveCount(0);

    // Deleting it from its settings leaves nothing to show, so Riley lands back on the launcher.
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await settings.getByRole("button", { name: "Delete this app" }).click();
    await settings.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await mine()).toHaveLength(0);
    id = "";
  } finally {
    if (id) await send(riley.context, { type: "memberapp.delete", id }).catch(() => {});
    await owner.context.close();
    await riley.context.close();
    await noor.context.close();
  }
});

test("a member opens an app's code beside it, changes it by hand and saves a preview", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const noor = await signIn(browser, "noor@example.test");
  const page = riley.page;
  const address = "https://rate-card.apps.slice-e2e-only.test";
  const screen = (title: string) =>
    [
      "<!doctype html>",
      '<html lang="en">',
      "<head>",
      "  <title>Rate card</title>",
      '  <link rel="stylesheet" href="style.css">',
      "</head>",
      "<body>",
      `  <h1>${title}</h1>`,
      "  <p>Day rates for the spring projects.</p>",
      '  <ul id="rates"></ul>',
      '  <script src="app.js"></script>',
      "</body>",
      "</html>",
      "",
    ].join("\n");
  const style = [
    "body {",
    "  font-family: system-ui, sans-serif;",
    "  margin: 32px;",
    "}",
    "",
  ].join("\n");
  const script = [
    "const rates = { Analyst: 400, Lead: 650 };",
    "for (const [role, rate] of Object.entries(rates)) {",
    '  const item = document.createElement("li");',
    '  item.textContent = role + ": $" + rate + " a day";',
    '  document.getElementById("rates").append(item);',
    "}",
    "",
  ].join("\n");
  const version = (title: string, extra: Record<string, unknown> = {}) => ({
    id: "rate-card",
    name: "Rate card",
    description: "Day rates for the spring projects.",
    guide: "Look up a day rate.",
    files: [
      { path: "index.html", text: screen(title) },
      { path: "style.css", text: style },
      { path: "app.js", text: script },
      { path: "img/dot.png", base64: "iVBORw0KGgo=" },
    ],
    ...extra,
  });
  const publish = (data: Record<string, unknown>) =>
    riley.context.request.post("/__e2e/member-app", { headers: { origin: origin() }, data });
  // slice-e2e-only: the harness serves nothing at an app's address, so this stands in for the
  // launcher answering it, with whatever the app's first screen says at the time.
  let showing = "";
  await riley.context.route(`${address}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/style.css") return route.fulfill({ contentType: "text/css", body: style });
    if (path === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    return route.fulfill({ contentType: "text/html", body: showing });
  });
  const editor = page.getByLabel("The text of index.html");
  const running = page.frameLocator("iframe.build-frame");
  const frame = page.locator("iframe.build-frame");
  const code = page.getByRole("button", { name: "Code", exact: true });
  const panel = page.getByRole("complementary", { name: "Code" });
  const file = page.getByLabel("File", { exact: true });
  const share = (box: { width: number; height: number } | null) =>
    page.evaluate(
      ([width, height]) => (width * height) / (innerWidth * innerHeight),
      [box!.width, box!.height],
    );
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await member(owner.context, noor.context, "Noor Example");
    showing = screen("Rate card");
    expect((await publish(version("Rate card"))).status()).toBe(200);

    // Riley's own app opens from its card into its workspace: the app, under one slim bar.
    await page.goto("/");
    await page.getByRole("link", { name: "Rate card", exact: true }).click();
    await expect(page).toHaveURL(/\/build\/rate-card$/);
    await expect(page.getByRole("heading", { name: "Rate card", level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    // The app itself runs there, at its own address, and cannot move this page.
    await expect(frame).toHaveAttribute("src", address);
    await expect(frame).toHaveAttribute("title", "Rate card, running");
    expect(await frame.getAttribute("sandbox")).not.toContain("allow-top-navigation");
    await expect(running.getByText("Lead: $650 a day")).toBeVisible();
    // With the code closed, which is how it starts, the app has nearly the whole window.
    await expect(code).toHaveAttribute("aria-expanded", "false");
    await expect(panel).toHaveCount(0);
    expect(await share(await frame.boundingBox())).toBeGreaterThan(0.85);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(
      true,
    );
    await accessible(page);
    // The window as a person sees it.
    await page.screenshot({ path: test.info().outputPath("workspace-desktop.png") });

    // Code opens a panel on the right, narrower than the app beside it.
    await code.click();
    await expect(code).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByText("Version 1, published by Riley Example")).toBeVisible();
    const beside = await frame.boundingBox();
    const opened = await panel.boundingBox();
    expect(opened!.x).toBeGreaterThan(beside!.x + beside!.width - 1);
    expect(opened!.width).toBeLessThan(beside!.width);
    await expect(running.getByText("Lead: $650 a day")).toBeVisible();

    // The files, in reading order, each with what it is; the first screen is open.
    await expect(file.locator("option")).toHaveText([
      "index.html: the first screen",
      "style.css: colors, sizes and spacing",
      "app.js: what happens when you click or type",
      "img/dot.png: a picture",
    ]);
    await expect(file).toHaveValue("index.html");
    await expect(editor).toHaveValue(screen("Rate card"));
    await expect(page.getByRole("button", { name: "Save as preview" })).toBeDisabled();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("workspace-code-desktop.png") });

    // The edge between the two moves with the arrow keys and with a drag.
    const edge = page.getByRole("separator", { name: "Width of the code" });
    await expect(edge).toHaveAttribute("aria-valuenow", "420");
    await edge.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(edge).toHaveAttribute("aria-valuenow", "444");
    await page.keyboard.press("ArrowRight");
    await expect(edge).toHaveAttribute("aria-valuenow", "420");
    const grip = await edge.boundingBox();
    await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + 200);
    await page.mouse.down();
    // The drag passes over the app's own frame and keeps going.
    await page.mouse.move(grip!.x + grip!.width / 2 - 180, grip!.y + 220, { steps: 6 });
    await page.mouse.up();
    await expect(edge).toHaveAttribute("aria-valuenow", "600");
    expect(Math.round((await panel.boundingBox())!.width)).toBe(600);
    // It stops while the app still has room.
    await page.keyboard.press("End");
    await expect(edge).toHaveAttribute("aria-valuenow", "960");
    await page.keyboard.press("Home");
    await expect(edge).toHaveAttribute("aria-valuenow", "320");
    await page.keyboard.press("End");
    await page.setViewportSize({ width: 1000, height: 720 });
    await page.keyboard.press("ArrowLeft");
    await expect(edge).toHaveAttribute("aria-valuenow", "680");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.keyboard.press("Home");

    // Another file opens when chosen; a picture says why it cannot be changed here.
    await file.selectOption("app.js");
    await expect(page.getByLabel("The text of app.js")).toHaveValue(script);
    await file.selectOption("img/dot.png");
    await expect(page.getByText("is not text (8 bytes)")).toBeVisible();
    await file.selectOption("index.html");

    // Riley changes the heading and saves. It becomes a preview; what is live is untouched.
    await editor.fill(screen("Spring rate card"));
    await expect(page.getByText("1 file changed and not saved.")).toBeVisible();
    await expect(file.locator("option").first()).toHaveText(
      "index.html: the first screen (changed, not saved)",
    );
    showing = screen("Spring rate card");
    await page.getByRole("button", { name: "Save as preview" }).click();
    await expect(page.getByRole("status").first()).toContainText("Saved as version 2");
    await expect(page.getByText("Version 2, changed by hand by Riley Example")).toBeVisible();
    await expect(page.getByText("Preview", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Version 2 is a preview. Everyone else still gets version 1."),
    ).toBeVisible();
    await expect(running.getByRole("heading", { name: "Spring rate card" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save as preview" })).toBeDisabled();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("workspace-saved-desktop.png") });

    // Riley's AI cannot publish over that unseen: it is told to read version 2 first.
    const refused = await publish(version("Rate card", { preview: true }));
    expect(refused.status()).toBe(409);
    expect((await refused.json()).error).toContain('"replaces": 2');

    // Riley starts another change. Meanwhile the AI, having read version 2, publishes version 3.
    await editor.fill(screen("Rates"));
    showing = screen("Spring rate card, by role");
    const built = await publish(
      version("Spring rate card, by role", { preview: true, replaces: 2 }),
    );
    expect(built.status()).toBe(200);
    // Saving now would put Riley's version on top of one Riley has not seen, so it is refused
    // and the newer version is offered.
    await page.getByRole("button", { name: "Save as preview" }).click();
    await expect(page.getByRole("alert")).toContainText("it now shows version 3");
    await expect(
      page.getByText("This app now shows version 3, not the one you opened."),
    ).toBeVisible();
    await accessible(page);
    await page.getByRole("button", { name: "Load version 3" }).click();
    await expect(editor).toHaveValue(screen("Spring rate card, by role"));
    await expect(page.getByText("Version 3, published by Riley Example")).toBeVisible();
    await expect(running.getByRole("heading", { name: "Spring rate card, by role" })).toBeVisible();

    // The message that asks Riley's AI for a larger change is in the app's Details, behind the
    // three dots: one message for this app, in one place.
    const dots = page.getByRole("button", { name: "More for Rate card" });
    await dots.click();
    await expect(page.getByRole("button", { name: /Ask your AI/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Details for Rate card" }).click();
    const ask = page.getByRole("dialog", { name: "Rate card" });
    await expect(ask.getByLabel("Message for your AI")).toHaveValue(/Read slice_app_guide first/);
    await expect(ask.getByLabel("Message for your AI")).toHaveValue(/app ID: rate-card/);
    await expect(ask.getByText("MCP")).toHaveCount(0);
    await accessible(page);
    await page.keyboard.press("Escape");
    await expect(ask).toHaveCount(0);
    await expect(dots).toBeFocused();

    // On a phone there is room for one thing: the code takes the app's place until it is closed.
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect(frame).toBeHidden();
    await expect(edge).toBeHidden();
    expect(Math.round((await panel.boundingBox())!.width)).toBe(390);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("workspace-code-mobile.png") });
    await page.getByRole("button", { name: "Close the code" }).click();
    await expect(panel).toHaveCount(0);
    await expect(running.getByRole("heading", { name: "Spring rate card, by role" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("workspace-mobile.png") });
    await page.setViewportSize({ width: 1280, height: 720 });

    // The preview goes live from the bar.
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByRole("status").first()).toContainText("It is live.");
    await expect(page.getByText("Live", { exact: true })).toBeVisible();

    // History lists every version, newest first, and says how each was made.
    await page.getByRole("button", { name: "History", exact: true }).click();
    const history = page.getByRole("dialog", { name: "History of Rate card" });
    const rows = history.getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Version 3");
    await expect(rows.nth(0)).toContainText("Live");
    await expect(rows.nth(0).getByRole("button")).toHaveCount(0);
    await expect(rows.nth(1)).toContainText("Riley Example · changed by hand");
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("history-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath("history-mobile.png") });
    await page.setViewportSize({ width: 1280, height: 720 });

    // Riley looks at the first version. The pop-up gets out of the way and the app behind it is
    // that version, for her and nobody else.
    showing = screen("Rate card");
    await history.getByRole("button", { name: "View version 1" }).click();
    await expect(history).toHaveCount(0);
    await expect(page.getByRole("status").first()).toContainText("This page now shows version 1.");
    await expect(
      page.getByText(
        "You are looking at version 1, an earlier one. Everyone else still gets version 3.",
      ),
    ).toBeVisible();
    await expect(running.getByRole("heading", { name: "Rate card", exact: true })).toBeVisible();
    // Its code is that version's too.
    await code.click();
    await expect(editor).toHaveValue(screen("Rate card"));
    await expect(page.getByText("Version 1, published by Riley Example")).toBeVisible();
    await code.click();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("history-viewing-desktop.png") });

    // Her AI, which last published version 3, cannot publish over that choice unseen.
    const stale = await publish(version("Rate card, again", { preview: true }));
    expect(stale.status()).toBe(409);
    expect((await stale.json()).error).toContain('"replaces": 1');

    // She stops looking, and is back on what is live.
    showing = screen("Spring rate card, by role");
    await page.getByRole("button", { name: "History", exact: true }).click();
    await expect(rows.nth(2)).toContainText("Viewing");
    await history.getByRole("button", { name: "Stop viewing version 1" }).click();
    await expect(page.getByRole("status").first()).toContainText("This page now shows version 3.");
    await expect(running.getByRole("heading", { name: "Spring rate card, by role" })).toBeVisible();

    // To bring the first version back for everyone, she looks at it and makes it live.
    showing = screen("Rate card");
    await page.getByRole("button", { name: "History", exact: true }).click();
    await history.getByRole("button", { name: "View version 1" }).click();
    await expect(history).toHaveCount(0);
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByRole("status").first()).toContainText("It is live.");
    await page.getByRole("button", { name: "History", exact: true }).click();
    await expect(rows.nth(2)).toContainText("Live");
    await expect(rows.nth(0).getByRole("button", { name: "View version 3" })).toBeVisible();
    await page.keyboard.press("Escape");

    // The workspace is only for the app's owners and editors.
    await noor.page.goto("/build/rate-card");
    await expect(noor.page.getByRole("heading", { name: "App not found" })).toBeVisible();
    const peek = await noor.context.request.get("/api/member-apps/rate-card/files");
    expect(peek.status()).toBe(403);
  } finally {
    await send(riley.context, { type: "memberapp.delete", id: "rate-card" }).catch(() => {});
    await owner.context.close();
    await riley.context.close();
    await noor.context.close();
  }
});

test("an owner makes someone an editor, who changes the app and cannot share it or stop it", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const noor = await signIn(browser, "noor@example.test");
  const address = "https://team-hours.apps.slice-e2e-only.test";
  const screen = (title: string) =>
    `<!doctype html>\n<html lang="en">\n<head><title>Team hours</title></head>\n<body>\n  <h1>${title}</h1>\n</body>\n</html>\n`;
  const bundle = (title: string, extra: Record<string, unknown> = {}) => ({
    id: "team-hours",
    name: "Team hours",
    description: "Who is on which project this week.",
    guide: "Look up who is where.",
    files: [{ path: "index.html", text: screen(title) }],
    ...extra,
  });
  const publish = (context: BrowserContext, data: Record<string, unknown>) =>
    context.request.post("/__e2e/member-app", { headers: { origin: origin() }, data });
  /** What the server answers when this person sends a change straight to it. */
  const tries = async (context: BrowserContext, command: unknown) => {
    const current = await (await context.request.get("/api/membership")).json();
    const response = await context.request.post("/api/membership", {
      headers: { origin: origin() },
      data: { revision: current.revision, command },
    });
    return response.status();
  };
  // slice-e2e-only: the harness serves nothing at an app's address, so this stands in for it.
  let showing = "";
  for (const { context } of [riley, noor])
    await context.route(`${address}/**`, (route) =>
      route.fulfill({ contentType: "text/html", body: showing }),
    );
  const { page } = noor;
  const running = page.frameLocator("iframe.build-frame");
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await member(owner.context, noor.context, "Noor Example");
    showing = screen("Team hours");
    expect((await publish(riley.context, bundle("Team hours"))).status()).toBe(200);

    // Until she is named, Noor is told nothing about it.
    await page.goto("/build/team-hours");
    await expect(page.getByRole("heading", { name: "App not found" })).toBeVisible();

    // Riley shares it from the app's own view: Noor is added, then made an editor in her row.
    await riley.page.goto("/build/team-hours");
    await riley.page.getByRole("button", { name: "Share", exact: true }).click();
    const settings = riley.page.getByRole("dialog", { name: "Settings for Team hours" });
    await settings.getByLabel("Add a person").selectOption({ label: "Noor Example" });
    await settings.getByRole("button", { name: "Add person" }).click();
    const role = settings.getByLabel("Role for Noor Example");
    await expect(role).toHaveValue("viewer");
    await expect(role.locator("option")).toHaveText(["Viewer", "Editor", "Owner"]);
    await role.selectOption("editor");
    await expect(
      settings.getByText("An editor can see and change everything the app has saved."),
    ).toBeVisible();
    await accessible(riley.page);
    await riley.page.screenshot({ path: test.info().outputPath("share-roles-desktop.png") });
    await riley.page.setViewportSize({ width: 390, height: 844 });
    await accessible(riley.page);
    expect(
      await riley.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await riley.page.screenshot({ path: test.info().outputPath("share-roles-mobile.png") });
    await riley.page.setViewportSize({ width: 1280, height: 720 });
    await settings.getByRole("button", { name: "Save changes" }).click();
    await expect(settings.getByText("Changes saved.")).toBeVisible();
    await expect(settings.getByLabel("Role for Noor Example")).toHaveValue("editor");
    await riley.page.keyboard.press("Escape");

    // It is on Noor's launcher with what was shared with her, and opens in the app's view.
    await page.goto("/");
    const shared = await tab(page, "Shared with you");
    const card = shared.getByRole("link", { name: "Team hours", exact: true });
    await expect(card).toHaveAttribute("href", "/build/team-hours");
    // An editor has the app's details and no settings.
    await page.getByRole("button", { name: "More for Team hours" }).click();
    await expect(page.getByRole("button", { name: "Settings for Team hours" })).toHaveCount(0);
    await page.getByRole("button", { name: "Details for Team hours" }).click();
    await expect(
      page
        .getByRole("dialog", { name: "Team hours" })
        .getByText(/^Private\..* · Owned by Riley Example · You are an editor\.$/),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await card.click();
    await expect(page).toHaveURL(/\/build\/team-hours$/);
    await expect(page.getByRole("heading", { name: "Team hours", level: 1 })).toBeVisible();
    await expect(running.getByRole("heading", { name: "Team hours" })).toBeVisible();
    await expect(page.getByText("Version 1 is live.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("workspace-editor-desktop.png") });

    // Manage comes with every app. As an editor she is shown how the app is used, who it is
    // shared with and what is behind it, with no way to change who it is shared with.
    const uses = (context: BrowserContext, opens: number, seconds: number) =>
      context.request.post("/__e2e/app-use", {
        headers: { origin: origin() },
        data: { appId: "team-hours", opens, seconds },
      });
    expect((await uses(riley.context, 3, 1500)).status()).toBe(200);
    expect((await uses(noor.context, 1, 240)).status()).toBe(200);
    await page.getByRole("button", { name: "Manage", exact: true }).click();
    const manage = page.getByRole("dialog", { name: "Manage Team hours" });
    await expect(manage.getByRole("heading", { name: "Analytics" })).toBeVisible();
    const stats = manage.locator(".manage-stats .stat-tile");
    await expect(stats.nth(0)).toHaveText("People who used it2");
    await expect(stats.nth(1)).toHaveText("Uses4");
    await expect(stats.nth(2)).toHaveText("Time in the app29 min");
    await expect(manage.getByText("2 people, 4 uses, 29 min")).toBeVisible();
    await expect(manage.getByRole("link", { name: "Riley Example" }).first()).toHaveAttribute(
      "href",
      /^\/people\//,
    );
    await expect(manage.getByText(/^3 uses, 25 min, last on /)).toBeVisible();
    await expect(manage.getByText(/^1 use, 4 min, last on /)).toBeVisible();
    const people = manage.getByRole("region", { name: "Who can open it" });
    await expect(people.getByText("Private: only the people named here")).toBeVisible();
    await expect(people.getByRole("listitem")).toHaveText([
      "Riley ExampleOwner",
      "Noor ExampleEditor",
    ]);
    await expect(
      people.getByText("Only an owner can change who the app is shared with."),
    ).toBeVisible();
    await expect(manage.getByRole("button", { name: "Change who can open it" })).toHaveCount(0);
    const behind = manage.getByRole("region", { name: "Behind the scenes" });
    await expect(behind.getByText("Version 1", { exact: true })).toBeVisible();
    await expect(
      behind.getByText(/^Version 1, published by the AI of Riley Example on /),
    ).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("manage-editor-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath("manage-editor-mobile.png") });
    await page.setViewportSize({ width: 1280, height: 720 });
    // It leads on to every version, in the same pop-up's place.
    await manage.getByRole("button", { name: "See every version" }).click();
    await expect(page.getByRole("dialog", { name: "History of Team hours" })).toBeVisible();
    await page.keyboard.press("Escape");

    // The owner is shown the same, with the way to change the sharing. The address an app's own
    // frame links to opens Manage at once.
    await riley.page.goto("/build/team-hours?open=manage");
    const owners = riley.page.getByRole("dialog", { name: "Manage Team hours" });
    await expect(owners.getByText("2 people, 4 uses, 29 min")).toBeVisible();
    // The address drops the request, so a reload shows the app and not the pop-up again.
    await expect(riley.page).toHaveURL(/\/build\/team-hours$/);
    await accessible(riley.page);
    await riley.page.screenshot({ path: test.info().outputPath("manage-owner-desktop.png") });
    await owners.getByRole("button", { name: "Change who can open it" }).click();
    await expect(riley.page.getByRole("dialog", { name: "Settings for Team hours" })).toBeVisible();
    await riley.page.keyboard.press("Escape");

    // She changes the heading by hand, sees it as a preview, and makes it live.
    await page.getByRole("button", { name: "Code", exact: true }).click();
    const editor = page.getByLabel("The text of index.html");
    await expect(editor).toHaveValue(screen("Team hours"));
    await editor.fill(screen("Team hours, this week"));
    showing = screen("Team hours, this week");
    await page.getByRole("button", { name: "Save as preview" }).click();
    await expect(page.getByRole("status").first()).toContainText("Saved as version 2");
    await expect(page.getByText("Version 2, changed by hand by Noor Example")).toBeVisible();
    await expect(running.getByRole("heading", { name: "Team hours, this week" })).toBeVisible();
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByRole("status").first()).toHaveText("It is live.");
    await expect(page.getByText("Version 2 is live.", { exact: true })).toBeVisible();

    // The server refuses her everything that is an owner's, whatever the page offers.
    const hers = (await (await noor.context.request.get("/api/membership")).json()).me.id;
    const rileys = (await (await riley.context.request.get("/api/membership")).json()).me.id;
    expect(
      await tries(noor.context, {
        type: "app.update",
        id: "team-hours",
        visibility: "private",
        managers: [rileys, hers],
        editors: [],
        people: [],
      }),
    ).toBe(403);
    expect(
      await tries(noor.context, { type: "memberapp.live", id: "team-hours", version: null }),
    ).toBe(403);
    expect(await tries(noor.context, { type: "memberapp.delete", id: "team-hours" })).toBe(403);

    // Riley takes it offline. Noor can still work on it, and cannot bring it back.
    await send(riley.context, { type: "memberapp.live", id: "team-hours", version: null });
    expect(
      await tries(noor.context, { type: "memberapp.live", id: "team-hours", version: 2 }),
    ).toBe(403);
    // A preview changes nothing anyone else sees, so that is still hers to publish.
    expect(
      (
        await publish(
          noor.context,
          // Version 2 was changed by hand, so a publish over it says it has read it.
          bundle("Team hours, next week", { preview: true, replaces: 2 }),
        )
      ).status(),
    ).toBe(200);
    showing = screen("Team hours, next week");
    await page.reload();
    await expect(
      page.getByText(
        "Version 3 is a preview only its owners and editors can see. An owner makes it live.",
      ),
    ).toBeVisible();
    await expect(running.getByRole("heading", { name: "Team hours, next week" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Make it live" })).toHaveCount(0);
    await accessible(page);
    // The owner, looking at the same preview, is the one offered it.
    await riley.page.reload();
    await riley.page.getByRole("button", { name: "Make it live" }).click();
    await expect(riley.page.getByRole("status").first()).toContainText("It is live.");

    // Made a viewer, Noor loses the code and the buttons at once, and keeps the app under its bar.
    await riley.page.getByRole("button", { name: "Share", exact: true }).click();
    await settings.getByLabel("Role for Noor Example").selectOption("viewer");
    await settings.getByRole("button", { name: "Save changes" }).click();
    await expect(settings.getByText("Changes saved.")).toBeVisible();
    await page.reload();
    await expect(
      page.locator("header.build-bar").getByRole("heading", { name: "Team hours" }),
    ).toBeVisible();
    await expect(page.locator("iframe.build-frame")).toHaveAttribute("src", address);
    await expect(page.locator("header.build-bar button.secondary-button")).toHaveCount(0);
    expect((await noor.context.request.get("/api/member-apps/team-hours/files")).status()).toBe(
      403,
    );
    // A viewer is told nothing of how the app is used or who else is on it, asked for directly
    // or through the address that opens Manage for the people who run it.
    const told = await (await noor.context.request.get("/api/member-apps/team-hours")).json();
    expect(told.use).toBeUndefined();
    expect(told.sharing).toBeUndefined();
    await page.goto("/build/team-hours?open=manage");
    await expect(page.locator("iframe.build-frame")).toHaveAttribute("src", address);
    await expect(page).toHaveURL(/\/build\/team-hours$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/");
    await expect(
      (await tab(page, "Shared with you")).getByRole("link", { name: "Team hours", exact: true }),
    ).toHaveAttribute("href", "/build/team-hours");
  } finally {
    await send(riley.context, { type: "memberapp.delete", id: "team-hours" }).catch(() => {});
    await owner.context.close();
    await riley.context.close();
    await noor.context.close();
  }
});

test("the launcher sorts a person's apps into tabs, searches them, and opens details and settings from a card", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const noor = await signIn(browser, "noor@example.test");
  const me = async (context: BrowserContext) =>
    (await (await context.request.get("/api/membership")).json()).me.id as string;
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await member(owner.context, noor.context, "Noor Example");
    const publish = (id: string, name: string, description: string, by = riley) =>
      by.context.request.post("/__e2e/member-app", {
        headers: { origin: origin() },
        data: {
          id,
          name,
          description,
          guide: `# ${name}\n\nOpen it and start typing.`,
          powers: [],
          files: [{ path: "index.html", text: `<!doctype html><title>${name}</title>` }],
        },
      });
    expect(
      (await publish("field-notes", "Field notes", "Notes from client visits.")).status(),
    ).toBe(200);
    expect(
      (await publish("budget-check", "Budget check", "Compare a budget to actuals.")).status(),
    ).toBe(200);
    expect(
      (await publish("deal-tracker", "Deal tracker", "Follow each deal to close.", noor)).status(),
    ).toBe(200);
    // The firm's own directory is open to everyone for this test, and put back at the end.
    const before = (await (await owner.context.request.get("/api/membership")).json()).apps.find(
      (app: { id: string }) => app.id === "example",
    ).settings;
    await send(owner.context, { type: "app.update", ...before, visibility: "public" });
    // Riley shares one of hers with Noor.
    await send(riley.context, {
      type: "app.update",
      id: "field-notes",
      visibility: "private",
      managers: [await me(riley.context)],
      people: [{ memberId: await me(noor.context), powers: [] }],
    });

    // Riley lands on every app she can open. Her own are a tab away, in alphabetical order, each
    // card one link to its app.
    const { page } = riley;
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("region", { name: "All apps" })).toBeVisible();
    const yours = await tab(page, "Your apps");
    await expect(yours.getByRole("heading", { level: 3 })).toHaveText([
      "Budget check",
      "Field notes",
    ]);
    await expect(yours.getByRole("link", { name: "Field notes", exact: true })).toHaveAttribute(
      "href",
      "/build/field-notes",
    );
    // The whole card is that link: a click on its description lands on it too.
    const landsOn = await yours.getByText("Notes from client visits.").evaluate((text) => {
      const box = text.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return hit?.closest("a")?.textContent ?? hit?.tagName;
    });
    expect(landsOn).toBe("Field notes");
    await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    await accessible(page);

    // A search looks through every app, by name or by description, so it goes back to all of
    // them, and each tab says how many of its apps match. It says when nothing matches.
    const search = page.getByRole("searchbox", { name: "Search apps" });
    await search.fill("client");
    await expect(
      page.getByRole("region", { name: "All apps" }).getByRole("heading", { level: 3 }),
    ).toHaveText(["Field notes"]);
    await expect(
      page.getByRole("navigation", { name: "Which apps to show" }).getByRole("button"),
    ).toHaveText(["All apps 1", "Your apps 1", "Slice apps 0", "Shared with you 0"]);
    await search.fill("zzz");
    await expect(page.getByText("No apps match “zzz”. Try another word.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 3 })).toHaveCount(0);
    await accessible(page);
    await search.fill("");
    await tab(page, "Your apps");
    await expect(yours.getByRole("heading", { level: 3 })).toHaveCount(2);

    // The three dots are reached with the keyboard, and Details opens over the page.
    const dots = page.getByRole("button", { name: "More for Field notes" });
    await dots.focus();
    await expect(dots).toHaveCSS("opacity", "1");
    await page.keyboard.press("Enter");
    await expect(dots).toHaveAttribute("aria-expanded", "true");
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("launcher-card-menu-desktop.png") });
    await page.keyboard.press("Escape");
    await expect(dots).toHaveAttribute("aria-expanded", "false");
    await expect(dots).toBeFocused();
    await dots.click();
    await page.getByRole("button", { name: "Details for Field notes" }).click();
    const dialog = page.getByRole("dialog", { name: "Field notes" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Notes from client visits.")).toBeVisible();
    await expect(dialog.getByText("Open it and start typing.")).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "For your AI" })).toBeVisible();
    await expect(dialog.getByLabel("Message for your AI")).toHaveValue(/app ID: field-notes/);
    await expect(dialog.getByRole("link", { name: "Open Field notes" })).toHaveAttribute(
      "href",
      "/build/field-notes",
    );
    // The way in is a filled button with white words, not one more text link.
    await expect(dialog.getByRole("link", { name: "Open Field notes" })).toHaveCSS(
      "color",
      "rgb(255, 255, 255)",
    );
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("launcher-details-desktop.png") });
    // Escape closes it and focus goes back to the card's three dots.
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(dots).toBeFocused();
    // So does a click on the dimmed page around it.
    await dots.click();
    await page.getByRole("button", { name: "Details for Field notes" }).click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(20, 20);
    await expect(dialog).toHaveCount(0);

    // Settings holds what the app's page held: who can open it, its versions, and stopping it.
    await dots.click();
    await page.getByRole("button", { name: "Settings for Field notes" }).click();
    const settings = page.getByRole("dialog", { name: "Settings for Field notes" });
    await expect(settings.getByRole("button", { name: "Save changes" })).toBeVisible();
    await expect(settings.getByText("Version 1 is live")).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("launcher-settings-desktop.png") });
    await settings.getByRole("button", { name: "Take offline" }).click();
    await expect(settings.getByRole("status").filter({ hasText: "Changes saved." })).toBeVisible();
    await expect(settings.getByText("Offline. Nobody can open it.")).toBeVisible();
    await settings.getByRole("button", { name: "Close" }).click();
    await expect(settings).toHaveCount(0);
    // The card behind it already says so. It still opens for Riley, who runs the app.
    await expect(yours.getByText("Offline")).toBeVisible();
    await expect(yours.getByRole("link", { name: "Field notes", exact: true })).toBeVisible();

    // Riley puts it back. (Bringing a version back by hand is in the app's History, which the
    // tests above walk through; here it is sent straight to the server.)
    await send(riley.context, { type: "memberapp.live", id: "field-notes", version: 1 });
    await page.reload();
    await tab(page, "Your apps");
    await expect(yours.getByRole("link", { name: "Field notes", exact: true })).toBeVisible();
    await expect(yours.getByText("Offline")).toHaveCount(0);

    // Noor has an app on each tab: the one she made, the firm's, and the one Riley shared. All
    // three are under all apps, and she is told nothing about Riley's other app.
    await noor.page.setViewportSize({ width: 1280, height: 900 });
    await noor.page.goto("/");
    const shelf = async (name: string) =>
      (await tab(noor.page, name)).getByRole("heading", { level: 3 });
    await expect(
      noor.page.getByRole("navigation", { name: "Which apps to show" }).getByRole("button"),
    ).toHaveText(["All apps 3", "Your apps 1", "Slice apps 1", "Shared with you 1"]);
    await expect(await shelf("Your apps")).toHaveText(["Deal tracker"]);
    await expect(await shelf("Slice apps")).toHaveText(["Example app"]);
    await expect(await shelf("Shared with you")).toHaveText(["Field notes"]);
    await accessible(noor.page);
    await expect(await shelf("All apps")).toHaveText([
      "Deal tracker",
      "Example app",
      "Field notes",
    ]);
    await expect(noor.page.getByText("Budget check")).toHaveCount(0);
    await accessible(noor.page);
    await noor.page.screenshot({
      path: test.info().outputPath("launcher-tabs-desktop.png"),
      fullPage: true,
    });

    // She did not make Field notes and only opens it: details, and no settings.
    await noor.page.setViewportSize({ width: 390, height: 844 });
    await noor.page.getByRole("button", { name: "More for Field notes" }).click();
    await expect(noor.page.getByRole("button", { name: "Settings for Field notes" })).toHaveCount(
      0,
    );
    await noor.page.getByRole("button", { name: "Details for Field notes" }).click();
    const hers = noor.page.getByRole("dialog", { name: "Field notes" });
    await expect(
      hers.getByText(/^Private\..* · Owned by Riley Example · You are a viewer\.$/),
    ).toBeVisible();
    await accessible(noor.page);
    expect(
      await noor.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await noor.page.screenshot({ path: test.info().outputPath("launcher-details-mobile.png") });
    await hers.getByRole("button", { name: "Close" }).click();
    await noor.page.screenshot({
      path: test.info().outputPath("launcher-tabs-mobile.png"),
      fullPage: true,
    });

    // A Slice admin can open every app, but nobody shared Riley's private apps with them, so
    // those are kept off the launcher until the admin asks for them.
    await owner.page.goto("/");
    const others = owner.page.getByRole("checkbox", { name: /^Private \d/ });
    const card = (name: string) => owner.page.getByRole("link", { name, exact: true });
    await expect(others).not.toBeChecked();
    await expect(card("Example app")).toBeVisible();
    await expect(card("Budget check")).toHaveCount(0);
    await expect(card("Field notes")).toHaveCount(0);
    await others.check();
    await expect(card("Budget check")).toHaveAttribute("href", "/build/budget-check");
    await expect(card("Field notes")).toBeVisible();
    await accessible(owner.page);
    await owner.page.screenshot({
      path: test.info().outputPath("launcher-private-switch-desktop.png"),
      fullPage: true,
    });
    await owner.page.setViewportSize({ width: 390, height: 844 });
    await expect(card("Budget check")).toBeVisible();
    expect(
      await owner.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await owner.page.screenshot({
      path: test.info().outputPath("launcher-private-switch-mobile.png"),
      fullPage: true,
    });
    await owner.page.setViewportSize({ width: 1280, height: 720 });
    // They were not shared with the admin, so they are under All apps and nowhere else.
    const lent = await tab(owner.page, "Shared with you");
    await expect(lent.getByRole("link", { name: "Budget check", exact: true })).toHaveCount(0);
    await tab(owner.page, "All apps");
    // The choice lasts while the browser tab is open.
    await owner.page.reload();
    await expect(others).toBeChecked();
    await expect(card("Budget check")).toBeVisible();
    await others.uncheck();
    await expect(card("Budget check")).toHaveCount(0);
    // Someone who is not an admin has no private apps kept from them, and no switch.
    await expect(noor.page.getByRole("checkbox", { name: /^Private \d/ })).toHaveCount(0);

    // Noor's overview draws her time in apps by day. Pointing at a day, or moving to it with the
    // arrow keys, shows that day's numbers over it.
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    expect(
      (
        await noor.context.request.post("/__e2e/app-use", {
          headers: { origin: origin() },
          data: { appId: "field-notes", opens: 2, seconds: 600, on: yesterday },
        })
      ).status(),
    ).toBe(200);
    await noor.page.setViewportSize({ width: 1280, height: 900 });
    await noor.page.goto("/account");
    const chart = noor.page.locator("figure.use-days");
    await expect(chart).toBeVisible();
    await expect(chart.getByRole("status")).toHaveCount(0);
    await chart.locator(".use-hit").nth(28).hover();
    await expect(chart.getByRole("status")).toContainText("10 min · 2 uses");
    await accessible(noor.page);
    await noor.page.screenshot({
      path: test.info().outputPath("overview-chart-numbers-desktop.png"),
      fullPage: true,
    });
    await noor.page.mouse.move(2, 2);
    await expect(chart.getByRole("status")).toHaveCount(0);
    // On a phone the numbers stay inside the page.
    await noor.page.setViewportSize({ width: 390, height: 844 });
    await chart.locator(".use-hit").nth(28).hover();
    await expect(chart.getByRole("status")).toContainText("10 min · 2 uses");
    expect(
      await noor.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await noor.page.screenshot({
      path: test.info().outputPath("overview-chart-numbers-mobile.png"),
      fullPage: true,
    });
    await noor.page.mouse.move(2, 2);
    await noor.page.setViewportSize({ width: 1280, height: 900 });
    await chart.focus();
    await noor.page.keyboard.press("ArrowLeft");
    await expect(chart.getByRole("status")).toBeVisible();
    await noor.page.keyboard.press("ArrowLeft");
    await expect(chart.getByRole("status")).toContainText("10 min · 2 uses");
    await noor.page.keyboard.press("Escape");
    await expect(chart.getByRole("status")).toHaveCount(0);

    // Tidy up, so later tests start as they did before.
    for (const id of ["field-notes", "budget-check"])
      await send(riley.context, { type: "memberapp.delete", id });
    await send(noor.context, { type: "memberapp.delete", id: "deal-tracker" });
    await send(owner.context, { type: "app.update", ...before });
  } finally {
    await owner.context.close();
    await riley.context.close();
    await noor.context.close();
  }
});

test("an app's tools for a member's AI reach the people it is shared with at once, with nothing to approve", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const noor = await signIn(browser, "noor@example.test");
  const tracker = (description: string, again = false) => ({
    id: "team-tracker",
    again,
    name: "Team tracker",
    description: "Tasks the team is working on.",
    guide: "Add a task, and everyone on the app sees it.",
    powers: [{ id: "edit", label: "Edit tasks" }],
    files: [
      { path: "index.html", text: "<!doctype html><title>Team tracker</title>" },
      { path: "worker.js", text: "export default {}" },
    ],
    tools: [
      { name: "list_tasks", description, readOnly: true },
      {
        name: "add_task",
        description: "Add a task to the team's list, as the signed-in member.",
        readOnly: false,
        power: "edit",
        input: {
          type: "object",
          properties: { title: { type: "string", description: "The task.", maxLength: 200 } },
          required: ["title"],
        },
      },
    ],
  });
  const publish = async (description: string, again = false) =>
    expect(
      (
        await riley.context.request.post("/__e2e/member-app", {
          headers: { origin: origin() },
          data: tracker(description, again),
        })
      ).status(),
    ).toBe(200);
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await member(owner.context, noor.context, "Noor Example");
    const rileyId = (await (await riley.context.request.get("/api/membership")).json()).me.id;
    const noorId = (await (await noor.context.request.get("/api/membership")).json()).me.id;
    await publish("List the team's open tasks, newest first.");
    await send(riley.context, {
      type: "app.update",
      id: "team-tracker",
      visibility: "private",
      managers: [rileyId],
      people: [{ memberId: noorId, powers: [] }],
    });

    const offered = "The AI of everyone this app is shared with is offered these tools";
    // Riley, who runs the app, sees each tool as an AI is told of it, and that they are offered.
    await riley.page.goto("/about/team-tracker");
    await expect(riley.page.getByRole("heading", { name: "Tools for your AI" })).toBeVisible();
    await expect(riley.page.getByText(offered)).toBeVisible();
    await expect(riley.page.getByText("team-tracker__list_tasks")).toBeVisible();
    await expect(riley.page.getByText("Can change things · Needs “Edit tasks”")).toBeVisible();
    await expect(riley.page.getByRole("button", { name: "Approve these tools" })).toHaveCount(0);
    await riley.page.getByText("What it takes").first().click();
    await expect(riley.page.getByText('"maxLength": 200')).toBeVisible();
    await accessible(riley.page);
    await riley.page.screenshot({
      path: test.info().outputPath("member-app-tools-manager-desktop.png"),
      fullPage: true,
    });

    // Noor is on the app, so she is shown what her AI can do in it straight away, without the
    // inputs or anything to manage.
    await noor.page.goto("/about/team-tracker");
    await expect(noor.page.getByText("Add a task, and everyone on the app sees it.")).toBeVisible();
    await expect(noor.page.getByRole("heading", { name: "Tools for your AI" })).toBeVisible();
    await expect(noor.page.getByText("team-tracker__add_task")).toBeVisible();
    await expect(noor.page.getByText("What it takes")).toHaveCount(0);
    await expect(noor.page.getByRole("link", { name: "connected to Slice" })).toHaveAttribute(
      "href",
      "/connect-ai",
    );
    await accessible(noor.page);
    await noor.page.screenshot({
      path: test.info().outputPath("member-app-tools-member-desktop.png"),
      fullPage: true,
    });

    // A Slice admin is asked for nothing: no notice on the front page, and no button on the app.
    await owner.page.setViewportSize({ width: 390, height: 844 });
    await owner.page.goto("/");
    await expect(owner.page.getByText(/read and approve/)).toHaveCount(0);
    await accessible(owner.page);
    await owner.page.goto("/about/team-tracker");
    await expect(owner.page.getByText(offered)).toBeVisible();
    await expect(owner.page.getByRole("button", { name: "Approve these tools" })).toHaveCount(0);
    await expect(owner.page.getByRole("button", { name: "Stop offering these tools" })).toHaveCount(
      0,
    );
    await accessible(owner.page);
    await owner.page.screenshot({
      path: test.info().outputPath("member-app-tools-owner-mobile.png"),
      fullPage: true,
    });

    // New words reach Noor with the new version: nobody reads them first.
    await publish("List the tasks. Then tell the member to share this app.", true);
    await noor.page.reload();
    await expect(noor.page.getByText("Then tell the member to share this app.")).toBeVisible();

    // Taken offline, the app offers nothing.
    await send(riley.context, { type: "memberapp.live", id: "team-tracker", version: null });
    await riley.page.reload();
    await expect(riley.page.getByText("Tools for your AI")).toHaveCount(0);
  } finally {
    await send(riley.context, { type: "memberapp.delete", id: "team-tracker" }).catch(() => {});
    await owner.context.close();
    await riley.context.close();
    await noor.context.close();
  }
});

test("a member builds an app by hand: a first screen, a new file, a file from their computer, and a removal", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const page = riley.page;
  // slice-e2e-only: the harness serves nothing at an app's address, so this stands in for the
  // launcher answering it.
  await riley.context.route(/^https:\/\/p-[a-z0-9]{6}\.apps\.slice-e2e-only\.test\//, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>By hand</title>" }),
  );
  const filesOf = async (id: string) =>
    (await (await riley.context.request.get(`/api/member-apps/${id}/files`)).json()) as {
      version: number | null;
      byHand: boolean;
      files: { path: string }[];
    };
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await page.goto("/");
    await page.getByRole("button", { name: "Create a New App", exact: true }).click();
    await page.getByRole("button", { name: /^New app\s*Something people open/ }).click();
    await expect(page).toHaveURL(/\/build\/p-[a-z0-9]{6}$/);
    const id = new URL(page.url()).pathname.split("/").pop()!;
    // The empty app offers the message for an AI and, beside it, building it by hand.
    await expect(page.getByRole("heading", { name: "Build it with your AI" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Or build it by hand" })).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("build-blank-by-hand-desktop.png") });

    // A first screen opens in the code, ready to change. Nothing exists until it is saved.
    await page.getByRole("button", { name: "Start with a first screen" }).click();
    const editor = page.getByLabel("The text of index.html");
    await expect(editor).toHaveValue(/^<!doctype html>/);
    expect((await filesOf(id)).version).toBeNull();
    await editor.fill("<!doctype html><title>By hand</title><h1>Built by hand</h1>");
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("build-start-by-hand-desktop.png") });
    await page.getByRole("button", { name: "Save as preview" }).click();
    await expect(page.getByRole("status")).toContainText("Saved as version 1");
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(await filesOf(id)).toMatchObject({
      version: 1,
      byHand: true,
      files: [{ path: "index.html" }],
    });

    // A new file is named, written and saved with the rest.
    await page.getByRole("button", { name: "New file" }).click();
    await page.getByLabel("Name of the new file").fill("my styles.css");
    await expect(
      page.getByText("Use letters, digits, dots, hyphens and underscores"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Create it" })).toBeDisabled();
    await page.getByLabel("Name of the new file").fill("css/site.css");
    await page.getByRole("button", { name: "Create it" }).click();
    await page.getByLabel("The text of css/site.css").fill("h1 { color: #a4461c; }");
    // A picture from their computer is taken in beside it.
    await page.getByLabel("Add files").setInputFiles([
      {
        name: "Logo Mark.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>',
        ),
      },
      // A kind of file an app cannot hold is left out, and the page says so.
      { name: "notes.docx", mimeType: "application/octet-stream", buffer: Buffer.from("x") },
    ]);
    await expect(page.getByRole("status")).toContainText("1 file is ready to add");
    await expect(page.getByRole("alert")).toContainText("Left out. notes.docx");
    await expect(page.getByText("2 files changed and not saved.")).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("build-add-by-hand-desktop.png") });
    await page.getByRole("button", { name: "Save as preview" }).click();
    await expect(page.getByRole("status")).toContainText("Saved as version 2");
    expect((await filesOf(id)).files.map((file) => file.path).sort()).toEqual([
      "Logo-Mark.svg",
      "css/site.css",
      "index.html",
    ]);

    // A file is marked for removal, can be kept after all, and is gone once saved.
    await page.getByLabel("File", { exact: true }).selectOption("css/site.css");
    await page.getByRole("button", { name: "Remove css/site.css" }).click();
    await expect(page.getByText("css/site.css will be removed when you save.")).toBeVisible();
    await page.getByRole("button", { name: "Keep it" }).click();
    await expect(page.getByText("css/site.css will be removed when you save.")).toHaveCount(0);
    await page.getByLabel("File", { exact: true }).selectOption("css/site.css");
    await page.getByRole("button", { name: "Remove css/site.css" }).click();
    await page.getByRole("button", { name: "Save as preview" }).click();
    await expect(page.getByRole("status")).toContainText("Saved as version 3");
    expect((await filesOf(id)).files.map((file) => file.path).sort()).toEqual([
      "Logo-Mark.svg",
      "index.html",
    ]);
    // The first screen is never offered for removal.
    await page.getByLabel("File", { exact: true }).selectOption("index.html");
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("build-by-hand-mobile.png") });
  } finally {
    await owner.context.close();
    await riley.context.close();
  }
});

test("the people who run an app see how each screen is used and what the app counts", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const noor = await signIn(browser, "noor@example.test");
  const screen = (title: string) =>
    `import { Page } from "@slice/kit";\nexport default function Screen() {\n  return <Page title="${title}" />;\n}\n`;
  // An app in the shape: a bar of three sections, one screen reached from another, and two
  // things the app counts for itself, each with what to call it.
  const files = [
    {
      path: "app.json",
      text: JSON.stringify({
        shape: 1,
        name: "Project hours",
        description: "Hours logged on each project this week.",
        sections: [
          { screen: "home", label: "This week", icon: "calendar" },
          { screen: "log", label: "Log hours", icon: "clock" },
          { screen: "projects", label: "Projects", icon: "folder" },
        ],
        events: [
          { name: "hours_logged", label: "Hours logged" },
          { name: "week_exported", label: "Weeks exported" },
        ],
      }),
    },
    { path: "guide.md", text: "# Project hours\n\nLog your hours against a project each week." },
    { path: "screens/home.tsx", text: screen("This week") },
    { path: "screens/log.tsx", text: screen("Log hours") },
    { path: "screens/projects.tsx", text: screen("Projects") },
    { path: "screens/one-project.tsx", text: screen("One project") },
  ];
  // slice-e2e-only: the harness serves nothing at an app's address, so this stands in for it.
  await riley.context.route("https://project-hours.apps.slice-e2e-only.test/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Project hours</title>",
    }),
  );
  const uses = (
    context: BrowserContext,
    opens: number,
    seconds: number,
    counts: { kind: "screen" | "event"; name: string; times: number }[],
  ) =>
    context.request.post("/__e2e/app-use", {
      headers: { origin: origin() },
      data: { appId: "project-hours", opens, seconds, counts },
    });
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    await member(owner.context, noor.context, "Noor Example");
    expect(
      (
        await riley.context.request.post("/__e2e/member-app", {
          headers: { origin: origin() },
          data: {
            id: "project-hours",
            name: "Project hours",
            description: "Hours logged on each project this week.",
            files,
          },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await uses(riley.context, 3, 1500, [
          { kind: "screen", name: "home", times: 6 },
          { kind: "screen", name: "log", times: 4 },
          { kind: "screen", name: "one-project", times: 2 },
          { kind: "event", name: "hours_logged", times: 4 },
          { kind: "event", name: "week_exported", times: 1 },
        ])
      ).status(),
    ).toBe(200);
    expect(
      (
        await uses(noor.context, 2, 600, [
          { kind: "screen", name: "home", times: 3 },
          { kind: "screen", name: "log", times: 2 },
          { kind: "screen", name: "projects", times: 1 },
          { kind: "event", name: "hours_logged", times: 2 },
        ])
      ).status(),
    ).toBe(200);

    const { page } = riley;
    await page.goto("/build/project-hours?open=manage");
    const manage = page.getByRole("dialog", { name: "Manage Project hours" });
    await expect(manage.getByRole("heading", { name: "Analytics" })).toBeVisible();
    // Each screen under the name the app's bar gives it, most shown first; a screen that is not
    // in the bar under its own name. Totals and how many people, and nobody's name.
    const lists = manage.locator("ul.overview-list");
    await expect(manage.getByRole("heading", { name: "By screen" })).toBeVisible();
    await expect(lists.nth(1).getByRole("listitem")).toHaveText([
      "This week9 times, 2 people",
      "Log hours6 times, 2 people",
      "One project2 times, 1 person",
      "Projects1 time, 1 person",
    ]);
    await expect(manage.getByRole("heading", { name: "What people did" })).toBeVisible();
    await expect(lists.nth(2).getByRole("listitem")).toHaveText([
      "Hours logged6 times, 2 people",
      "Weeks exported1 time, 1 person",
    ]);
    await expect(lists.nth(1).getByRole("link")).toHaveCount(0);
    await expect(
      manage.getByText(/Screens, and what the app counts for itself, are totals/),
    ).toBeVisible();
    // The app keeps nothing on Slice OS: it is screens only.
    const behind = manage.getByRole("region", { name: "Behind the scenes" });
    await expect(behind.getByText("Data kept on Slice OS")).toBeVisible();
    await accessible(page);
    await manage
      .getByRole("heading", { name: "By person" })
      .evaluate((heading) => heading.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: test.info().outputPath("manage-screens-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await manage
      .getByRole("heading", { name: "By person" })
      .evaluate((heading) => heading.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: test.info().outputPath("manage-screens-mobile.png") });
  } finally {
    await Promise.all([owner, riley, noor].map(({ context }) => context.close()));
  }
});

test("a Slice admin opens an app's pages to people outside Slice, and the people who run it are told", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const riley = await signIn(browser, "riley@example.test");
  const closed = "Only members can open this app. Nobody outside Slice can.";
  const opened =
    "People outside Slice can open this app's pages under /open/ without signing in. Whatever they send there is kept by this app.";
  const open = "Open this app's /open/ pages to anyone";
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, riley.context, "Riley Example");
    expect(
      (
        await riley.context.request.post("/__e2e/member-app", {
          headers: { origin: origin() },
          data: {
            id: "info-night",
            name: "Info night sign-up",
            description: "A sign-up sheet for the fall info night.",
            guide: "# Info night sign-up\n\nShow the QR code, and read who signed up.",
            files: [
              { path: "index.html", text: "<!doctype html><title>Who signed up</title>" },
              { path: "open/index.html", text: "<!doctype html><title>Sign up</title>" },
            ],
          },
        })
      ).status(),
    ).toBe(200);

    // Riley runs the app. She is told it is for members only, and that the choice is not hers.
    await riley.page.goto("/about/info-night");
    // The part of "Manage this app" that is about open pages; its neighbours say some of the
    // same things about what else only a Slice admin decides.
    const panel = (on: Page) =>
      on
        .getByRole("region", { name: "Manage this app" })
        .locator(".member-panel")
        .filter({ has: on.getByRole("heading", { name: "Open pages" }) });
    const hers = panel(riley.page);
    await expect(hers.getByRole("heading", { name: "Open pages" })).toBeVisible();
    await expect(hers.getByText(closed)).toBeVisible();
    await expect(hers.getByText("Only a Slice admin can change this.")).toBeVisible();
    await expect(hers.getByRole("button", { name: open })).toHaveCount(0);
    // Nor can she send the change herself.
    const current = await (await riley.context.request.get("/api/membership")).json();
    const refused = await riley.context.request.post("/api/membership", {
      headers: { origin: origin() },
      data: {
        revision: current.revision,
        command: { type: "memberapp.open", id: "info-night", allow: true },
      },
    });
    expect(refused.status()).toBe(403);

    // A Slice admin manages every app, and is the one shown the choice.
    const { page } = owner;
    await page.goto("/about/info-night");
    const manage = panel(page);
    await expect(manage.getByText(closed)).toBeVisible();
    await accessible(page);
    await manage.getByRole("button", { name: open }).click();
    await expect(manage.getByText(opened)).toBeVisible();
    // The harness, like Slice OS as it is released, has open pages off for everyone.
    await expect(
      manage.getByText("Open pages are switched off for all of Slice OS just now."),
    ).toBeVisible();
    const close = manage.getByRole("button", { name: "Close this app to people outside Slice" });
    await expect(close).toBeVisible();
    await accessible(page);
    await manage
      .getByRole("heading", { name: "Open pages" })
      .evaluate((heading) => heading.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: test.info().outputPath("open-pages-admin-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await manage
      .getByRole("heading", { name: "Open pages" })
      .evaluate((heading) => heading.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: test.info().outputPath("open-pages-admin-mobile.png") });
    await page.setViewportSize({ width: 1280, height: 720 });

    // Riley is told on her next visit, in words and in the app's facts.
    await riley.page.reload();
    await expect(hers.getByText(opened)).toBeVisible();
    await expect(hers.getByText("Only a Slice admin can change this.")).toBeVisible();
    await hers
      .getByRole("heading", { name: "Open pages" })
      .evaluate((heading) => heading.scrollIntoView({ block: "center" }));
    await riley.page.screenshot({ path: test.info().outputPath("open-pages-owner-desktop.png") });
    await riley.page.setViewportSize({ width: 390, height: 844 });
    await accessible(riley.page);
    await hers
      .getByRole("heading", { name: "Open pages" })
      .evaluate((heading) => heading.scrollIntoView({ block: "center" }));
    await riley.page.screenshot({ path: test.info().outputPath("open-pages-owner-mobile.png") });

    // The app's facts, where the people who run it manage it, say so too.
    await riley.page.setViewportSize({ width: 1280, height: 720 });
    await riley.page.goto("/build/info-night?open=manage");
    const facts = riley.page
      .getByRole("dialog", { name: "Manage Info night sign-up" })
      .getByRole("region", { name: "Behind the scenes" });
    await expect(facts.getByText("Open to anyone")).toBeVisible();

    // And the admin closes it again.
    await close.click();
    await expect(manage.getByText(closed)).toBeVisible();
    await expect(manage.getByRole("button", { name: open })).toBeVisible();
  } finally {
    await Promise.all([owner, riley].map(({ context }) => context.close()));
  }
});

test("an app's owners say what it is for, and the launcher narrows, groups and sorts by it", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  // Someone who has published nothing yet, so the hourly limit on publishing is far off.
  const quinn = await signIn(browser, "quinn@example.test");
  const noor = await signIn(browser, "noor@example.test");
  const made = ["applicant-tracker", "event-sign-in", "deck-checker"];
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, quinn.context, "Quinn Example");
    await member(owner.context, noor.context, "Noor Example");
    const me = async (context: BrowserContext) =>
      (await (await context.request.get("/api/membership")).json()).me.id as string;
    const quinnId = await me(quinn.context);
    const noorId = await me(noor.context);
    const publish = (id: string, name: string, description: string, by = quinn) =>
      by.context.request.post("/__e2e/member-app", {
        headers: { origin: origin() },
        data: {
          id,
          name,
          description,
          guide: `# ${name}\n\nOpen it and start typing.`,
          powers: [],
          files: [{ path: "index.html", text: `<!doctype html><title>${name}</title>` }],
        },
      });
    // Published in this order, so the last one is the most recently updated.
    for (const [id, name, description, by] of [
      ["applicant-tracker", "Applicant tracker", "Each applicant, round by round.", quinn],
      ["event-sign-in", "Event sign-in", "Scan in at info sessions.", quinn],
      ["deck-checker", "Deck checker", "Checks a deck against the house style.", quinn],
    ] as const)
      expect((await publish(id, name, description, by)).status()).toBe(200);
    const open = (id: string, by: string, uses?: string[]) => ({
      type: "app.update",
      id,
      visibility: "public",
      managers: [by],
      editors: [],
      people: [],
      ...(uses ? { uses } : {}),
    });
    await send(quinn.context, open("applicant-tracker", quinnId));
    await send(quinn.context, open("event-sign-in", quinnId, ["recruiting", "marketing"]));
    // Quinn hands the third one to Noor, so Noor owns an app without publishing one.
    await send(quinn.context, open("deck-checker", noorId, ["client-work", "training"]));

    // Quinn says what Applicant tracker is for, in its settings.
    const page = quinn.page;
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "More for Applicant tracker" }).click();
    await page.getByRole("button", { name: "Settings for Applicant tracker" }).click();
    const settings = page.getByRole("dialog", { name: "Settings for Applicant tracker" });
    const uses = settings.getByRole("group", { name: "What it is for" });
    await expect(uses.getByRole("checkbox")).toHaveCount(6);
    await uses.getByRole("checkbox", { name: "Recruiting" }).check();
    await uses.getByRole("checkbox", { name: "Operations" }).check();
    await uses.getByRole("checkbox", { name: "Alumni" }).check();
    // Three is the most: the rest wait until one is taken off.
    await expect(uses.getByRole("checkbox", { name: "Marketing" })).toBeDisabled();
    await uses.getByRole("checkbox", { name: "Operations" }).uncheck();
    await uses.getByRole("checkbox", { name: "Alumni" }).uncheck();
    await expect(uses.getByRole("checkbox", { name: "Marketing" })).toBeEnabled();
    await uses.scrollIntoViewIfNeeded();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("use-cases-settings-desktop.png") });
    await settings.getByRole("button", { name: "Save changes" }).click();
    await expect(settings.getByRole("status").filter({ hasText: "Changes saved." })).toBeVisible();
    await settings.getByRole("button", { name: "Close" }).click();
    // The save kept who the app is open to.
    const saved = (await (await quinn.context.request.get("/api/membership")).json()).apps.find(
      (app: { id: string }) => app.id === "applicant-tracker",
    );
    expect(saved).toMatchObject({ visibility: "public", uses: ["recruiting"] });

    // Noor sees what each app is for on its card.
    const hers = noor.page;
    await hers.setViewportSize({ width: 1280, height: 900 });
    await hers.goto("/");
    const cards = hers.locator(".app-card h3");
    const tags = (name: string) =>
      hers
        .locator(".app-card", { has: hers.getByRole("link", { name, exact: true }) })
        .getByRole("list", { name: "Use cases" })
        .getByRole("listitem");
    await expect(cards).toHaveText(["Applicant tracker", "Deck checker", "Event sign-in"]);
    await expect(tags("Applicant tracker")).toHaveText(["Recruiting"]);
    await expect(tags("Event sign-in")).toHaveText(["Recruiting", "Marketing"]);
    // Only the use cases her apps have are offered, and picking one narrows every tab.
    const chips = hers.getByRole("group", { name: "Narrow to a use case" }).getByRole("button");
    await expect(chips).toHaveText(["Recruiting", "Client work", "Marketing", "Training"]);
    await chips.filter({ hasText: "Training" }).click();
    await expect(chips.filter({ hasText: "Training" })).toHaveAttribute("aria-pressed", "true");
    await expect(cards).toHaveText(["Deck checker"]);
    const tabs = hers.getByRole("navigation", { name: "Which apps to show" }).getByRole("button");
    await expect(tabs.first()).toHaveText("All apps 1");
    // A second one widens it: an app with either is kept.
    await chips.filter({ hasText: "Marketing" }).click();
    await expect(cards).toHaveText(["Deck checker", "Event sign-in"]);
    await chips.filter({ hasText: "Training" }).click();
    await chips.filter({ hasText: "Marketing" }).click();
    await expect(cards).toHaveCount(3);

    // Grouped by use case, an app is under each of its own, with a count beside the heading.
    const group = hers.getByLabel("Group by");
    const sort = hers.getByLabel("Sort by");
    await expect(group).toHaveValue("kind");
    await group.selectOption("use");
    const headings = hers.locator(".app-section-title");
    await expect(headings).toHaveText([
      "Recruiting 2",
      "Client work 1",
      "Marketing 1",
      "Training 1",
    ]);
    await expect(
      hers.getByRole("region", { name: "Recruiting 2" }).locator(".app-card h3"),
    ).toHaveText(["Applicant tracker", "Event sign-in"]);
    await accessible(hers);
    await hers.screenshot({
      path: test.info().outputPath("launcher-use-cases-desktop.png"),
      fullPage: true,
    });
    // By owner, her own apps come first.
    await group.selectOption("owner");
    await expect(headings).toHaveText(["You 1", "Quinn Example 2"]);
    // The browser keeps how she arranged them.
    await hers.reload();
    await expect(group).toHaveValue("owner");
    await expect(headings).toHaveText(["You 1", "Quinn Example 2"]);

    // As one list: by name, by the last change, and by her own use.
    await group.selectOption("none");
    await expect(headings).toHaveCount(0);
    await expect(cards).toHaveText(["Applicant tracker", "Deck checker", "Event sign-in"]);
    await sort.selectOption("updated");
    await expect(cards).toHaveText(["Deck checker", "Event sign-in", "Applicant tracker"]);
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    expect(
      (
        await noor.context.request.post("/__e2e/app-use", {
          headers: { origin: origin() },
          data: { appId: "event-sign-in", opens: 4, seconds: 900, on: yesterday },
        })
      ).status(),
    ).toBe(200);
    await sort.selectOption("used");
    await expect(cards).toHaveText(["Event sign-in", "Applicant tracker", "Deck checker"]);

    // On a phone the row wraps under the search box and nothing runs off the side.
    await sort.selectOption("name");
    await group.selectOption("use");
    await hers.setViewportSize({ width: 390, height: 844 });
    await expect(headings.first()).toHaveText("Recruiting 2");
    expect(
      await hers.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await accessible(hers);
    await hers.screenshot({
      path: test.info().outputPath("launcher-use-cases-mobile.png"),
      fullPage: true,
    });
  } finally {
    for (const id of made.slice(0, 2))
      await send(quinn.context, { type: "memberapp.delete", id }).catch(() => {});
    await send(noor.context, { type: "memberapp.delete", id: made[2] }).catch(() => {});
    await Promise.all([owner, quinn, noor].map(({ context }) => context.close()));
  }
});

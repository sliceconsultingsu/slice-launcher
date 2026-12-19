import { crc32, deflateSync } from "node:zlib";
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

// Runs after membership.spec.ts, which onboards the owner for the first time: files run in name
// order, which is why this is not called files.spec.ts.
//
// Files (docs/files.md), end to end, with invented people: Ana keeps her files there and shares
// one with Max. The files are made up for this test.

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
async function switchFiles(context: BrowserContext, on: boolean) {
  const response = await context.request.post("/__e2e/files", {
    headers: { origin: origin() },
    data: { on },
  });
  expect(response.ok()).toBe(true);
}

/** A small picture: 64 by 48 pixels of one colour, as a real PNG a browser can draw. */
function png(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const named = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(named));
    return Buffer.concat([length, named, check]);
  };
  const [width, height] = [64, 48];
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.alloc(width * 3, Buffer.from([179, 65, 11])),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const NOTES = "Kickoff notes\n\n<b>Owner:</b> Ana\nNext: send the plan.\n";

/** Chooses files with the page's Upload button. */
async function upload(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await (await chooser).setFiles(files);
}
/** The three dots on a file, then one thing in its menu. */
async function choose(page: Page, file: string, action: string) {
  await page.getByRole("button", { name: `More for ${file}` }).click();
  await page.getByRole("button", { name: `${action} ${file}` }).click();
}
/** A picture of the page for the guide (docs/images/files), kept with the test's results. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`files-${name}.png`) });
const tiles = (page: Page) => page.locator(".files-grid > li");
const tile = (page: Page, name: string) => tiles(page).filter({ hasText: name });

test("a member keeps, looks at, shares, versions, deletes and restores files, and an admin can open them", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const owner = await signIn(browser, "owner@example.test");
  const ana = await signIn(browser, "ana.files@example.test");
  const max = await signIn(browser, "max.files@example.test");
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, ana.context, "Ana Example");
    await member(owner.context, max.context, "Max Example");
    const page = ana.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    await max.page.setViewportSize({ width: 1280, height: 800 });
    page.on("dialog", (dialog) => void dialog.accept());

    // Files is in the side bar, under the launcher's tabs.
    await page.goto("/");
    await page.getByRole("link", { name: "Files", exact: true }).click();
    await page.waitForURL(/\/files$/);
    await expect(page.getByRole("heading", { name: "Files", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Files", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByText("Nothing here yet. Upload a file, or drop one anywhere on this page."),
    ).toBeVisible();
    await accessible(page);

    // She uploads a text file and a picture; the picture gets a small copy of itself.
    await upload(page, [
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from(NOTES) },
      { name: "photo.png", mimeType: "image/png", buffer: png() },
    ]);
    await expect(tiles(page)).toHaveCount(2);
    await expect(tile(page, "notes.txt")).toContainText("1 KB");
    const small = tile(page, "photo.png").locator("img");
    await expect(small).toHaveAttribute("src", /^\/api\/files\/[\w-]+\/thumb$/);
    await expect
      .poll(() => small.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await expect(page.getByText(/of 5\.0 GB used$/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pictures 1$/ })).toBeVisible();
    await accessible(page);
    await page.getByText("Saved").first().waitFor({ state: "detached" });
    await shot(page, "tiles-desktop");

    // She looks at each: the text as text, the picture as a picture.
    await choose(page, "notes.txt", "Open");
    const preview = page.getByRole("dialog", { name: "notes.txt" });
    await expect(preview.locator("pre")).toHaveText(NOTES);
    await expect(preview.locator("b")).toHaveCount(0);
    await accessible(page);
    await shot(page, "preview-desktop");
    await preview.getByRole("button", { name: "Close" }).click();
    await choose(page, "photo.png", "Open");
    const picture = page.getByRole("dialog", { name: "photo.png" }).getByAltText("photo.png");
    await expect
      .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBe(64);
    await page
      .getByRole("dialog", { name: "photo.png" })
      .getByRole("button", { name: "Close" })
      .click();

    // She renames the text file, then shares it with Max as an editor.
    await choose(page, "notes.txt", "Rename");
    await page.getByLabel("New name for notes.txt").fill("plan.txt");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(tile(page, "plan.txt")).toBeVisible();
    await expect(tile(page, "notes.txt")).toHaveCount(0);
    await choose(page, "plan.txt", "Share");
    const sharing = page.getByRole("dialog", { name: "Share plan.txt" });
    await expect(sharing.getByText("Only you can open this file.")).toBeVisible();
    await sharing.getByLabel("Add a person").fill("Max");
    await sharing.getByRole("button", { name: "Add Max Example" }).click();
    await sharing.getByLabel("Role for Max Example").selectOption("editor");
    await expect(sharing.getByLabel("Role for Max Example")).toHaveValue("editor");
    await accessible(page);
    await shot(page, "share-desktop");
    await sharing.getByRole("button", { name: "Close" }).click();

    // Max finds it under Shared with you, and saves a newer version.
    const other = max.page;
    await other.goto("/files");
    await other.getByRole("button", { name: "Shared with you" }).click();
    await expect(tile(other, "plan.txt")).toContainText("Shared by Ana Example");
    const chooser = other.waitForEvent("filechooser");
    await choose(other, "plan.txt", "Upload a newer version");
    await (
      await chooser
    ).setFiles({
      name: "plan-from-max.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Kickoff notes, with Max's changes.\n"),
    });
    await expect(other.getByText("Saved")).toBeVisible();
    await shot(other, "shared-with-you-desktop");
    await expect(other.getByRole("button", { name: "Rename plan.txt" })).toHaveCount(0);

    // Ana sees version 2 by Max, and brings version 1 back as version 3.
    await page.reload();
    await choose(page, "plan.txt", "Versions");
    const versions = page.getByRole("dialog", { name: "Versions of plan.txt" });
    await expect(versions.getByText(/^Version 2 · 1 KB · Max Example · /)).toBeVisible();
    await expect(versions.getByText("Current")).toHaveCount(1);
    await accessible(page);
    await shot(page, "versions-desktop");
    await versions.getByRole("button", { name: "Bring back version 1" }).click();
    await expect(versions.getByText(/^Version 3 · 1 KB · Ana Example · /)).toBeVisible();
    await versions.getByRole("button", { name: "Close" }).click();
    await choose(page, "plan.txt", "Open");
    await expect(page.getByRole("dialog", { name: "plan.txt" }).locator("pre")).toHaveText(NOTES);
    await page
      .getByRole("dialog", { name: "plan.txt" })
      .getByRole("button", { name: "Close" })
      .click();

    // She deletes the picture, finds it under Deleted, and brings it back.
    await choose(page, "photo.png", "Delete");
    await expect(tile(page, "photo.png")).toHaveCount(0);
    await page.getByRole("button", { name: "Deleted" }).click();
    await expect(tile(page, "photo.png")).toContainText("Removed for good in 29 days");
    await accessible(page);
    await shot(page, "deleted-desktop");
    await choose(page, "photo.png", "Bring back");
    await expect(page.getByText("Nothing is waiting to be removed.")).toBeVisible();
    await page.getByRole("button", { name: "Yours" }).click();
    await expect(tiles(page)).toHaveCount(2);

    // The same files as a list.
    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByRole("columnheader", { name: "Owner" })).toBeVisible();
    await expect(page.getByRole("row", { name: /plan\.txt/ })).toContainText("You");
    await accessible(page);
    await shot(page, "list-desktop");
    await page.setViewportSize({ width: 390, height: 844 });
    await accessible(page);
    await shot(page, "list-mobile");

    // A Slice admin opens Ana's files from Storage by person, and can open but not change them.
    const admin = owner.page;
    await admin.setViewportSize({ width: 1280, height: 800 });
    await admin.goto("/files");
    await admin.getByRole("button", { name: "Storage by person" }).click();
    await admin.getByRole("button", { name: "Ana Example’s files" }).click();
    await expect(admin.getByRole("heading", { name: "Ana Example’s files" })).toBeVisible();
    await expect(tiles(admin)).toHaveCount(2);
    await expect(admin.getByRole("button", { name: "Upload", exact: true })).toHaveCount(0);
    await admin.getByRole("button", { name: "More for plan.txt" }).click();
    await expect(admin.getByRole("button", { name: "Rename plan.txt" })).toHaveCount(0);
    await expect(admin.getByRole("button", { name: "Share plan.txt" })).toHaveCount(0);
    await admin.getByRole("button", { name: "Open plan.txt" }).click();
    await expect(admin.getByRole("dialog", { name: "plan.txt" }).locator("pre")).toHaveText(NOTES);
    await accessible(admin);
    await admin.getByRole("button", { name: "Close" }).click();
    await accessible(admin);
    await shot(admin, "admin-desktop");
    await admin.getByRole("button", { name: "Back to your files" }).click();
    await expect(admin.getByRole("button", { name: "Yours" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  } finally {
    await owner.context.close();
    await ana.context.close();
    await max.context.close();
  }
});

test("a sheet opened on a phone keeps its headings and columns", async ({ browser }) => {
  const owner = await signIn(browser, "owner@example.test");
  const lee = await signIn(browser, "lee.files@example.test");
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, lee.context, "Lee Example");
    const page = lee.page;
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/files");
    await upload(page, [
      {
        name: "budget.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("Item,Owner,Cost\nTravel,Lee,120\nVenue,Sam,300\n"),
      },
    ]);
    await expect(page.getByRole("button", { name: "More for budget.csv" })).toBeVisible();
    await choose(page, "budget.csv", "Open");
    const sheet = page.getByRole("dialog", { name: "budget.csv" });
    await expect(sheet.getByRole("columnheader", { name: "Cost" })).toBeVisible();
    const cost = sheet.getByRole("cell", { name: "120" });
    await expect(cost).toBeVisible();
    // The last column stays in its row, under its heading.
    expect(await cost.evaluate((cell) => getComputedStyle(cell).position)).toBe("static");
    await accessible(page);
  } finally {
    await owner.context.close();
    await lee.context.close();
  }
});

test("a member can stop a file while it is being sent, and nothing is kept", async ({
  browser,
}) => {
  const owner = await signIn(browser, "owner@example.test");
  const kim = await signIn(browser, "kim.files@example.test");
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, kim.context, "Kim Example");
    const page = kim.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    // The first piece is held until the file has been stopped.
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(/\/api\/files\/uploads\/[^/]+\/1$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/files");
    await upload(page, [
      { name: "draft.txt", mimeType: "text/plain", buffer: Buffer.from("A first draft.\n") },
    ]);
    const stop = page.getByRole("button", { name: "Stop sending draft.txt" });
    await expect(stop).toBeVisible();
    await accessible(page);
    const given = page.waitForRequest(
      (request) => request.method() === "DELETE" && /\/api\/files\/uploads\//.test(request.url()),
    );
    await stop.click();
    release();
    await given;
    await expect(page.getByRole("list", { name: "Uploads" })).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByText("Nothing here yet. Upload a file, or drop one anywhere on this page."),
    ).toBeVisible();
  } finally {
    await owner.context.close();
    await kim.context.close();
  }
});

test("with Files switched off there is no link, and the page says so", async ({ browser }) => {
  const ana = await signIn(browser, "ana.files@example.test");
  try {
    await switchFiles(ana.context, false);
    await ana.page.goto("/");
    await expect(ana.page.getByRole("link", { name: "Your apps" })).toBeVisible();
    await expect(ana.page.getByRole("link", { name: "Files", exact: true })).toHaveCount(0);
    await ana.page.goto("/files");
    await expect(ana.page.getByText("Files are switched off.")).toBeVisible();
    await expect(ana.page.getByRole("button", { name: "Upload" })).toHaveCount(0);
    await accessible(ana.page);
  } finally {
    await switchFiles(ana.context, true);
    await ana.context.close();
  }
});

test("finishing an upload refreshes the current tab and search", async ({ browser }) => {
  const owner = await signIn(browser, "owner@example.test");
  const memberFiles = await signIn(browser, "still.uploading@example.test");
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, memberFiles.context, "Taylor Example");
    const page = memberFiles.page;
    await page.goto("/files");
    await expect(page.getByText(/Nothing here yet/)).toBeVisible();

    for (const view of ["shared", "filtered"]) {
      const name = `new-${view}.txt`;
      let release = () => {};
      const held = new Promise<void>((done) => (release = done));
      const doneRequest = /\/api\/files\/uploads\/[^/]+\/done$/;
      await page.route(
        doneRequest,
        async (route) => {
          await held;
          await route.continue();
        },
        { times: 1 },
      );
      const started = page.waitForRequest(doneRequest);
      await upload(page, [{ name, mimeType: "text/plain", buffer: Buffer.from(NOTES) }]);
      await started;
      const switched = page.waitForResponse(
        view === "shared" ? /\/api\/files\?scope=shared/ : /[?&]search=absent/,
      );
      if (view === "shared") {
        await page.getByRole("button", { name: "Shared with you" }).click();
        await expect(page.getByText("Nobody has shared a file with you yet.")).toBeVisible();
      } else {
        await page.getByLabel("Search files").fill("absent");
        await expect(page.getByText("No files match.")).toBeVisible();
      }
      await switched;
      await expect(page.locator(".files-page")).not.toHaveAttribute("aria-busy", "true");
      const refreshed = page.waitForResponse(/\/api\/files\?/);
      release();
      const query = new URL((await refreshed).url()).searchParams;
      expect(query.get("scope")).toBe(view === "shared" ? "shared" : "yours");
      expect(query.get("search")).toBe(view === "shared" ? null : "absent");
      await expect(page.locator(".files-page")).not.toHaveAttribute("aria-busy", "true");
      await expect(tiles(page)).toHaveCount(0);
      if (view === "shared") {
        await page.getByRole("button", { name: "Yours" }).click();
        await expect(tile(page, name)).toBeVisible();
      }
    }
  } finally {
    await owner.context.close();
    await memberFiles.context.close();
  }
});

test("an empty page of search results can be continued with the keyboard", async ({ browser }) => {
  const owner = await signIn(browser, "owner@example.test");
  const reader = await signIn(browser, "file.search@example.test");
  try {
    await send(owner.context, { type: "join" });
    await member(owner.context, reader.context, "Dana Example");
    const page = reader.page;
    const cursor = "2026-12-12T12:00:00.000Z,last";
    // Stand in for hundreds of unmatched names. The records tests check the cursor itself.
    await page.route(/\/api\/files\?.*search=/, async (route) => {
      const after = new URL(route.request().url()).searchParams.get("after");
      await route.fulfill({
        json: {
          files: [],
          counts: { pdf: 604 },
          used: 1048576,
          allowance: 5 * 1024 ** 3,
          admin: false,
          next: after === cursor ? null : cursor,
        },
      });
    });
    await page.goto("/files");
    await expect(page.getByText(/Nothing here yet/)).toBeVisible();
    await page.getByLabel("Search files").fill("équipe");
    await expect(page.getByText("Choose Show more to keep searching.")).toBeVisible();
    const more = page.getByRole("button", { name: "Show more" });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole("button", { name: /^PDF 604/ }).focus();
      await page.keyboard.press("Tab");
      await expect(more).toBeFocused();
      await accessible(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await shot(page, width === 390 ? "search-mobile" : "search-desktop");
    }
    await page.keyboard.press("Enter");
    await expect(page.getByText("No files match.")).toBeVisible();
    await expect(more).toHaveCount(0);
  } finally {
    await owner.context.close();
    await reader.context.close();
  }
});

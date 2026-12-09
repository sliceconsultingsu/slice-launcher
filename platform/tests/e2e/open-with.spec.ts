import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

// Open with (docs/files.md), end to end, with invented people: Jude made the app "Sheets
// example", which opens csv files; Tess keeps a made-up budget in Files and opens it with the app.
//
// The harness serves nothing at an app's address, so this test stands in for it: the app is
// built by the code that builds an app when it is published (tests/e2e/build-file-app.ts), its
// one screen of its own is the example the builder's guide hands an AI, and what its page asks
// under /__slice/files is passed on to the harness, where production's own code answers it for
// the person signed in. The front door itself has its own tests (front-door.test.ts).
const APP = "sheets-example";
const APP_ORIGIN = `https://${APP}.apps.slice-e2e-only.test`;

type Built = {
  kit: string;
  kitFiles: string[];
  kitFonts: string[];
  policy: string;
  framedPolicy: string;
  opens: string[];
  screens: string[];
  source: { path: string; text?: string; base64?: string }[];
  files: { path: string; type: string; base64: string }[];
};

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
/** Files stays on; Open with is switched as FILES_OPEN_WITH switches it. */
async function switchOpenWith(context: BrowserContext, openWith: boolean) {
  const response = await context.request.post("/__e2e/files", {
    headers: { origin: origin() },
    data: { on: true, openWith },
  });
  expect(await response.json()).toEqual({ on: true, openWith });
}
/** Chooses files with the page's Upload button. */
async function upload(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await (await chooser).setFiles(files);
}
/** The three dots on a file, then one thing in its menu. */
async function choose(page: Page, file: string, action: string) {
  await page.getByRole("button", { name: `More for ${file}` }).click();
  await page.getByRole("button", { name: `${action} ${file}`, exact: true }).click();
}
/** What a file's menu offers, in order. */
async function offered(page: Page, file: string) {
  const dots = page.getByRole("button", { name: `More for ${file}` });
  await dots.click();
  const labels = await dots
    .locator("xpath=..")
    .locator(".card-menu-list li")
    .evaluateAll((items) =>
      items.map((item) => (item.firstElementChild?.firstChild?.textContent ?? "").trim()),
    );
  await dots.click();
  return labels;
}
/** A picture of the page for the guide (docs/images/files), kept with the test's results. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`files-${name}.png`) });
/** Saves a newer version of a file from outside the app, as the Files page does. */
async function saveNewer(context: BrowserContext, id: string, version: number, text: string) {
  const headers = { origin: origin() };
  const body = Buffer.from(text);
  const started = await context.request.post("/api/files/uploads", {
    headers,
    data: { name: "budget.csv", bytes: body.length, replaces: { id, version } },
  });
  const { upload } = (await started.json()) as { upload: string };
  await context.request.put(`/api/files/uploads/${upload}/1`, {
    headers: { ...headers, "content-type": "application/octet-stream" },
    data: body,
  });
  const done = await context.request.post(`/api/files/uploads/${upload}/done`, {
    headers,
    data: {},
  });
  expect(done.status()).toBe(201);
}

/**
 * Serves the built app at its own address to this person's browser, under the browser rules an
 * app's address has, and passes what its page asks about files on to the harness.
 */
async function serve(context: BrowserContext, app: Built, me: { id: string; name: string }) {
  const files = new Map(app.files.map((file) => [`/${file.path}`, file]));
  const screens = new Set(app.screens.map((name) => (name === "home" ? "/" : `/${name}`)));
  const headers = { "Content-Security-Policy": app.policy, "X-Content-Type-Options": "nosniff" };
  const asked: string[] = [];
  await context.route(`${APP_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    if (pathname === "/__slice/files" || pathname.startsWith("/__slice/files/")) {
      asked.push(`${request.method()} ${pathname}`);
      const range = await request.headerValue("range");
      const answer = await context.request.fetch(
        `/__e2e/app-files/${APP}${pathname.slice("/__slice/files".length)}${search}`,
        {
          method: request.method(),
          headers: {
            "content-type":
              (await request.headerValue("content-type")) ?? "application/octet-stream",
            ...(range ? { range } : {}),
          },
          data: request.postDataBuffer() ?? undefined,
        },
      );
      // A file's bytes keep the headers Files gave them; everything else is under the app's.
      return route.fulfill({
        status: answer.status(),
        headers: { ...headers, ...answer.headers() },
        body: await answer.body(),
      });
    }
    if (pathname === "/__slice/me")
      return route.fulfill({
        headers,
        json: {
          ...me,
          manager: false,
          preview: false,
          powers: [],
          app: { id: APP, name: "Sheets example" },
          slice: origin(),
        },
      });
    if (pathname === "/__slice/count") return route.fulfill({ status: 204, headers });
    if (pathname.startsWith(`${app.kit}/`)) {
      const name = pathname.slice(app.kit.length + 1);
      if (app.kitFonts.includes(name))
        return route.fulfill({
          headers,
          contentType: "font/woff2",
          body: await readFile(new URL(`../../public/fonts/dm-sans/${name}`, import.meta.url)),
        });
      if (!app.kitFiles.includes(name)) return route.fulfill({ status: 404 });
      return route.fulfill({
        headers,
        contentType: name.endsWith(".css") ? "text/css" : "text/javascript",
        body: await readFile(new URL(`../../public/slice-kit/1/${name}`, import.meta.url)),
      });
    }
    const file = files.get(pathname) ?? (screens.has(pathname) ? files.get("/index.html") : null);
    if (!file) return route.fulfill({ status: 404, headers, body: "Not found" });
    const framed = request.isNavigationRequest() && request.frame().parentFrame() !== null;
    return route.fulfill({
      headers: framed ? { ...headers, "Content-Security-Policy": app.framedPolicy } : headers,
      contentType: file.type,
      body: Buffer.from(file.base64, "base64"),
    });
  });
  return { asked };
}

test("a member opens a file with an app, saves it from there, keeps a copy, and takes the file back", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const app = JSON.parse(
    execFileSync("pnpm", ["exec", "tsx", "tests/e2e/build-file-app.ts", origin()], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  ) as Built;
  expect(app.opens).toEqual(["csv"]);
  const owner = await signIn(browser, "owner@example.test");
  const tess = await signIn(browser, "tess.open@example.test");
  const jude = await signIn(browser, "jude.open@example.test");
  const problems: string[] = [];
  tess.page.on("pageerror", (error) => problems.push(error.message));
  try {
    await send(owner.context, { type: "join" });
    const tessId = await member(owner.context, tess.context, "Tess Example");
    const judeId = await member(owner.context, jude.context, "Jude Example");
    await switchOpenWith(tess.context, true);

    // Jude's AI publishes the app, and Jude shares it with Tess.
    const published = await jude.context.request.post("/__e2e/member-app", {
      headers: { origin: origin() },
      data: {
        id: APP,
        name: "Sheets example",
        description: "Opens a table as text. Made up for a test.",
        files: app.source,
      },
    });
    expect(published.status(), await published.text()).toBe(200);
    await send(jude.context, {
      type: "app.update",
      id: APP,
      visibility: "private",
      managers: [judeId],
      people: [{ memberId: tessId, powers: [] }],
    });

    const page = tess.page;
    await page.goto("/files");
    await upload(page, [
      {
        name: "budget.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("Item,Cost\nTravel,120\n"),
      },
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Made-up notes.\n") },
    ]);
    await expect(page.getByRole("button", { name: "More for notes.txt" })).toBeVisible();
    await expect(page.getByRole("button", { name: "More for budget.csv" })).toBeVisible();

    // Until a Slice admin agrees, only the people who run the app are offered it.
    expect(await offered(page, "budget.csv")).not.toContain("Open with");
    await send(owner.context, { type: "memberapp.files", id: APP, opens: ["csv"] });
    await page.reload();
    await expect(page.getByRole("button", { name: "More for budget.csv" })).toBeVisible();
    expect((await offered(page, "budget.csv")).slice(0, 3)).toEqual([
      "Open",
      "Open with",
      "Download",
    ]);
    // A kind the app does not open is not offered it.
    expect(await offered(page, "notes.txt")).not.toContain("Open with");

    // The list of apps, and what an app is given.
    await choose(page, "budget.csv", "Open with");
    const dialog = page.getByRole("dialog", { name: 'Open "budget.csv" with' });
    await expect(dialog.getByRole("button", { name: "Open in Sheets example" })).toBeVisible();
    await expect(dialog.getByText("An app is given only this file, and acts as you")).toBeVisible();
    await expect(dialog.getByText("Can open this file until")).toHaveCount(0);
    await accessible(page);

    // Chosen: the file is handed over, and the person lands in the app with the file in it.
    const { asked } = await serve(tess.context, app, { id: tessId, name: "Tess Example" });
    await dialog.getByRole("button", { name: "Open in Sheets example" }).click();
    await page.waitForURL(/\/build\/sheets-example\?file=[\w-]{22}$/);
    const id = new URL(page.url()).searchParams.get("file")!;
    const frame = page.frameLocator('iframe[title="Sheets example, running"]');
    await expect(frame.getByRole("heading", { name: "budget.csv", level: 1 })).toBeVisible();
    const text = frame.getByLabel("Text");
    await expect(text).toHaveValue("Item,Cost\nTravel,120\n");
    // What the file is, then what it is now and its bytes: nothing else, and no other file.
    expect(asked).toEqual([
      `GET /__slice/files/${id}`,
      `GET /__slice/files/${id}`,
      `GET /__slice/files/${id}/content`,
    ]);

    // Saved from the app: a newer version of the same file, which Files then shows.
    await text.fill("Item,Cost\nTravel,150\n");
    await frame.getByRole("button", { name: "Save", exact: true }).click();
    await expect(frame.getByText("Saved as version 2.")).toBeVisible();
    const current = await (await tess.context.request.get(`/api/files/${id}/content`)).text();
    expect(current).toBe("Item,Cost\nTravel,150\n");

    // Someone saves first: the app does not save over it. Dropping the work shows the newer
    // version, and the person goes on from there.
    const savedOver = frame.getByText("Someone saved a newer version while you were working.");
    await saveNewer(tess.context, id, 2, "Item,Cost\nTravel,175\n");
    await text.fill("Item,Cost\nTravel,160\n");
    await frame.getByRole("button", { name: "Save", exact: true }).click();
    await expect(savedOver).toBeVisible();
    expect(await (await tess.context.request.get(`/api/files/${id}/content`)).text()).toBe(
      "Item,Cost\nTravel,175\n",
    );
    await frame.getByRole("button", { name: "Drop my changes" }).click();
    await expect(frame.getByText("This is the newer version.")).toBeVisible();
    await expect(text).toHaveValue("Item,Cost\nTravel,175\n");
    await text.fill("Item,Cost\nTravel,180\n");
    await frame.getByRole("button", { name: "Save", exact: true }).click();
    await expect(frame.getByText("Saved as version 4.")).toBeVisible();

    // Someone saves first again, and this time the work is kept as a copy.
    await saveNewer(tess.context, id, 4, "Item,Cost\nTravel,190\n");
    await text.fill("Item,Cost\nTravel,185\n");
    await frame.getByRole("button", { name: "Save", exact: true }).click();
    await expect(savedOver).toBeVisible();
    await frame.getByRole("button", { name: "Keep mine as a copy" }).click();
    await expect(frame.getByText("Kept as a copy in your Files.")).toBeVisible();
    await expect(frame.getByRole("heading", { name: "budget (copy).csv", level: 1 })).toBeVisible();
    // A reload of the page on Slice OS opens the file it was opened with.
    await page.reload();
    await expect(frame.getByRole("heading", { name: "budget.csv", level: 1 })).toBeVisible();
    await expect(frame.getByLabel("Text")).toHaveValue("Item,Cost\nTravel,190\n");

    // Back in Files: the copy is there, and the list says the app can open the budget.
    await page.goto("/files");
    await expect(page.getByRole("button", { name: "More for budget (copy).csv" })).toBeVisible();
    await choose(page, "budget.csv", "Versions");
    const versions = page.getByRole("dialog", { name: "Versions of budget.csv" });
    await expect(versions.getByText(/^Version 5 ·/)).toBeVisible();
    await versions.getByRole("button", { name: "Close" }).click();
    await choose(page, "budget.csv", "Open with");
    await expect(dialog.getByText(/^Can open this file until \w{3} \d{1,2}, \d{4}$/)).toBeVisible();
    await accessible(page);
    await shot(page, "open-with-desktop");
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(dialog.getByRole("button", { name: "Open in Sheets example" })).toBeVisible();
    await accessible(page);
    await shot(page, "open-with-phone");
    await page.setViewportSize({ width: 1280, height: 720 });

    // Taken away: the app is answered as if there were no such file.
    await dialog.getByRole("button", { name: "Take away from Sheets example" }).click();
    await expect(dialog.getByText("Can open this file until")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Open in Sheets example" })).toBeVisible();
    const taken = await tess.context.request.get(`/__e2e/app-files/${APP}/${id}`);
    expect(taken.status()).toBe(404);
    expect(await taken.json()).toEqual({
      error: "This app was not given that file. Open it from Files.",
    });
    await dialog.getByRole("button", { name: "Close" }).click();

    // Switched off, nothing offers it and its addresses are not there.
    await switchOpenWith(tess.context, false);
    await page.reload();
    await expect(page.getByRole("button", { name: "More for budget.csv" })).toBeVisible();
    expect(await offered(page, "budget.csv")).not.toContain("Open with");
    expect((await tess.context.request.get(`/api/files/${id}/apps`)).status()).toBe(404);
    expect((await tess.context.request.get(`/__e2e/app-files/${APP}/${id}`)).status()).toBe(404);
    expect(problems).toEqual([]);
  } finally {
    await switchOpenWith(tess.context, false);
    await owner.context.close();
    await tess.context.close();
    await jude.context.close();
  }
});

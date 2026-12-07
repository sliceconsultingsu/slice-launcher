import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { database } from "../database";

// The app shape (docs/member-apps.md), in a real browser: the starter is built by the same code
// that builds an app when it is published (tests/e2e/build-shaped.ts), and served to Chromium
// with the kit's real files under the browser rules every app's address has. The address and
// the person are made up, and slice-e2e-only: this stands in for the launcher answering an app's
// address, which the harness does not serve.
const ORIGIN = "https://shaped.apps.slice-e2e-only.test";
/** Slice OS's own address in this test, where the app is shown under its bar. */
const SLICE = "https://slice-e2e-only.test";

type Shaped = {
  kit: string;
  kitFiles: string[];
  kitFonts: string[];
  policy: string;
  framedPolicy: string;
  screens: string[];
  files: { path: string; type: string; base64: string }[];
  /** The starter that keeps a list on Slice OS, and its server code as it is uploaded to run. */
  list: { screens: string[]; files: Shaped["files"]; server: string };
};
type Person = { id: string; name: string; manager: boolean };
type Worker = { fetch(request: Request, env: { DB: unknown }): Promise<Response> };

/**
 * Serves an app in the shape to the page. With `saved`, it is the list starter and its server
 * code answers /api/, told who is asking the way the launcher tells it: `saved.who()` is the
 * person signed in, and `saved.worker` is the app's server code, run on a database of its own.
 * What the app told Slice OS to count is answered as the launcher answers it, and handed back.
 */
async function serve(page: Page, saved?: { who: () => Person; worker: (code: string) => Worker }) {
  const both = JSON.parse(
    execFileSync("pnpm", ["exec", "tsx", "tests/e2e/build-shaped.ts"], { encoding: "utf8" }),
  ) as Shaped;
  const app = saved ? { ...both, ...both.list } : both;
  const worker = saved?.worker(both.list.server);
  const counted: string[] = [];
  const files = new Map(app.files.map((file) => [`/${file.path}`, file]));
  const screens = new Set(app.screens.map((name) => (name === "home" ? "/" : `/${name}`)));
  const headers = { "Content-Security-Policy": app.policy, "X-Content-Type-Options": "nosniff" };
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const me = saved?.who() ?? { id: "m1", name: "Riley Example", manager: true };
    // What is counted inside the app: a screen it has, or a name its app.json lists.
    if (pathname === "/__slice/count" && route.request().method() === "POST") {
      const asked = new URL(route.request().url()).searchParams;
      const screen = asked.get("screen");
      const known =
        screen !== null
          ? app.screens.includes(screen)
          : Boolean(saved) && asked.get("event") === "item_added";
      if (known) counted.push(asked.toString());
      return known
        ? route.fulfill({ status: 204, headers })
        : route.fulfill({
            status: 400,
            headers,
            json: { error: "This app counts no such thing." },
          });
    }
    if (pathname === "/__slice/me")
      return route.fulfill({
        headers,
        json: {
          ...me,
          preview: false,
          powers: [],
          app: { id: "shaped", name: saved ? "Team list" : "Kickoff checklist" },
          slice: SLICE,
        },
      });
    // The app's server code, as the launcher passes a page's request on: who is asking comes
    // from Slice OS, never from the page.
    if (worker && pathname.startsWith("/api/")) {
      const request = route.request();
      const answer = await worker.fetch(
        new Request(request.url(), {
          method: request.method(),
          headers: {
            "Content-Type": "application/json",
            "X-Slice-Member-Id": me.id,
            "X-Slice-Member-Name": encodeURIComponent(me.name),
            "X-Slice-Manager": String(me.manager),
            "X-Slice-Powers": "",
          },
          body: request.postData() ?? undefined,
        }),
        { DB: (await db()).db },
      );
      return route.fulfill({
        status: answer.status,
        headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
        body: await answer.text(),
      });
    }
    // One person's profile as Slice OS tells an app's page: never a phone number or an email.
    if (pathname === "/__slice/people/m1")
      return route.fulfill({
        headers,
        json: {
          id: "m1",
          name: "Riley Example",
          role: "Consultant",
          picture: null,
          details: {
            about: "I like building models and explaining them.",
            experience: [
              {
                title: "Summer analyst",
                employer: "Example Partners",
                kind: "Internship",
                startMonth: "2026-06",
                endMonth: "2026-08",
                city: "Syracuse",
                summary: "Built a pricing model for a made-up client.",
              },
            ],
            university: "Syracuse University",
            school: "Whitman",
            major: "Finance",
            year: "Junior",
            joinedSemester: "Fall 2025",
            graduationSemester: "Spring 2027",
            skills: ["Excel", "SQL", "Interviewing"],
            linkedin: "https://www.linkedin.com/in/riley-example",
          },
        },
      });
    if (pathname.startsWith("/__slice/people/"))
      return route.fulfill({
        status: 404,
        headers,
        json: { error: "This profile is not available." },
      });
    if (pathname.startsWith(`${app.kit}/`)) {
      const name = pathname.slice(app.kit.length + 1);
      // The typeface is Slice OS's own copy, answered beside the kit.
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
    // Only the page itself may be framed, and only by Slice OS.
    const framed =
      route.request().isNavigationRequest() && route.request().frame().parentFrame() !== null;
    return route.fulfill({
      headers: framed ? { ...headers, "Content-Security-Policy": app.framedPolicy } : headers,
      contentType: file.type,
      body: Buffer.from(file.base64, "base64"),
    });
  });
  // Slice OS's view of the app: the app in a frame, under Slice OS's own bar.
  await page.route(`${SLICE}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><title>Slice OS</title><style>html,body{margin:0;height:100%}header{height:48px;font:14px sans-serif;padding:14px}iframe{border:0;width:100%;height:calc(100% - 48px);display:block}</style></head><body><header>Kickoff checklist</header><iframe title="Kickoff checklist" src="${ORIGIN}/"></iframe></body></html>`,
    }),
  );
  return { counted };
}
// A database of the app's own, made the first time its server code is asked for anything.
let kept: ReturnType<typeof database> | undefined;
const db = () => (kept ??= database());
test.afterAll(async () => {
  await (await kept)?.runtime.dispose();
});

async function accessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
  ).toEqual([]);
}

test("an app in the shape runs in a browser on the kit, with a screen at each address", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  const { counted } = await serve(page);

  // The first screen, built from screens/home.tsx, in Slice's look, greeting who is signed in.
  await page.goto(`${ORIGIN}/`);
  await expect(page).toHaveTitle("Kickoff checklist");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hello, Riley Example.");
  const button = page.getByRole("button", { name: /^Pressed/ });
  await expect(button).toHaveText("Pressed 0 times");
  // The look Slice OS itself wears: an ink button, DM Sans, a white card on a grey page.
  await expect(button).toHaveCSS("background-color", "rgb(22, 23, 26)");
  await expect(page.locator("body")).toHaveCSS("font-family", /^"DM Sans"/);
  expect(await page.evaluate(() => document.fonts.check('14px "DM Sans"'))).toBe(true);
  await expect(page.locator(".kit-section").first()).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );

  // The frame Slice OS draws from app.json: the app's name, its sections, and the way to its
  // page and settings on Slice OS. The app wrote none of it.
  const bar = page.getByRole("navigation", { name: "Kickoff checklist" });
  await expect(bar.getByRole("link")).toHaveText(["Home", "About"]);
  await expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  // Riley runs the app, so the frame leads to Manage, which Slice OS supplies for every app.
  await expect(page.getByRole("link", { name: "Manage this app" })).toHaveAttribute(
    "href",
    `${SLICE}/build/shaped?open=manage`,
  );
  await expect(page.getByRole("link", { name: "About this app" })).toHaveAttribute(
    "href",
    `${SLICE}/about/shaped`,
  );
  await expect(page.getByRole("link", { name: "Open in Slice OS" })).toHaveAttribute(
    "href",
    `${SLICE}/build/shaped`,
  );
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("app-shape-home-desktop.png") });

  // What is kept with useStored is there after a reload.
  await button.click();
  await button.click();
  await expect(button).toHaveText("Pressed 2 times");
  await page.reload();
  await expect(page.getByRole("button", { name: /^Pressed/ })).toHaveText("Pressed 2 times");

  // The bar shows another screen at its own address, without loading the page again.
  await page.evaluate(() => {
    (window as unknown as { stayed: boolean }).stayed = true;
  });
  await bar.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/about`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this app");
  await expect(bar.getByRole("link", { name: "About" })).toHaveAttribute("aria-current", "page");
  // Each screen shown is counted for the people who run the app, once as the person arrives:
  // the first screen when the app was opened and again after the reload, then this one. The
  // app's code did nothing to make that happen.
  await expect.poll(() => counted).toEqual(["screen=home", "screen=home", "screen=about"]);
  await expect(bar.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hello, Riley Example.");

  // That address is a real one: it opens on its own and survives a reload.
  await page.goto(`${ORIGIN}/about`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this app");
  await page.reload();
  await expect(page.getByText("Nothing here yet")).toBeVisible();

  // On a phone the sections run along the bottom, and the head keeps one link to Slice OS: Manage
  // for someone who runs the app, the app's page for everyone else.
  await page.setViewportSize({ width: 390, height: 844 });
  const list = page.locator(".kit-bar-list");
  await expect(list).toHaveCSS("position", "fixed");
  const box = (await list.boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(844);
  await expect(page.getByRole("link", { name: "Manage", exact: true })).toHaveAttribute(
    "href",
    `${SLICE}/build/shaped?open=manage`,
  );
  await expect(page.getByRole("link", { name: "Manage this app" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Open in Slice OS" })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("app-shape-about-mobile.png") });

  // A profile is read from Slice OS and drawn by the kit: the app keeps no copy of its own.
  await page.goto(`${ORIGIN}/people`);
  await expect(page.getByRole("heading", { name: "Riley Example", level: 2 })).toBeVisible();
  await expect(page.getByText("At Slice since Fall 2025")).toBeVisible();
  await expect(page.locator(".kit-section h2")).toHaveText([
    "About",
    "Experience",
    "Studies",
    "Good at",
    "How to reach",
  ]);
  await expect(page.getByText("Jun 2026 to Aug 2026 · Syracuse")).toBeVisible();
  await expect(page.getByRole("link", { name: "linkedin.com/in/riley-example" })).toHaveAttribute(
    "href",
    "https://www.linkedin.com/in/riley-example",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("app-shape-profile-mobile.png") });
  await page.setViewportSize({ width: 1280, height: 720 });
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("app-shape-profile-desktop.png") });
  // Someone the app is not told about is answered like nobody, and the part says so.
  const sofar = problems.length;
  await page.goto(`${ORIGIN}/people?id=m2`);
  await expect(page.getByText("Profile not available")).toBeVisible();
  await expect(
    page.getByText("Slice OS does not show this app that person's profile."),
  ).toBeVisible();
  // The browser notes the refusal in its console, and that is all it notes.
  expect(problems.splice(sofar)).toEqual([
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
  ]);

  // Under Slice OS's bar, which already names the app and holds its settings, the frame draws
  // the sections and nothing else.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${SLICE}/`);
  const inside = page.frameLocator("iframe");
  await expect(inside.getByRole("heading", { level: 1 })).toHaveText("Hello, Riley Example.");
  await expect(inside.getByRole("navigation", { name: "Kickoff checklist" })).toBeVisible();
  await expect(inside.locator(".kit-bar-head")).toHaveCount(0);
  await expect(inside.getByRole("link", { name: "Open in Slice OS" })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("app-shape-under-slice-os.png") });

  // Nothing came from anywhere but the app's own address, and nothing went wrong.
  expect(problems).toEqual([]);
});

test("an app in the shape keeps a list on Slice OS, under the rules its server.ts gives", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  // Three made-up people. Sam and Jo can open the app; Riley runs it.
  const sam = { id: "m2", name: "Sam Sample", manager: false };
  const jo = { id: "m3", name: "Jo Madeup", manager: false };
  const riley = { id: "m1", name: "Riley Example", manager: true };
  let here: Person = sam;
  const running: { worker?: Worker } = {};
  const code: string[] = [];
  const { counted } = await serve(page, {
    who: () => here,
    worker: (built) => {
      code.push(built);
      return { fetch: (request, env) => running.worker!.fetch(request, env) };
    },
  });
  // What runs is what Slice OS built from server.ts and would upload: one module, as it stands.
  running.worker = (
    (await import(`data:text/javascript;base64,${Buffer.from(code[0]).toString("base64")}`)) as {
      default: Worker;
    }
  ).default;
  const item = (title: string) => page.locator(".items li").filter({ hasText: title });

  // Sam opens the app to an empty list, and adds to it.
  await page.goto(`${ORIGIN}/`);
  await expect(page).toHaveTitle("Team list");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shared list");
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  await page.getByLabel("Item").fill("Book the room");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(item("Book the room")).toBeVisible();
  await expect(page.getByLabel("Item")).toHaveValue("");
  // It is Sam's, so Sam is offered both things that can be done to it.
  await expect(item("Book the room").getByRole("button")).toHaveText(["Done", "Remove"]);
  // What Slice OS refuses is shown in its own words, and nothing is added.
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("alert")).toHaveText('Fill in "title".');
  await expect(page.locator(".items li")).toHaveCount(1);
  // The app counts items added, under the name its app.json lists: one was, and the refused
  // one was not.
  await expect
    .poll(() => counted.filter((what) => what.startsWith("event=")))
    .toEqual(["event=item_added"]);

  // Jo sees the same list, because it is kept on Slice OS and not in Sam's browser. Jo is told
  // Sam's entry is not Jo's to change, so the screen offers nothing on it.
  here = jo;
  await page.reload();
  await expect(item("Book the room")).toBeVisible();
  await expect(item("Book the room").getByRole("button")).toHaveCount(0);
  await page.getByLabel("Item").fill("Bring the printouts");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.locator(".items li")).toHaveText([/Bring the printouts/, /Book the room/]);
  await item("Bring the printouts").getByRole("button", { name: "Done" }).click();
  await expect(item("Bring the printouts").locator("s")).toHaveText("Bring the printouts");
  await expect(item("Bring the printouts").getByRole("button").first()).toHaveText("Not done");
  // The rule is kept on Slice OS, not by the screen: a request the screen never offers is
  // refused there, in words.
  const sams = await page.evaluate(async () => {
    const listed = (await (await fetch("/api/data/items")).json()) as {
      rows: { id: number; title: string }[];
    };
    const id = listed.rows.find((row) => row.title === "Book the room")!.id;
    const refused = await fetch(`/api/data/items/${id}`, { method: "DELETE" });
    return { status: refused.status, body: (await refused.json()) as { error: string } };
  });
  expect(sams).toEqual({
    status: 403,
    body: {
      error: "Only the person who added this, or an owner or editor of the app, can remove it.",
    },
  });
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("app-shape-list-desktop.png") });

  // On a phone the list still fits, with its buttons under each entry where they do not.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("app-shape-list-mobile.png") });
  await page.setViewportSize({ width: 1280, height: 720 });

  // Riley runs the app, so may change and remove anyone's entry.
  here = riley;
  await page.reload();
  await expect(item("Book the room").getByRole("button")).toHaveText(["Done", "Remove"]);
  await item("Book the room").getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".items li")).toHaveText([/Bring the printouts/]);
  await page.reload();
  await expect(page.locator(".items li")).toHaveCount(1);

  // The only things the browser noted are the two refusals this test asked for.
  expect(problems).toEqual([
    "Failed to load resource: the server responded with a status of 400 (Bad Request)",
    "Failed to load resource: the server responded with a status of 403 (Forbidden)",
  ]);
});

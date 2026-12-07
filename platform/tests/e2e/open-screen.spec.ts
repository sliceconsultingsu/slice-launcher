import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { database } from "../database";

// A screen open to people outside Slice (docs/member-apps.md, "Pages open to people outside
// Slice"), in a real browser that is signed in nowhere. The app is the builder's guide's own
// example, built by the code that builds an app when it is published (tests/e2e/build-open.ts)
// and served with the kit's real files under the browser rules every app's address has. The
// address and the people are made up, and slice-e2e-only: this stands in for the launcher
// answering an opened app's address, which the harness does not serve. What the launcher itself
// answers an outsider is tested in src/member-apps/front-door.test.ts.
const ORIGIN = "https://info-night.apps.slice-e2e-only.test";
const FOOT =
  "A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here.";
const BUSY = "This page is taking too many answers just now. Try again in a minute.";

type Built = {
  kit: string;
  kitFiles: string[];
  kitFonts: string[];
  policy: string;
  openScreens: string[];
  files: { path: string; type: string; base64: string }[];
  server: string;
};
type Worker = { fetch(request: Request, env: { DB: unknown }): Promise<Response> };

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

test("someone outside Slice opens a sign-up screen, sends it, and is asked nothing about who they are", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));

  const app = JSON.parse(
    execFileSync("pnpm", ["exec", "tsx", "tests/e2e/build-open.ts"], { encoding: "utf8" }),
  ) as Built;
  // What runs is what Slice OS built from server.ts and would upload: one module, as it stands.
  const worker = (
    (await import(`data:text/javascript;base64,${Buffer.from(app.server).toString("base64")}`)) as {
      default: Worker;
    }
  ).default;
  const files = new Map(app.files.map((file) => [`/${file.path}`, file]));
  const headers = { "Content-Security-Policy": app.policy, "X-Content-Type-Options": "nosniff" };
  /** Every address the browser asked the app's address for. */
  const asked: string[] = [];
  /** While true, the app has had its changes for the minute. */
  let busy = false;
  await page.route(`${ORIGIN}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    asked.push(`${request.method()} ${pathname}`);
    // The kit's files are Slice OS's own and public.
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
    // The app's server code under /api/open/, told that nobody is identified and nothing else.
    if (pathname.startsWith("/api/open/")) {
      if (busy && request.method() !== "GET")
        return route.fulfill({ status: 429, headers, json: { error: BUSY } });
      const answer = await worker.fetch(
        new Request(request.url(), {
          method: request.method(),
          headers: { "Content-Type": "application/json", "X-Slice-Outside": "true" },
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
    // The open page and its files. An open screen's address is the open page.
    const open = pathname === "/open" || pathname.startsWith("/open/");
    const screen = /^\/open\/([^/]+)\/?$/.exec(pathname)?.[1];
    const file =
      files.get(pathname) ??
      (pathname === "/open" || (screen && app.openScreens.includes(screen))
        ? files.get("/open/index.html")
        : null);
    if (open && file)
      return route.fulfill({
        headers: { ...headers, "X-Robots-Tag": "noindex, nofollow" },
        contentType: file.type,
        body: Buffer.from(file.base64, "base64"),
      });
    if (open) return route.fulfill({ status: 404, headers, body: "Not found" });
    // Everything else at the app is for members: anything a page loads is refused, and a page
    // is sent to Slice OS to sign in, which this stands in for.
    if (request.isNavigationRequest())
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html lang="en"><head><title>Sign in to Slice OS</title></head><body><h1>Sign in</h1></body></html>',
      });
    return route.fulfill({ status: 401, headers, body: "Unauthorized" });
  });

  // Sam is not a member and is signed in nowhere. The link from a QR code opens the screen.
  await page.goto(`${ORIGIN}/open/sign-up`);
  await expect(page).toHaveTitle("Info night");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Info night sign-up");
  // The page says who is collecting what, and why.
  await expect(page.getByText("Slice Consulting keeps your name and email address")).toBeVisible();
  // A plain frame: no bar, no sections, no way into Slice OS, and one line at the foot.
  await expect(page.locator(".slice-open-foot")).toHaveText(FOOT);
  await expect(page.locator("nav, .kit-bar, .kit-frame")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
  expect(await page.locator('meta[name="robots"]').getAttribute("content")).toBe(
    "noindex, nofollow",
  );
  await expect(page.getByRole("button", { name: "Sign up" })).toBeDisabled();
  await accessible(page);

  // The app has had its changes for the minute. What Sam typed stays, with a plain sentence.
  await page.getByLabel("Name").fill("Sam Example");
  await page.getByLabel("Email address").fill("sam@example.test");
  busy = true;
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("alert")).toHaveText(BUSY);
  await expect(page.getByLabel("Name")).toHaveValue("Sam Example");
  await expect(page.getByLabel("Email address")).toHaveValue("sam@example.test");
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("open-screen-busy-desktop.png") });

  // A minute later it goes through, and the form is cleared.
  busy = false;
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("status")).toHaveText("Thank you. You are on the list.");
  await expect(page.getByLabel("Name")).toHaveValue("");
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("open-screen-desktop.png") });

  // On a phone, where a QR code is opened, it fits.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("open-screen-mobile.png") });
  await page.setViewportSize({ width: 1280, height: 720 });

  // What Sam sent is in the app's own database, by nobody Slice OS identified, and is read by
  // the people who run the app, as a member's screen would read it.
  const read = async (manager: boolean) => {
    const answer = await worker.fetch(
      new Request(`${ORIGIN}/api/data/sign_ups`, {
        headers: {
          "X-Slice-Member-Id": manager ? "m1" : "m2",
          "X-Slice-Member-Name": manager ? "Riley%20Example" : "Jo%20Madeup",
          "X-Slice-Manager": String(manager),
        },
      }),
      { DB: (await db()).db },
    );
    return { status: answer.status, body: (await answer.json()) as { rows?: unknown[] } };
  };
  expect((await read(true)).body.rows).toEqual([
    expect.objectContaining({
      name: "Sam Example",
      email: "sam@example.test",
      by: { id: "outside", name: "" },
    }),
  ]);
  expect((await read(false)).status).toBe(403);

  // The page asked the app's address for itself, the kit and the one address it sends to, and
  // asked Slice OS nothing: not who is here, and nothing to count.
  expect(asked.filter((what) => !what.includes(`${app.kit}/`))).toEqual([
    "GET /open/sign-up",
    "GET /open/app.entry.js",
    "GET /open/sign-up.tsx",
    "POST /api/open/sign-ups",
    "POST /api/open/sign-ups",
  ]);

  // What the kit keeps for members answers as nobody on an open screen, without a request.
  const before = asked.length;
  const nobody = await page.evaluate(async (address) => {
    const kit = (await import(address)) as { track(name: string): void };
    kit.track("signed_up");
    const lists = await fetch("/api/data/sign_ups");
    const me = await fetch("/__slice/me");
    return [lists.status, me.status];
  }, `${app.kit}/kit.js`);
  // And an outsider who asks anyway is refused, as the launcher refuses them.
  expect(nobody).toEqual([401, 401]);
  expect(asked.slice(before)).toEqual(["GET /api/data/sign_ups", "GET /__slice/me"]);

  // Where there is no open screen the page says so, with no link into the app.
  await page.goto(`${ORIGIN}/open`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("There is no page here.");
  await expect(page.locator(".slice-open-foot")).toHaveText(FOOT);
  await expect(page.getByRole("link")).toHaveCount(0);
  await accessible(page);

  // Everything else at the app still leads to the sign-in.
  await page.goto(`${ORIGIN}/`);
  await expect(page).toHaveTitle("Sign in to Slice OS");

  // The only things the browser noted are the refusals this test asked for.
  expect(problems).toEqual([
    "Failed to load resource: the server responded with a status of 429 (Too Many Requests)",
    "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
    "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
  ]);
});

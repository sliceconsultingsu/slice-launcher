import { deflateSync } from "node:zlib";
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

// An app's owners on its card, and one person's profile, with invented people: a Slice admin,
// Morgan (who owns the example app) and Olive (an ordinary member it is shared with).
// Morgan chooses a picture of her own; Olive has none.

/** A drawn picture, wider than it is tall, as a PNG file. Nothing here is a real person's. */
function drawing(width = 400, height = 300): Buffer {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x - width / 2;
      const head = dx * dx + (y - height * 0.4) ** 2 < (height * 0.18) ** 2;
      const shoulders = (dx / (height * 0.36)) ** 2 + ((y - height) / (height * 0.36)) ** 2 < 1;
      const [r, g, b] = head || shoulders ? [0xf3, 0xd9, 0xb1] : [0x2f, 0x5d, 0x62];
      rows.set([r, g, b], y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    const sizes = Buffer.alloc(8);
    sizes.writeUInt32BE(data.length, 0);
    sizes.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 4);
    return Buffer.concat([sizes.subarray(0, 4), body, sizes.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits a channel, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const drawn = (image: Locator) =>
  image.evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0));
/** A stored picture's address. */
const STORED = /^\/api\/photos\/[0-9a-f]{32}$/;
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
      about: "I study finance and like messy data.",
      linkedin: "linkedin.com/in/synthetic-example",
      experience: [
        {
          title: "Summer analyst",
          employer: "Northwind Bank",
          kind: "Internship",
          startMonth: "2025-06",
          endMonth: "2025-08",
          city: "New York",
          summary: "Built a pricing model for a client pitch.",
        },
      ],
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
      id: "example",
      visibility: "private",
      managers: [morganId],
      people: [{ memberId: oliveId, powers: [] }],
    });

    // Morgan chooses a picture on My profile. It is cut to a square, kept by Slice OS, and
    // shown under her name and in the header at once.
    await morgan.page.setViewportSize({ width: 1280, height: 720 });
    await morgan.page.goto("/account#profile");
    const mine = morgan.page.locator(".profile-summary");
    await expect(mine.locator(".profile-avatar")).toHaveText("ME");
    await expect(mine.getByRole("button", { name: "Remove" })).toHaveCount(0);
    await accessible(morgan.page);
    const chooser = morgan.page.waitForEvent("filechooser");
    await mine.getByRole("button", { name: "Add a picture" }).click();
    await (await chooser).setFiles({ name: "me.png", mimeType: "image/png", buffer: drawing() });
    await expect(mine.getByRole("status")).toHaveText("Your picture is changed.");
    const own = mine.locator(".profile-avatar img");
    await expect(own).toHaveAttribute("src", STORED);
    await expect.poll(() => drawn(own)).toBe(256);
    expect(await own.evaluate((img: HTMLImageElement) => img.naturalHeight)).toBe(256);
    await expect(mine.getByRole("button", { name: "Change picture" })).toBeVisible();
    await expect(mine.getByRole("button", { name: "Remove" })).toBeVisible();
    const stored = (await own.getAttribute("src"))!;
    // It is answered as a small JPEG that a browser may keep, and never as a page.
    const answered = await morgan.context.request.get(stored);
    expect(answered.headers()["content-type"]).toBe("image/jpeg");
    expect(answered.headers()["cache-control"]).toBe("private, max-age=31536000, immutable");
    expect(answered.headers()["content-security-policy"]).toBe("sandbox; default-src 'none'");
    expect((await answered.body()).length).toBeLessThan(60_000);
    await accessible(morgan.page);
    await morgan.page.screenshot({
      path: test.info().outputPath("my-profile-picture-desktop.png"),
    });
    await morgan.page.setViewportSize({ width: 390, height: 844 });
    expect(await sideways(morgan.page)).toBe(0);
    await morgan.page.screenshot({
      path: test.info().outputPath("my-profile-picture-mobile.png"),
      fullPage: true,
    });
    await morgan.page.setViewportSize({ width: 1280, height: 720 });
    // Beside her name in the header of the other pages, too.
    const home = await morgan.context.newPage();
    await home.goto("/");
    await expect.poll(() => drawn(home.locator(".account-nav .account-avatar img"))).toBe(256);
    await home.close();
    // A file that is not a picture is refused in words, and her picture stays.
    const again = morgan.page.waitForEvent("filechooser");
    await mine.getByRole("button", { name: "Change picture" }).click();
    await (
      await again
    ).setFiles({
      name: "notes.png",
      mimeType: "image/png",
      buffer: Buffer.from("not a picture"),
    });
    await expect(mine.getByRole("status")).toHaveText(
      "That file could not be read as a picture. Choose a JPEG, PNG or WebP.",
    );
    await expect(own).toHaveAttribute("src", stored);

    // On the card: Morgan's picture in the lower right corner, with nothing else said until it is
    // pointed at or focused.
    await olive.page.setViewportSize({ width: 1280, height: 720 });
    await olive.page.goto("/");
    const card = olive.page.locator(".app-card", { hasText: "Example app" });
    const owners = card.getByRole("list", { name: "Owners of Example app" });
    const icon = owners.getByRole("link");
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveAttribute("href", `/people/${morganId}`);
    // Read out as who she is, her role, what she is on the app, and where the link goes.
    await expect(icon).toHaveAccessibleName(
      /^Morgan Example ?\. Project manager ?\. Owner ?\. View profile$/,
    );
    // Her picture fills the icon and is not read out.
    const picture = card.locator(".owner-avatar img");
    await expect(picture).toHaveAttribute("src", stored);
    await expect.poll(() => drawn(picture)).toBe(256);
    expect(Math.round((await picture.boundingBox())!.width)).toBe(30);
    await expect(card.locator(".owner-avatar")).not.toContainText("M");
    const note = card.locator(".owner-note");
    const noteBox = () => note.boundingBox().then((box) => box!);
    expect((await noteBox()).width).toBeLessThan(2);
    const within = (await card.boundingBox())!;
    const avatar = (await card.locator(".owner-avatar").boundingBox())!;
    expect(Math.round(avatar.width)).toBe(32);
    // It sits in the card's lower right corner, inside the card's padding. A card has no outline.
    expect(within.x + within.width - (avatar.x + avatar.width)).toBeCloseTo(20, 0);
    expect(within.y + within.height - (avatar.y + avatar.height)).toBeCloseTo(20, 0);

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
    await expect(card.getByRole("link", { name: "Example app" })).toHaveAttribute(
      "href",
      "/apps/example",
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

    // The icon opens Morgan's profile: her name, role and the app, and what she said about
    // herself, without her phone number or her email address.
    await icon.click();
    await expect(olive.page).toHaveURL(new RegExp(`/people/${morganId}$`));
    await expect(olive.page.getByRole("heading", { level: 1 })).toHaveText("Morgan Example");
    await expect(olive.page.getByRole("link", { name: "Slice OS home" })).toBeVisible();
    const main = olive.page.getByRole("main");
    // Her picture is on her profile, larger.
    const portrait = main.locator(".profile-avatar img");
    await expect(portrait).toHaveAttribute("src", stored);
    await expect.poll(() => drawn(portrait)).toBe(256);
    // Olive has no picture, so the link to her own account keeps her letter.
    await expect(olive.page.locator(".account-nav .account-avatar")).toHaveText("OE");
    await expect(main.getByText("Project manager", { exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: "Example app" })).toHaveAttribute(
      "href",
      "/apps/example",
    );
    await expect(main.getByRole("heading", { name: "About", exact: true })).toBeVisible();
    await expect(main.getByText("I study finance and like messy data.")).toBeVisible();
    await expect(main.getByRole("heading", { name: "Summer analyst" })).toBeVisible();
    await expect(main.getByText("Jun 2025 to Aug 2025 · New York")).toBeVisible();
    await expect(main.getByText("Finance, Syracuse University")).toBeVisible();
    await expect(main.locator(".chip-list li")).toHaveText(["Excel"]);
    await expect(
      main.getByRole("link", { name: "linkedin.com/in/synthetic-example" }),
    ).toHaveAttribute("href", "https://www.linkedin.com/in/synthetic-example");
    await expect(main.getByText("Phone numbers and email addresses are not shown.")).toBeVisible();
    await expect(main).not.toContainText("555");
    await expect(main).not.toContainText("@");
    // The cards are for reading here: nothing opens one for changing.
    await expect(main.locator(".round-button")).toHaveCount(0);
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
    // Nor does what she is answered about Morgan herself, which is where the cards came from.
    const told = await olive.context.request.get(`/api/membership?person=${morganId}`);
    expect(await told.json()).toMatchObject({ id: morganId, whole: false });
    expect(await told.text()).not.toContain("555-0142");
    expect(await told.text()).not.toContain("@");
    // Someone she was told nothing about is answered as nobody.
    expect((await olive.context.request.get("/api/membership?person=not-a-member")).status()).toBe(
      404,
    );

    // Her own profile says it is hers, shows all of it, and leads to where she changes it.
    await olive.page.goto(`/people/${oliveId}`);
    await expect(olive.page.getByRole("heading", { level: 1 })).toHaveText("Olive Example");
    await expect(main.getByText("olive@example.test")).toBeVisible();
    await expect(main.getByRole("heading", { name: "How to reach" })).toBeVisible();
    await main.getByRole("link", { name: "Edit profile" }).click();
    await expect(olive.page).toHaveURL(/\/account#profile$/);
    await expect(
      olive.page.getByRole("heading", { name: "Olive Example", level: 2 }),
    ).toBeVisible();
    await expect(olive.page.getByRole("button", { name: "Edit about" })).toBeVisible();
    // The member directory opens a person's profile too, and shows the pictures there are.
    await olive.page.goto("/organization#members");
    const row = olive.page.getByRole("link", { name: /Morgan Example/ });
    await expect.poll(() => drawn(row.locator(".member-avatar img"))).toBe(256);
    await expect(
      olive.page.getByRole("link", { name: /Olive Example/ }).locator(".member-avatar"),
    ).toHaveText("OE");
    await row.click();
    await expect(olive.page).toHaveURL(new RegExp(`/people/${morganId}$`));

    // An address that is nobody she can see says who can be seen, and nothing else.
    await olive.page.goto("/people/not-a-member");
    await expect(olive.page.getByRole("heading", { level: 1 })).toHaveText("Profile not available");
    await accessible(olive.page);

    // A Slice admin sees what Morgan said about herself, and reaches her profile from the
    // member's settings and from the app's page.
    // An address from when the directory was a tab of the account leads to where it is now.
    await admin.page.goto("/account#members");
    await expect(admin.page).toHaveURL(/\/organization#members$/);
    await admin.page.getByRole("button", { name: /Morgan Example/ }).click();
    await admin.page.getByRole("link", { name: "View profile" }).click();
    await expect(admin.page).toHaveURL(new RegExp(`/people/${morganId}$`));
    const adminMain = admin.page.getByRole("main");
    await expect(adminMain.getByText("+1 (315) 555-0142")).toBeVisible();
    await expect(adminMain.getByText("morgan@example.test")).toBeVisible();
    await expect(
      adminMain.getByText("You are shown the phone number because you are a Slice admin."),
    ).toBeVisible();
    await accessible(admin.page);
    await admin.page.screenshot({
      path: test.info().outputPath("profile-admin-desktop.png"),
      fullPage: true,
    });
    await admin.page.goto("/about/example");
    await admin.page
      .locator(".about-summary")
      .getByRole("link", { name: "Morgan Example" })
      .click();
    await expect(admin.page).toHaveURL(new RegExp(`/people/${morganId}$`));

    // A picture that does not load leaves the person's letter, on the card and on the profile.
    const offline = await signIn(browser, "olive@example.test");
    await offline.context.route("**/api/photos/*", (route) => route.abort());
    await offline.page.goto("/");
    const letter = offline.page
      .locator(".app-card", { hasText: "Example app" })
      .locator(".owner-avatar");
    await expect(letter).toHaveText("ME");
    await expect(letter.locator("img")).toHaveCount(0);
    await offline.page.goto(`/people/${morganId}`);
    await expect(offline.page.locator(".profile-avatar")).toHaveText("ME");
    await accessible(offline.page);
    await offline.context.close();

    // Morgan takes her picture off: her letter is back for her and for Olive, and the picture is
    // gone from where it was answered.
    await mine.getByRole("button", { name: "Remove" }).click();
    await expect(mine.getByRole("status")).toHaveText("Your picture is removed.");
    await expect(mine.locator(".profile-avatar")).toHaveText("ME");
    expect((await morgan.context.request.get(stored)).status()).toBe(404);
    await olive.page.goto("/");
    await expect(
      olive.page.locator(".app-card", { hasText: "Example app" }).locator(".owner-avatar"),
    ).toHaveText("ME");

    // A picture is answered only to someone signed in.
    const visitor = await browser.newContext();
    expect((await visitor.request.get(stored)).status()).toBe(401);
    // Signed out, the page offers sign-in and names nobody.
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

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { identityToken } from "./identity";

// Runs after membership.spec.ts, like the settings specs: that test onboards the owner for the
// first time. Files run in name order.
//
// Skills (docs/skills.md), end to end, with invented people: an owner, Devi (who makes a skill)
// and Omar (who is shared on it). The harness stands in for Devi's AI publishing to it. The skill
// and its pictures are made up for this test.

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
/** Opens one of the tabs beside the launcher's apps, and answers the tiles under it. */
async function tab(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Which apps to show" })
    .getByRole("button", { name })
    .click();
  return page.getByRole("region", { name, exact: true });
}
/** The plus button, then one of the two things it offers. */
async function startNew(page: Page, kind: "app" | "skill") {
  await page.getByRole("button", { name: "Create a New App", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^New ${kind}\\b`) }).click();
}

// A drawn stand-in for a slide: a frame, a title bar and a few blocks.
const slide = (title: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#fffefb"/><rect x="0.5" y="0.5" width="319" height="199" fill="none" stroke="#292c30"/><text x="20" y="36" font-family="sans-serif" font-size="14" font-weight="700" fill="#292c30">${title}</text><rect x="20" y="46" width="60" height="3" fill="#a4461c"/>${body}</svg>`;
const bars = [60, 95, 130, 75]
  .map(
    (height, n) =>
      `<rect x="${40 + n * 62}" y="${170 - height}" width="40" height="${height}" fill="${n === 2 ? "#a4461c" : "#d9d6cf"}"/>`,
  )
  .join("");
const lines = (x: number) =>
  [70, 90, 110, 130]
    .map((y) => `<rect x="${x}" y="${y}" width="120" height="8" rx="2" fill="#d9d6cf"/>`)
    .join("");

const SKILL = `---
name: Slide basics
description: Build a clear deck, one message a slide.
---

# How to build a deck

1. Write the storyline first: one sentence a slide, read top to bottom.
2. Turn each sentence into a slide title. The title is the message.
3. Use the layouts under **Media**. Check every chart against the chart rules.

Ask the person who the deck is for before you start.
`;
const files = [
  { path: "SKILL.md", text: SKILL },
  {
    path: "references/storyline.md",
    text: "# Storyline\n\nA deck is an argument. Each slide makes one point, and the titles alone tell the story.",
  },
  {
    path: "references/chart-rules.md",
    text: "# Chart rules\n\n- One message a chart, said in its title.\n- Label the bars, not a legend.\n- Highlight one thing.",
  },
  {
    path: "examples/recommendation-deck.md",
    text: "# A recommendation deck\n\n1. We should open a second site.\n2. Demand has outgrown the first.\n3. The second site pays back in two years.",
  },
  {
    path: "media/title-slide.svg",
    text: slide(
      "Open a second site",
      `<rect x="20" y="90" width="180" height="8" rx="2" fill="#d9d6cf"/>`,
    ),
  },
  { path: "media/two-columns.svg", text: slide("Two options", lines(20) + lines(180)) },
  { path: "media/chart-slide.svg", text: slide("Demand outgrew the first site", bars) },
];

test("a member makes a skill with their AI, changes it by hand, and a colleague adds it to theirs", async ({
  browser,
}) => {
  // One long walk through a skill's whole life, with accessibility checks along the way.
  test.setTimeout(120_000);
  const owner = await signIn(browser, "owner@example.test");
  const devi = await signIn(browser, "devi@example.test");
  const omar = await signIn(browser, "omar@example.test");
  try {
    await send(owner.context, { type: "join" });
    const deviId = await member(owner.context, devi.context, "Devi Example");
    const omarId = await member(owner.context, omar.context, "Omar Example");
    const page = devi.page;

    // The plus button asks which kind. A new skill opens empty, with one line for her AI.
    await page.goto("/");
    await startNew(page, "skill");
    await page.waitForURL(/\/skills\/s-[a-z0-9]{6}$/);
    const id = new URL(page.url()).pathname.split("/").at(-1)!;
    await expect(page.getByRole("heading", { name: "Untitled Skill 1" })).toBeVisible();
    await expect(page.getByText("Not built yet")).toBeVisible();
    await expect(page.getByLabel("Message for your AI")).toHaveValue(
      `Build my Slice skill. Skill ID: ${id}. Read slice_skill_guide first and follow it.`,
    );
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("skill-blank-desktop.png") });

    // Pressing plus again opens the same empty skill, and it is under Skills on her own tab.
    await page.goto("/");
    await startNew(page, "skill");
    await page.waitForURL(new RegExp(`/skills/${id}$`));
    await page.goto("/");
    await page.getByRole("button", { name: "Create a New App", exact: true }).click();
    await expect(page.getByText("Instructions and material for an AI.")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("launcher-new-menu-desktop.png") });
    await page.keyboard.press("Escape");
    await expect(page.getByText("Instructions and material for an AI.")).toHaveCount(0);
    const mine = (await tab(page, "Your apps")).getByRole("region", { name: "Skills" });
    await expect(mine.getByRole("link", { name: "Untitled Skill 1", exact: true })).toHaveAttribute(
      "href",
      `/skills/${id}`,
    );
    await expect(mine.getByText("Not built yet")).toBeVisible();
    // There is no tab for skills: each tab lists its skills under its apps.
    await expect(
      page.getByRole("navigation", { name: "Which apps to show" }).getByRole("button"),
    ).toHaveCount(4);
    const all = await tab(page, "All apps");
    await expect(
      all.getByRole("region", { name: "Skills" }).getByRole("link", { name: "Untitled Skill 1" }),
    ).toBeVisible();
    await expect((await tab(page, "Shared with you")).getByText("Untitled Skill 1")).toHaveCount(0);

    // Her AI publishes a first version as a preview. The page shows it, organized.
    const published = await devi.context.request.post("/__e2e/skill", {
      headers: { origin: origin() },
      data: { id, preview: true, files },
    });
    expect(published.status(), await published.text()).toBe(200);
    await page.goto(`/skills/${id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Slide basics" })).toBeVisible();
    await expect(page.getByText("Preview, version 1")).toBeVisible();
    const list = page.getByRole("navigation", { name: "What this skill holds" });
    for (const group of ["Start here", "References", "Examples", "Media"])
      await expect(list.getByRole("heading", { name: new RegExp(`^${group}`) })).toBeVisible();
    await expect(page.getByText("Write the storyline first")).toBeVisible();
    const pictures = page.locator(".skill-media img");
    await expect(pictures).toHaveCount(3);
    for (const picture of await pictures.all())
      await expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);

    // A reference opens beside the list, and its owner can change it in place.
    await list.getByRole("button", { name: "Storyline" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Storyline" })).toBeVisible();
    await expect(page.getByText("A deck is an argument.")).toBeVisible();
    await page.getByRole("button", { name: "Edit" }).click();
    await page
      .getByRole("textbox", { name: "Storyline" })
      .fill("# Storyline\n\nA deck is an argument, and the titles alone must tell it.");
    await page.getByRole("button", { name: "Save as preview" }).click();
    // By its words: the file's own "Loading…" line is a status too while the page catches up.
    await expect(page.getByText(/Saved as version 2/)).toBeVisible();
    await expect(page.getByText("Preview, version 2")).toBeVisible();
    await expect(page.getByText("the titles alone must tell it")).toBeVisible();

    // Make it live, then share it with Omar.
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByText("Live, version 2")).toBeVisible();
    await expect(page.getByRole("button", { name: "Make it live" })).toHaveCount(0);

    // She adds files from her computer: a picture, a document, and one a skill cannot hold.
    await page.getByLabel("Add files").setInputFiles([
      {
        name: "Cover Slide.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from(slide("Second site: the case", lines(20))),
      },
      {
        name: "Deck template.pptx",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: Buffer.from("PK a made-up deck, not a real file"),
      },
      { name: "archive.zip", mimeType: "application/zip", buffer: Buffer.from("PK") },
    ]);
    await expect(page.getByRole("heading", { level: 2, name: "Add files" })).toBeVisible();
    await expect(page.getByText("media/Cover-Slide.svg")).toBeVisible();
    await expect(page.getByText("media/Deck-template.pptx")).toBeVisible();
    await expect(page.getByText("Left out: A skill cannot hold this kind of file.")).toBeVisible();
    await accessible(page);
    await page.screenshot({
      path: test.info().outputPath("skill-add-files-desktop.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Add 2 files as a preview" }).click();
    await expect(page.getByText(/Added as version 3/)).toBeVisible();
    await list.getByRole("button", { name: "Browse all media" }).click();
    await expect(page.getByText("4 pictures and 1 document")).toBeVisible();
    await expect(page.locator(".skill-media li")).toHaveCount(5);
    await expect(page.locator(".skill-media img")).toHaveCount(4);
    // A document is a tile to download, never shown.
    await page.getByRole("button", { name: /Deck template/ }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Deck template" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      /path=media%2FDeck-template\.pptx/,
    );
    // She removes it again, which asks first, then puts what is left live.
    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText(/Removed\. Saved as version 4/)).toBeVisible();
    await expect(page.locator(".skill-media li")).toHaveCount(4);
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByText("Live, version 4")).toBeVisible();

    await list.getByRole("button", { name: "Instructions" }).click();
    await accessible(page);
    await page.screenshot({
      path: test.info().outputPath("skill-page-owner-desktop.png"),
      fullPage: true,
    });
    await send(devi.context, {
      type: "app.update",
      id,
      visibility: "private",
      managers: [deviId],
      editors: [],
      people: [{ memberId: omarId, powers: [] }],
    });

    // Omar finds it under Skills among what is shared with him, opens it and adds it to his AI.
    await omar.page.goto("/");
    const shared = (await tab(omar.page, "Shared with you")).getByRole("region", {
      name: "Skills",
    });
    await expect(shared.getByRole("link", { name: "Slide basics", exact: true })).toHaveAttribute(
      "href",
      `/skills/${id}`,
    );
    // Its card shows who owns it, as an app's does, and that leads to her profile.
    await expect(
      shared.getByRole("list", { name: "Owners of Slide basics" }).getByRole("link"),
    ).toHaveAttribute("href", `/people/${deviId}`);
    await accessible(omar.page);
    await omar.page.screenshot({
      path: test.info().outputPath("launcher-skills-section-desktop.png"),
      fullPage: true,
    });
    await shared.getByRole("link", { name: "Slide basics", exact: true }).click();
    await omar.page.waitForURL(new RegExp(`/skills/${id}$`));
    await expect(omar.page.getByText("Live, version 4")).toBeVisible();
    // He reads it; he cannot change it, add to it, see its history or share it.
    await expect(omar.page.getByText("Add files")).toHaveCount(0);
    for (const name of ["Edit", "History", "Share", "Make it live", "Remove"])
      await expect(omar.page.getByRole("button", { name, exact: true })).toHaveCount(0);
    await expect(omar.page.locator(".skill-media img")).toHaveCount(4);
    // The skill's own page says who owns it too, and her profile lists the skill.
    const owners = omar.page.getByRole("list", { name: "Owners of Slide basics" });
    await expect(owners.getByRole("link")).toHaveAttribute("href", `/people/${deviId}`);
    await owners.getByRole("link").focus();
    await expect(owners.getByText("Devi Example")).toBeInViewport({ ratio: 1 });
    await expect(owners.getByText("Owner, started this skill")).toBeVisible();
    await owners.getByRole("link").blur();
    await accessible(omar.page);
    await omar.page.screenshot({
      path: test.info().outputPath("skill-page-desktop.png"),
      fullPage: true,
    });
    await omar.page.goto(`/people/${deviId}`);
    await expect(
      omar.page
        .getByRole("region", { name: "Skills", exact: true })
        .getByRole("link", { name: "Slide basics", exact: true }),
    ).toHaveAttribute("href", `/skills/${id}`);
    await accessible(omar.page);
    await omar.page.screenshot({
      path: test.info().outputPath("profile-skills-desktop.png"),
      fullPage: true,
    });
    await omar.page.goto(`/skills/${id}`);
    await omar.page.getByRole("button", { name: "Add to your AI" }).click();
    await expect(omar.page.getByText(/Your AI can read this skill now/)).toBeVisible();
    await omar.page.reload();
    await expect(omar.page.getByText("Added to your AI")).toBeVisible();
    await expect(omar.page.getByRole("button", { name: "Remove" })).toBeVisible();

    // One picture opens at full size; Browse all media shows them alone.
    await omar.page.getByRole("button", { name: "Chart slide" }).click();
    await expect(omar.page.getByRole("heading", { level: 2, name: "Chart slide" })).toBeVisible();
    await expect(omar.page.locator(".skill-picture img")).toHaveCount(1);
    await omar.page.getByRole("button", { name: "Browse all media" }).click();
    await expect(omar.page.locator(".skill-media img")).toHaveCount(4);

    // The copy to take away is a zip, and each file is answered so that it cannot run.
    const zip = await omar.context.request.get(`/api/skills/${id}/download`);
    expect(zip.status()).toBe(200);
    expect(zip.headers()["content-type"]).toBe("application/zip");
    expect((await zip.body()).subarray(0, 2).toString()).toBe("PK");
    const svg = await omar.context.request.get(
      `/api/skills/${id}/file?path=${encodeURIComponent("media/chart-slide.svg")}`,
    );
    expect(svg.headers()["content-security-policy"]).toBe("sandbox; default-src 'none'");

    // On a phone the list is one row across the top and nothing spills sideways.
    await omar.page.setViewportSize({ width: 390, height: 844 });
    await omar.page.getByRole("button", { name: "Instructions" }).click();
    await expect(omar.page.getByText("Write the storyline first")).toBeVisible();
    expect(
      await omar.page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await accessible(omar.page);
    await omar.page.screenshot({
      path: test.info().outputPath("skill-page-mobile.png"),
      fullPage: true,
    });

    // Removing him from the skill takes it off Slice OS for him and closes its page to him.
    await send(devi.context, {
      type: "app.update",
      id,
      visibility: "private",
      managers: [deviId],
      editors: [],
      people: [],
    });
    await omar.page.setViewportSize({ width: 1280, height: 720 });
    await omar.page.goto(`/skills/${id}`);
    await expect(omar.page.getByText("There is no skill here that you can open.")).toBeVisible();
    await omar.page.goto("/");
    // He has nothing left to open, so Slice OS says so and shows no tabs.
    await expect(omar.page.getByText("No apps have been shared with you yet.")).toBeVisible();
    await expect(omar.page.getByText("Slide basics")).toHaveCount(0);
  } finally {
    await Promise.all([owner, devi, omar].map(({ context }) => context.close()));
  }
});

test("a skill is started from files on a computer, with no AI involved", async ({ browser }) => {
  const owner = await signIn(browser, "owner@example.test");
  try {
    await send(owner.context, { type: "join" });
    const { page } = owner;
    await page.goto("/");
    await startNew(page, "skill");
    await page.waitForURL(/\/skills\/s-[a-z0-9]{6}$/);
    await expect(page.getByRole("heading", { name: "Or build it by hand" })).toBeVisible();
    // A picture alone is not a skill: it needs its instructions.
    const picture = {
      name: "Title Slide.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(slide("A made-up title", lines(20))),
    };
    await page.getByLabel("Add files").setInputFiles([picture]);
    await expect(page.getByText(/A skill starts with a SKILL\.md/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Add 1 file as a preview" })).toBeDisabled();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page
      .getByLabel("Add files")
      .setInputFiles([
        picture,
        { name: "skill.md", mimeType: "text/markdown", buffer: Buffer.from(SKILL) },
      ]);
    await expect(page.getByText("Saved as SKILL.md.")).toBeVisible();
    await accessible(page);
    await page.getByRole("button", { name: "Add 2 files as a preview" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Slide basics" })).toBeVisible();
    await expect(page.getByText("Preview, version 1")).toBeVisible();
    await expect(page.locator(".skill-media img")).toHaveCount(1);
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByText("Live, version 1")).toBeVisible();
  } finally {
    await owner.context.close();
  }
});

test("a skill is written by hand on its page, with no AI and no files", async ({ browser }) => {
  const owner = await signIn(browser, "owner@example.test");
  try {
    await send(owner.context, { type: "join" });
    const { page } = owner;
    await page.goto("/");
    await startNew(page, "skill");
    await page.waitForURL(/\/skills\/s-[a-z0-9]{6}$/);
    // The empty skill offers the message for an AI and, beside it, building it by hand.
    await expect(page.getByRole("heading", { name: "Build it with your AI" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Or build it by hand" })).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("skill-blank-desktop.png") });
    await page.getByRole("button", { name: "Write the instructions" }).click();
    // It starts from a SKILL.md with its front matter laid out, to write under.
    const writing = page.getByLabel("The instructions", { exact: true });
    await expect(writing).toHaveValue(/^---\nname: .+\ndescription: .+\n---\n/);
    await writing.fill(
      "---\nname: Meeting notes\ndescription: Turn rough notes into a clear summary.\n---\n\n# Meeting notes\n\nList decisions first, then who does what.\n",
    );
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("skill-writing-desktop.png") });
    await page.getByRole("button", { name: "Save as preview" }).click();
    // The skill is now called what its instructions call it.
    await expect(page.locator(".build-bar-title h1")).toHaveText("Meeting notes");
    await expect(page.getByText("Preview, version 1")).toBeVisible();
    await expect(page.getByText("List decisions first, then who does what.")).toBeVisible();
    // A second file is started the same way, and goes in the group chosen for it.
    await page.getByRole("button", { name: "New file" }).click();
    await expect(page.getByRole("button", { name: "Save as preview" })).toBeDisabled();
    await page.getByLabel("Name", { exact: true }).fill("house style.md");
    await page.getByLabel("The text of the new file").fill("- Short sentences.\n- No jargon.\n");
    await expect(page.getByText("Saved as references/house-style.md.")).toBeVisible();
    await page.getByLabel("Group").selectOption("examples");
    await expect(page.getByText("Saved as examples/house-style.md.")).toBeVisible();
    await accessible(page);
    await page.getByRole("button", { name: "Save as preview" }).click();
    await expect(page.getByText("Preview, version 2")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "House style" })).toBeVisible();
    await expect(page.getByText("No jargon.")).toBeVisible();
    await page.getByRole("button", { name: "Make it live" }).click();
    await expect(page.getByText("Live, version 2")).toBeVisible();
  } finally {
    await owner.context.close();
  }
});

test("skills are filed in folders, and the launcher opens one folder at a time", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await signIn(browser, "owner@example.test");
  const devi = await signIn(browser, "devi@example.test");
  try {
    await send(owner.context, { type: "join" });
    const make = (id: string, name: string, description: string, folder?: string) =>
      send(owner.context, {
        type: "memberapp.create",
        id,
        name,
        description,
        kind: "skill",
        ...(folder ? { folder } : {}),
      });
    await make(
      "market-sizing-notes",
      "Market sizing",
      "Size a market top down and bottom up.",
      "strategy",
    );
    await make("five-forces-check", "Five forces", "Read an industry's five forces.", "strategy");
    await make("slice-deck-style", "Slice deck style", "How a Slice deck is laid out.", "slice");
    await make("loose-notes", "Loose notes", "Notes that belong nowhere yet.");

    // Slice's own folder is a Slice admin's to fill.
    const current = await (await devi.context.request.get("/api/membership")).json();
    const refused = await devi.context.request.post("/api/membership", {
      headers: { origin: origin() },
      data: {
        revision: current.revision,
        command: {
          type: "memberapp.create",
          id: "not-slices-own",
          name: "Not Slice's own",
          description: "A member's try at the Slice folder.",
          kind: "skill",
          folder: "slice",
        },
      },
    });
    expect(refused.status()).toBe(403);

    // The launcher shows a tile for each folder with a skill, Slice's first, the unfiled last.
    const { page } = owner;
    await page.goto("/");
    const skills = (await tab(page, "All apps")).getByRole("region", { name: /Skills/ });
    const folders = skills.locator(".folder-card h3");
    await expect(folders.first()).toHaveText("Slice");
    await expect(folders.last()).toHaveText("Other");
    const strategy = skills.locator(".folder-card", { hasText: "Strategy" });
    await expect(strategy).toContainText("2 skills");
    await expect(skills.getByRole("link", { name: "Market sizing" })).toHaveCount(0);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("skill-folders-desktop.png") });

    // Opening one lists its skills, and the address says which, so Back closes it.
    await strategy.getByRole("link", { name: "Strategy" }).click();
    await expect(page).toHaveURL(/\?folder=strategy$/);
    await expect(skills.getByRole("link", { name: "Market sizing" })).toBeVisible();
    await expect(skills.getByRole("link", { name: "Five forces" })).toBeVisible();
    await expect(skills.getByRole("link", { name: "Slice deck style" })).toHaveCount(0);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("skill-folder-open-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: test.info().outputPath("skill-folder-open-mobile.png") });
    await page.goBack();
    await expect(folders.first()).toHaveText("Slice");
    await page.screenshot({ path: test.info().outputPath("skill-folders-mobile.png") });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goForward();
    await skills.getByRole("link", { name: "All folders" }).click();
    await expect(page).not.toHaveURL(/folder=/);
    await expect(folders.first()).toHaveText("Slice");

    // A search lists skills among the rest, and each card names its folder.
    await page.getByPlaceholder("Search apps").fill("five forces");
    await expect(page.getByText("In the folder Strategy")).toBeAttached();
    await page.getByPlaceholder("Search apps").fill("");

    // A skill's page leads back to its folder, and its owner moves it under Settings.
    await page.goto("/skills/market-sizing-notes");
    await expect(page.getByRole("link", { name: "Applications" })).toHaveAttribute(
      "href",
      "/?folder=strategy",
    );
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings for Market sizing" });
    await settings.getByRole("combobox", { name: "Folder" }).selectOption({ label: "Finance" });
    await accessible(page);
    await settings.getByRole("button", { name: "Save changes" }).click();
    await page.goto("/?folder=finance");
    await expect(skills.getByRole("link", { name: "Market sizing" })).toBeVisible();
  } finally {
    await owner.context.close();
    await devi.context.close();
  }
});

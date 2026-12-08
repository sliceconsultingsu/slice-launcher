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
  // One long journey: about 26 seconds on a fast CI runner, so a slower one passed 30.
  test.slow();
  const { context: memberContext, page: member } = await signedPage(browser, "member@example.test");
  const { context: ownerContext, page: owner } = await signedPage(browser, "owner@example.test");
  try {
    await expect(member.getByRole("heading", { name: "Create your member profile" })).toBeVisible();
    await accessible(member);
    await member.getByRole("button", { name: "Continue", exact: true }).click();
    // The account is about the person: an overview, which says what is missing, and their
    // profile, each a screen of its own. The firm's screens are on Organization and Platform, reached from
    // the side bar by whoever is shown them, which someone not yet approved is not.
    const tabs = (page: Page) =>
      page
        .getByRole("navigation", { name: /^(Organization|Platform) sections$/ })
        .getByRole("button");
    const place = (page: Page, name: "Organization" | "Platform") =>
      page.getByRole("navigation", { name: "Slice OS" }).getByRole("link", { name, exact: true });
    await expect(tabs(member)).toHaveCount(0);
    // The overview opens with who they are and what is left to add; the profile is not repeated.
    await expect(member.getByText("0 of 5 parts of your profile are filled in.")).toBeVisible();
    await expect(member.getByRole("heading", { name: "About you" })).toHaveCount(0);
    const mine = (page: Page) =>
      page.getByRole("navigation", { name: "Account sections" }).getByRole("button");
    await expect(mine(member)).toHaveText(["Overview", "Profile"]);
    await expect(mine(member).first()).toHaveAttribute("aria-current", "page");
    // The overview is a screen of its own: the profile's cards are not under it.
    await expect(member.getByRole("button", { name: "Add about" })).toHaveCount(0);
    await expect(place(member, "Organization")).toHaveCount(0);
    await expect(place(member, "Platform")).toHaveCount(0);
    // Their own use of apps is there too, with nothing counted yet.
    await expect(member.getByRole("heading", { name: "Your app use" })).toBeVisible();
    await expect(member.getByText("Nothing in the last 30 days.")).toBeVisible();
    await expect(
      member.getByText("The owners and editors of an app, and Slice's admins, see your use"),
    ).toBeVisible();
    await member.getByRole("link", { name: "Finish your profile" }).click();
    await expect(member).toHaveURL(/\/account#profile$/);
    await expect(mine(member).last()).toHaveAttribute("aria-current", "page");
    await expect(member.getByRole("heading", { name: "Your app use" })).toHaveCount(0);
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
    // The profile is a card for each part, and each is changed in a pop-up of its own.
    const popUp = member.getByRole("dialog");
    const saved = async () => {
      await popUp.getByRole("button", { name: "Save", exact: true }).click();
      await expect(popUp).toHaveCount(0);
      await expect(member.getByRole("status")).toHaveText("Profile saved.");
    };
    await member.getByRole("button", { name: "Edit name and role" }).click();
    await expect(popUp.getByRole("heading", { name: "Name and role" })).toBeVisible();
    await popUp.getByLabel("Name", { exact: true }).fill("Synthetic Member");
    await popUp.getByLabel("Role", { exact: true }).fill("Consultant");
    await popUp.getByLabel("Semester you joined the firm").selectOption({ index: 1 });
    await saved();
    // Focus is back on the button that opened the pop-up.
    await expect(member.getByRole("button", { name: "Edit name and role" })).toBeFocused();
    await member.getByRole("button", { name: "Add about" }).click();
    await popUp.getByLabel("About you").fill("I study finance and like messy data.");
    await saved();
    await member.getByRole("button", { name: "Add studies" }).click();
    await popUp.getByLabel("University").fill("Syracuse University");
    await popUp.getByLabel("School", { exact: true }).fill("Whitman");
    await popUp.getByLabel("Major").fill("Finance");
    await popUp.getByRole("combobox", { name: /^Year/ }).selectOption("Junior");
    await popUp.getByLabel("Graduation semester").selectOption({ index: 5 });
    await saved();
    await member.getByRole("button", { name: "Add what you are good at" }).click();
    await popUp.getByLabel(/^What you are good at/).fill("Excel, SQL, excel");
    await saved();
    await member.getByRole("button", { name: "Edit how to reach you" }).click();
    await expect(popUp.getByLabel("Email", { exact: true })).toHaveAttribute("readonly", "");
    await popUp.getByLabel("Phone").fill("+1 (315) 555-0100");
    // Anything that is not a LinkedIn address is refused before it is sent.
    await popUp.getByLabel("LinkedIn").fill("example.test/in/synthetic-member");
    await popUp.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popUp).toBeVisible();
    await popUp.getByLabel("LinkedIn").fill("linkedin.com/in/synthetic-member/");
    await saved();
    // A job that ends before it starts is refused where it is typed; put right, it is kept.
    await member.getByRole("button", { name: "Add experience" }).click();
    await popUp.getByLabel("Title").fill("Summer analyst");
    await popUp.getByLabel("Where").fill("Northwind Bank");
    await popUp.getByLabel("Kind").selectOption("Internship");
    await popUp.getByLabel("Started, month").selectOption("June");
    await popUp.getByLabel("Started, year").selectOption("2025");
    await popUp.getByLabel("Ended, month").selectOption("May");
    await popUp.getByLabel("Ended, year").selectOption("2025");
    await popUp.getByLabel("City").fill("New York");
    await popUp.getByLabel("What you did").fill("Built a pricing model for a client pitch.");
    await popUp.getByRole("button", { name: "Save", exact: true }).click();
    await expect(popUp).toBeVisible();
    await popUp.getByLabel("Ended, month").selectOption("August");
    await saved();
    await member.getByRole("button", { name: "Add experience" }).click();
    await popUp.getByLabel("Title").fill("Research assistant");
    await popUp.getByLabel("Where").fill("Example Lab");
    await popUp.getByLabel("Kind").selectOption("Research");
    await popUp.getByLabel("Started, month").selectOption("January");
    await popUp.getByLabel("Started, year").selectOption("2026");
    await saved();
    // One too many is taken off again from its own pop-up.
    await member.getByRole("button", { name: "Add experience" }).click();
    await popUp.getByLabel("Title").fill("Barista");
    await popUp.getByLabel("Where").fill("Example Cafe");
    await popUp.getByLabel("Started, month").selectOption("March");
    await popUp.getByLabel("Started, year").selectOption("2024");
    await saved();
    await member.getByRole("button", { name: "Edit Barista at Example Cafe" }).click();
    await popUp.getByRole("button", { name: "Remove" }).click();
    await expect(popUp).toHaveCount(0);
    await expect(member.getByRole("heading", { name: "Barista" })).toHaveCount(0);
    // A reload stays on the profile, with all of it: the newest job first, each skill once.
    await member.reload();
    await expect(member.getByRole("heading", { name: "Synthetic Member" })).toBeVisible();
    await expect(member.locator(".job h3")).toHaveText(["Research assistant", "Summer analyst"]);
    await expect(member.getByText("Jun 2025 to Aug 2025 · New York")).toBeVisible();
    await expect(member.locator(".chip-list li")).toHaveText(["Excel", "SQL"]);
    await expect(
      member.getByRole("link", { name: "linkedin.com/in/synthetic-member" }),
    ).toBeVisible();
    await expect(member.getByText("5 of 5 parts filled in.")).toBeVisible();
    // A pop-up, open, at both sizes.
    await member.getByRole("button", { name: "Edit Summer analyst at Northwind Bank" }).click();
    await expect(popUp.getByLabel("Ended, month")).toHaveValue("08");
    await accessible(member);
    await member.screenshot({ path: test.info().outputPath("account-profile-job-desktop.png") });
    await member.setViewportSize({ width: 390, height: 844 });
    expect(
      await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await accessible(member);
    await member.screenshot({ path: test.info().outputPath("account-profile-job-mobile.png") });
    await member.setViewportSize({ width: 1280, height: 720 });
    await member.keyboard.press("Escape");
    await expect(popUp).toHaveCount(0);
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
    // The overview says who they are and what they did, and does not repeat the profile.
    await mine(member).filter({ hasText: "Overview" }).click();
    await expect(member).toHaveURL(/\/account$/);
    await expect(member.getByRole("heading", { name: "Synthetic Member", level: 2 })).toBeVisible();
    await expect(member.getByText("+1 (315) 555-0100")).toHaveCount(0);
    await expect(member.getByText("Still to add")).toHaveCount(0);
    // No row of numbers: their app use is one card, and what they did is listed by day.
    await expect(member.locator(".stat-tile")).toHaveCount(0);
    await expect(member.getByRole("heading", { name: "Your app use" })).toBeVisible();
    await expect(member.locator(".activity-days").getByText(/^Updated your profile/)).toBeVisible();
    await expect(member.getByRole("link", { name: "Edit profile" })).toHaveAttribute(
      "href",
      "#profile",
    );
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
    await mine(member).filter({ hasText: "Profile" }).click();
    await expect(member).toHaveURL(/\/account#profile$/);
    await expect(member.getByRole("heading", { name: "How to reach you" })).toBeVisible();
    await accessible(member);

    await owner.getByRole("button", { name: "Continue", exact: true }).click();
    // What a person's AI is connected to is no longer on their account: it is on the page about
    // connecting an AI. A link saved from before the move still leads there.
    await expect(owner.getByRole("heading", { name: "Your app use" })).toBeVisible();
    await expect(owner.getByRole("heading", { name: "AI connections" })).toHaveCount(0);
    await owner.goto("/account#connected-apps");
    await expect(owner).toHaveURL(/\/connect-ai#connected-apps$/);
    await expect(owner.getByRole("heading", { name: "Build with AI", exact: true })).toBeVisible();
    await owner.goto("/account");
    // A Slice admin is shown what the member said about themselves.
    const asAdmin = await (await ownerContext.request.get("/api/membership")).json();
    expect(
      asAdmin.members.find((m: { email: string }) => m.email === "member@example.test").details,
    ).toMatchObject({ phone: "+1 (315) 555-0100", skills: ["Excel", "SQL"] });
    // The list carries the short parts only; a person's page asks for the rest.
    expect(JSON.stringify(asAdmin.members)).not.toContain("messy data");
    expect(JSON.stringify(asAdmin.members)).not.toContain("Northwind Bank");
    await mine(owner).filter({ hasText: "Profile" }).click();
    await expect(owner.getByLabel("Your organization role")).toHaveText("Slice admin");
    await accessible(owner);
    await owner.screenshot({ path: test.info().outputPath("owner-desktop.png"), fullPage: true });
    await owner.setViewportSize({ width: 390, height: 844 });
    await accessible(owner);
    await owner.screenshot({ path: test.info().outputPath("owner-mobile.png"), fullPage: true });
    await owner.setViewportSize({ width: 1280, height: 720 });
    // A Slice admin is linked to both pages. Organization holds the people and their access.
    await expect(place(owner, "Platform")).toBeVisible();
    await place(owner, "Organization").click();
    await expect(owner).toHaveURL(/\/organization$/);
    await expect(owner.getByRole("heading", { level: 1 })).toHaveText("Organization");
    await expect(tabs(owner)).toHaveText(["Positions and projects", "Members"]);
    await expect(place(owner, "Organization")).toHaveAttribute("aria-current", "page");
    await owner.getByRole("button", { name: "Members", exact: true }).click();
    await expect(owner).toHaveURL(/\/organization#members$/);
    await owner.getByRole("button", { name: /Synthetic Member member@example.test/ }).click();
    await owner.getByRole("combobox", { name: /^Status/ }).selectOption("active");
    await owner.getByRole("combobox", { name: /^Base access level/ }).selectOption("member");
    await accessible(owner);
    await saveAccess(owner);
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(member.getByText("active", { exact: true })).toBeVisible();
    await expect(member.getByLabel("Your organization role")).toHaveText("Member");
    await member.screenshot({ path: test.info().outputPath("member-desktop.png"), fullPage: true });
    // Once approved, the side bar links them to Organization without a reload, and not to
    // Platform, which is for whoever runs Slice OS.
    await expect(place(member, "Organization")).toBeVisible();
    await expect(place(member, "Platform")).toHaveCount(0);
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
    // Going to Platform by its address shows them nothing of it.
    await member.goto("/platform");
    await expect(
      member.getByRole("heading", { name: "Nothing here is open to you" }),
    ).toBeVisible();
    await expect(member.getByRole("heading", { name: "Recent activity" })).toHaveCount(0);
    await accessible(member);
    await place(member, "Organization").click();
    await member.getByRole("button", { name: "Members", exact: true }).click();
    await expect(member.getByRole("button", { name: "Add member", exact: true })).toHaveCount(0);
    // Their name is also on the account chip in the side bar, so look in the list itself.
    await expect(
      member.getByLabel("Organization members").getByText("Synthetic Member", { exact: true }),
    ).toBeVisible();
    expect(
      (await (await memberContext.request.get("/api/membership")).json()).members.every(
        (entry: Record<string, unknown>) => !("email" in entry),
      ),
    ).toBe(true);

    // Positions and project teams. A Slice admin assigns them; every member who has the
    // directory reads them, and each person finds their own on their overview and profile.
    const { semester } = (await (await ownerContext.request.get("/api/membership")).json()).firm;
    await tabs(owner).filter({ hasText: "Positions and projects" }).click();
    await expect(owner).toHaveURL(/\/organization#positions-and-projects$/);
    const people = owner.getByRole("complementary", { name: "People" });
    const lane = (name: string) => owner.getByRole("region", { name, exact: true });
    const said = owner.locator(".board-said");
    // It opens as a record for everyone. Someone who assigns them is told who has no place yet,
    // and nothing can be picked up or changed until they ask.
    await expect(people).toHaveCount(0);
    await expect(owner.getByRole("button", { name: /^(Remove|Move|Place) / })).toHaveCount(0);
    await expect(owner.locator('[draggable="true"]')).toHaveCount(0);
    await expect(owner.getByRole("heading", { name: "Not placed yet" })).toBeVisible();
    // Asked, it is a board: the firm's people beside every position and team.
    await owner.getByRole("button", { name: "Edit placements" }).click();
    await expect(people.getByRole("heading", { name: "Not placed yet (2)" })).toBeVisible();
    await expect(lane("Executive Council")).toContainText("Nobody yet.");
    // Dropped on the council, a person is not saved until the pop-up has asked for the office.
    await people
      .getByRole("listitem")
      .filter({ hasText: "Synthetic Member" })
      .dragTo(lane("Executive Council"));
    const popup = owner.getByRole("dialog", { name: "Place Synthetic Member" });
    await expect(popup.getByRole("combobox", { name: "Where" })).toHaveValue("position:council");
    await popup.getByLabel("Office").fill("Recruitment Chair");
    await accessible(owner);
    await owner.screenshot({ path: test.info().outputPath("account-roster-place-desktop.png") });
    await owner.setViewportSize({ width: 390, height: 844 });
    await owner.screenshot({ path: test.info().outputPath("account-roster-place-mobile.png") });
    await owner.setViewportSize({ width: 1280, height: 720 });
    await popup.getByRole("button", { name: "Place", exact: true }).click();
    await expect(said).toContainText(
      "Synthetic Member added to Executive Council as Recruitment Chair.",
    );
    await expect(owner.getByRole("list", { name: "Executive Council" })).toContainText(
      "Synthetic Member",
    );
    await expect(people.getByRole("heading", { name: "Placed (1)" })).toBeVisible();
    // The last change can be undone, and made again without dragging: the pop-up does the same.
    await said.getByRole("button", { name: "Undo" }).click();
    await expect(said).toContainText("Change undone.");
    await expect(lane("Executive Council")).toContainText("Nobody yet.");
    await people.getByRole("button", { name: "Place Synthetic Member" }).click();
    await popup
      .getByRole("combobox", { name: "Where" })
      .selectOption({ label: "Executive Council" });
    await popup.getByLabel("Office").fill("Recruitment Chair");
    await popup.getByRole("button", { name: "Place", exact: true }).click();
    await expect(owner.getByRole("list", { name: "Executive Council" })).toContainText(
      "Recruitment Chair",
    );
    // A drop on any other position saves at once. While a person is carried, the card under the
    // pointer says it will take them.
    await people.getByRole("listitem").filter({ hasText: "Synthetic Member" }).hover();
    await owner.mouse.down();
    await lane("Consultant").hover();
    await lane("Consultant").hover();
    await expect(lane("Consultant")).toHaveAttribute("data-over", "");
    await owner.screenshot({ path: test.info().outputPath("account-roster-drag-desktop.png") });
    await owner.mouse.up();
    await expect(said).toContainText("Synthetic Member added to Consultant.");
    await owner.screenshot({ path: test.info().outputPath("account-roster-undo-desktop.png") });
    await lane("Consultant").getByRole("listitem").dragTo(lane("Project Manager"));
    await expect(said).toContainText("Synthetic Member moved from Consultant to Project Manager.");
    await expect(lane("Consultant")).toContainText("Nobody yet.");
    await owner
      .getByRole("button", { name: "Remove Synthetic Member from Project Manager" })
      .click();
    await expect(said).toContainText("Synthetic Member removed from Project Manager.");
    // A client project is added from a pop-up, opened beside the teams' heading.
    for (const client of ["Northwind Bakery", "Tailspin Toys"]) {
      await owner.getByRole("button", { name: "Add a client project" }).click();
      const adding = owner.getByRole("dialog", { name: "Add a client project" });
      await adding.getByLabel("Client", { exact: true }).fill(client);
      if (client === "Northwind Bakery") {
        await accessible(owner);
        await owner.screenshot({
          path: test.info().outputPath("account-roster-add-project-desktop.png"),
        });
      }
      await adding.getByRole("button", { name: "Add project" }).click();
      await expect(owner.getByRole("heading", { name: client })).toBeVisible();
    }
    // The first person on a team is its manager, the next a consultant.
    await people
      .getByRole("listitem")
      .filter({ hasText: "Synthetic Member" })
      .dragTo(lane("Tailspin Toys"));
    await expect(said).toContainText("Synthetic Member added to Tailspin Toys as project manager.");
    // From one team to another a person moves, with what they were on the first.
    // A row is picked up by its grip or its name: its controls are for pressing.
    await lane("Tailspin Toys").locator(".board-grip").dragTo(lane("Northwind Bakery"));
    await expect(said).toContainText(
      "Synthetic Member moved from Tailspin Toys to Northwind Bakery as project manager.",
    );
    await expect(lane("Tailspin Toys")).toContainText("No team yet.");
    await expect(
      owner.getByRole("button", { name: "Remove Synthetic Member from Northwind Bakery" }),
    ).toBeVisible();
    await people.getByRole("button", { name: "Place owner@example.test" }).click();
    const second = owner.getByRole("dialog", { name: "Place owner@example.test" });
    await second
      .getByRole("combobox", { name: "Where" })
      .selectOption({ label: "Northwind Bakery" });
    await expect(second.getByRole("combobox", { name: "On the team as" })).toHaveValue(
      "consultant",
    );
    await second.getByRole("button", { name: "Place", exact: true }).click();
    await expect(
      owner.getByRole("button", { name: "Remove owner@example.test from Northwind Bakery" }),
    ).toBeVisible();
    // What a person is on a team is changed on their row.
    await owner
      .getByRole("combobox", { name: "owner@example.test on Northwind Bakery as" })
      .selectOption("junior-pm");
    await expect(said).toContainText(
      "owner@example.test is now junior project manager on Northwind Bakery.",
    );
    await owner.getByRole("button", { name: "Undo" }).click();
    await expect(
      owner.getByRole("combobox", { name: "owner@example.test on Northwind Bakery as" }),
    ).toHaveValue("consultant");
    await accessible(owner);
    await said.getByRole("button", { name: "Dismiss this message" }).click();
    await expect(said).toHaveCount(0);
    // A window tall enough for the whole board, so the list of people is drawn where it sits.
    await owner.setViewportSize({ width: 1280, height: 1360 });
    await owner.screenshot({ path: test.info().outputPath("account-roster-admin-desktop.png") });
    await owner.setViewportSize({ width: 390, height: 844 });
    await accessible(owner);
    await owner.screenshot({
      path: test.info().outputPath("account-roster-admin-mobile.png"),
      fullPage: true,
    });
    await owner.setViewportSize({ width: 1280, height: 720 });
    // Done goes back to the record: the same people, read, with nothing to pick up.
    await owner.getByRole("button", { name: "Done", exact: true }).click();
    await expect(people).toHaveCount(0);
    await expect(owner.locator('[draggable="true"]')).toHaveCount(0);
    await expect(owner.getByRole("list", { name: "Northwind Bakery" })).toContainText(
      "Project manager",
    );
    await owner.getByRole("button", { name: "Client teams (2)" }).click();
    await expect(owner.getByRole("heading", { name: "Client teams" })).toBeFocused();
    await accessible(owner);
    await owner.setViewportSize({ width: 1280, height: 900 });
    await owner.evaluate(() => window.scrollTo(0, 0));
    await owner.screenshot({ path: test.info().outputPath("account-roster-record-desktop.png") });
    await owner.setViewportSize({ width: 390, height: 844 });
    await accessible(owner);
    await owner.screenshot({
      path: test.info().outputPath("account-roster-record-mobile.png"),
      fullPage: true,
    });
    await owner.setViewportSize({ width: 1280, height: 720 });
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    await tabs(member).filter({ hasText: "Positions and projects" }).click();
    await expect(member.getByRole("list", { name: "Executive Council" })).toContainText(
      "Recruitment Chair",
    );
    await expect(member.getByRole("heading", { name: "Northwind Bakery" })).toBeVisible();
    await expect(member.getByRole("list", { name: "Northwind Bakery" })).toContainText(
      "Synthetic Member (you)",
    );
    await expect(member.getByRole("complementary", { name: "People" })).toHaveCount(0);
    await expect(member.getByRole("button", { name: /^(Remove|Move|Place)/ })).toHaveCount(0);
    await accessible(member);
    await member.screenshot({
      path: test.info().outputPath("account-roster-member-desktop.png"),
      fullPage: true,
    });
    const reader = await (await memberContext.request.get("/api/membership")).json();
    for (const command of [
      {
        type: "position.assign",
        memberId: reader.me.id,
        position: "board",
        office: "President",
        semesters: [semester],
      },
      { type: "project.save", client: "Escalation", semester, team: [] },
    ]) {
      expect(
        (
          await memberContext.request.post("/api/membership", {
            headers: { origin: new URL(member.url()).origin },
            data: { revision: reader.revision, command },
          })
        ).status(),
      ).toBe(403);
    }
    await member.goto("/account");
    const thisSemester = member.locator("section", {
      has: member.getByRole("heading", { name: `${semester} at Slice` }),
    });
    await expect(thisSemester).toContainText("Recruitment Chair, Executive Council");
    await expect(thisSemester.getByRole("heading", { name: "Northwind Bakery" })).toBeVisible();
    await expect(thisSemester).toContainText("Project manager");
    await accessible(member);
    await member.screenshot({
      path: test.info().outputPath("account-overview-assigned-desktop.png"),
      fullPage: true,
    });
    await thisSemester.getByRole("link", { name: "See all positions and projects" }).click();
    await expect(member).toHaveURL(/\/organization#positions-and-projects$/);
    await expect(member.getByRole("list", { name: "Executive Council" })).toBeVisible();
    await member.goto("/account#profile");
    // Their role is now the position Slice assigned, and is no longer theirs to type.
    await expect(
      member.locator(".profile-summary").getByText("Recruitment Chair, Executive Council"),
    ).toBeVisible();
    await member.getByRole("button", { name: "Edit name and role" }).click();
    const role = member.getByRole("dialog").getByLabel("Role", { exact: true });
    await expect(role).toHaveValue("Recruitment Chair, Executive Council");
    await expect(role).toHaveAttribute("readonly", "");
    await member.keyboard.press("Escape");
    await expect(member.getByRole("dialog")).toHaveCount(0);
    const past = member.getByRole("region", { name: "Your history at Slice" });
    await expect(past).toContainText("Northwind Bakery, project manager");
    await accessible(member);
    await member.screenshot({
      path: test.info().outputPath("account-profile-history-desktop.png"),
      fullPage: true,
    });

    // Access levels and the activity log are on Platform.
    await place(owner, "Platform").click();
    await expect(owner).toHaveURL(/\/platform$/);
    await expect(owner.getByRole("heading", { level: 1 })).toHaveText("Platform");
    await expect(tabs(owner)).toHaveText(["Access levels", "Activity"]);
    await accessible(owner);
    await owner.screenshot({
      path: test.info().outputPath("platform-desktop.png"),
      fullPage: true,
    });
    await owner.getByRole("button", { name: "Create access level", exact: true }).click();
    await owner.getByLabel("Name", { exact: true }).fill("History reader");
    await owner.getByLabel("View member directory", { exact: true }).check();
    await owner.getByLabel("View access history", { exact: true }).check();
    await owner.getByRole("button", { name: "Create access level", exact: true }).last().click();
    await expect(owner.getByRole("status")).toHaveText("Changes saved.");
    await owner.goto("/organization#members");
    await owner.getByRole("button", { name: /Synthetic Member member@example.test/ }).click();
    await owner
      .getByRole("combobox", { name: /^Base access level/ })
      .selectOption({ label: "History reader" });
    await saveAccess(owner);
    expect((await memberContext.request.get("/api/membership?view=history")).status()).toBe(200);
    // Someone who may read the log, and nothing else of Platform, is linked to it and shown it.
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    await place(member, "Platform").click();
    await expect(tabs(member)).toHaveCount(0);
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
    await expect(member.getByRole("heading", { name: "Recent activity" })).toHaveCount(0);
    await expect(
      member.getByRole("heading", { name: "Nothing here is open to you" }),
    ).toBeVisible();
    await expect(place(member, "Platform")).toHaveCount(0);
    await owner.getByRole("combobox", { name: /^Status/ }).selectOption("suspended");
    await saveAccess(owner);
    await member.getByRole("button", { name: "Refresh", exact: true }).click();
    // Suspended, they are linked to neither page, and their profile is locked.
    await expect(member.getByText("Your access has been suspended.")).toBeVisible();
    await expect(place(member, "Organization")).toHaveCount(0);
    await member.goto("/account");
    await expect(member.getByRole("heading", { name: "Your app use" })).toBeVisible();
    await mine(member).filter({ hasText: "Profile" }).click();
    // What they said is still there to read, with nothing to open it for changing.
    await expect(member.getByRole("heading", { name: "Summer analyst" })).toBeVisible();
    await expect(member.locator(".round-button")).toHaveCount(0);
    await member.goto("/organization");
    await expect(
      member.getByRole("heading", { name: "Nothing here is open to you" }),
    ).toBeVisible();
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
    await member
      .getByRole("navigation", { name: "Which apps to show" })
      .getByRole("link", { name: /All apps/ })
      .click();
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
  // Organization and Platform ask someone signed out to sign in, and show nothing else.
  for (const path of ["/organization", "/platform"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Sign in to Slice" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Members", exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Recent activity" })).toHaveCount(0);
  }
  const { context, page: unrelated } = await signedPage(browser, "unrelated@example.test");
  await expect(
    unrelated.getByRole("heading", { name: "Create your member profile" }),
  ).toBeVisible();
  await context.close();
});

test("the AI button leads to a person's AI connections and clears on disconnect", async ({
  page,
}) => {
  await page.setExtraHTTPHeaders({
    "Cf-Access-Jwt-Assertion": await identityToken("owner@example.test"),
  });
  const now = Date.now();
  const day = 86400_000;
  const connections = [
    {
      id: "example",
      name: "Claude",
      hostedAI: true,
      connectedAt: new Date(now - day).toISOString(),
      tokenIssuedAt: new Date(now - day).toISOString(),
      tokenExpiresAt: new Date(now + 364 * day).toISOString(),
      lapsesAt: new Date(now + 394 * day).toISOString(),
      lastUsedAt: new Date(now - 5 * 60_000).toISOString(),
      approvalDevice: "Safari on macOS",
    },
  ];
  await page.route("**/api/membership/connections", (route) =>
    route.fulfill({ json: { enabled: true, connections } }),
  );
  await page.route("**/api/membership/connections/example", async (route) => {
    expect(route.request().method()).toBe("DELETE");
    connections.pop();
    await route.fulfill({ status: 204 });
  });
  await page.goto("/account");
  const section = page.getByRole("region", { name: "AI connections" });
  const join = page.getByRole("button", { name: "Continue", exact: true });
  const ready = page.getByRole("heading", { name: "Your app use" });
  await expect(join.or(ready).first()).toBeVisible();
  if (await join.isVisible()) await join.click();
  await expect(ready).toBeVisible();
  // The account has no list of connections. The AI button at the foot of the side bar leads
  // to it, at the top of the page about connecting an AI, and is marked as that page's link.
  await expect(section).toHaveCount(0);
  await page.getByRole("link", { name: /AI connected: Claude/ }).click();
  await expect(page).toHaveURL(/\/connect-ai#connected-apps$/);
  await expect(section).toBeVisible();
  await expect(page.getByRole("link", { name: /AI connected: Claude/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(section.getByText("Approved from Safari on macOS")).toBeVisible();
  const badge = page.getByRole("link", { name: /AI connected: Claude/ });
  await expect(badge).toBeVisible();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const axe = await new AxeBuilder({ page }).include("#connected-apps").analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await section.screenshot({ path: test.info().outputPath(`connections-${width}.png`) });
    await page
      .locator(".site-header")
      .screenshot({ path: test.info().outputPath(`badge-${width}.png`) });
  }
  page.once("dialog", (dialog) => dialog.accept());
  await section.getByRole("button", { name: "Disconnect Claude" }).click();
  // With nothing connected the list is gone, and the page under it says how to connect.
  await expect(section).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "1. Connect your AI" })).toBeVisible();
  await expect(badge).toHaveCount(0);
  // The button now says to connect, and leads to the page that says how.
  await expect(page.getByRole("link", { name: "Connect your AI", exact: true })).toHaveAttribute(
    "href",
    "/connect-ai",
  );
});

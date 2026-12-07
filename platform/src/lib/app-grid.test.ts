import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppView } from "../membership/contracts";
import { AppGridView, visibleApps, type VisibleApp } from "./app-grid-view";
import type { LauncherApp } from "./apps";

const app = (id: string): LauncherApp => ({
  id,
  name: `${id} app`,
  description: `About ${id}`,
  permissions: [],
  icon: `/app-icons/${id}.svg?v=0123456789ab`,
});
const told = (id: string, overrides: Partial<AppView> = {}): AppView => ({
  id,
  canOpen: false,
  canManage: false,
  canEdit: overrides.canManage ?? false,
  role: null,
  visibility: "private",
  managers: [],
  owners: [],
  ...overrides,
});
const catalog = [app("example"), app("notes"), app("ledger")];
const render = (
  state: Parameters<typeof AppGridView>[0]["state"],
  props: Partial<Parameters<typeof AppGridView>[0]> = {},
) => renderToStaticMarkup(createElement(AppGridView, { state, ...props }));

describe("which tiles a person sees", () => {
  it("keeps the apps they can open or run and hides the rest", () => {
    const shown = visibleApps(catalog, [
      told("ledger", { canOpen: true, visibility: "public" }),
      told("example", { canManage: true }),
      told("notes"),
    ]);
    expect(shown.map((entry) => entry.app.id)).toEqual(["example", "ledger"]);
    expect(shown.map((entry) => entry.isPrivate)).toEqual([true, false]);
    expect(shown.map((entry) => entry.canManage)).toEqual([true, false]);
    // Built-in apps are the firm's apps. Running one as a Slice admin does not make it yours.
    expect(shown.map((entry) => entry.sections)).toEqual([["firmwide"], ["firmwide"]]);
  });

  it("puts a built-in app with a person's own apps too when they are named as its owner", () => {
    const [tile] = visibleApps(catalog, [
      told("example", { canOpen: true, canManage: true, role: "owner" }),
    ]);
    expect(tile.sections).toEqual(["yours", "firmwide"]);
  });

  it("shows nothing for an app the membership view did not mention", () => {
    expect(visibleApps(catalog, [])).toEqual([]);
  });
});

describe("the launcher grid", () => {
  it("makes each card one link to its app, under a heading naming the tab that is open", () => {
    const html = render({
      kind: "ready",
      apps: visibleApps(catalog, [told("example", { canOpen: true })]),
    });
    expect(html).toContain('<h2 id="apps-all" class="sr-only">All apps</h2>');
    expect(html.match(/href="\/apps\/example"/g)).toHaveLength(1);
    expect(html).toContain(">example app</a></h3>");
    expect(html).not.toContain("/about/example");
    expect(html).toContain("Private");
    expect(html).not.toContain("notes app");
  });

  it("lists the apps in alphabetical order, whatever order they arrived in", () => {
    const tiles = visibleApps(catalog, [
      told("notes", { canOpen: true }),
      told("ledger", { canOpen: true }),
      told("example", { canOpen: true }),
    ]);
    const html = render({ kind: "ready", apps: tiles });
    const at = (name: string) => html.indexOf(`>${name} app</a>`);
    expect(at("example")).toBeGreaterThan(-1);
    expect(at("example")).toBeLessThan(at("ledger"));
    expect(at("ledger")).toBeLessThan(at("notes"));
  });

  it("has a labelled search box above the apps", () => {
    const html = render({ kind: "ready", apps: [] });
    expect(html).toContain('<span class="sr-only">Search apps</span>');
    expect(html).toContain('type="search"');
  });

  it("narrows the apps to a search and says how many it found", () => {
    const tiles = visibleApps(catalog, [
      told("example", { canOpen: true }),
      told("ledger", { canOpen: true }),
    ]);
    const html = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: tiles }, startingQuery: "LEDG" }),
    );
    expect(html).toContain("ledger app");
    expect(html).not.toContain("example app");
    expect(html).toContain("1 app matches.");
  });

  it("says so when a search finds nothing, without hiding the search box", () => {
    const tiles = visibleApps(catalog, [told("example", { canOpen: true })]);
    const html = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: tiles }, startingQuery: "zzz" }),
    );
    expect(html).toContain("No apps match “zzz”. Try another word.");
    expect(html).toContain("0 apps match.");
    expect(html).toContain('type="search"');
    expect(html).not.toContain("example app");
  });

  const mixed = (): Parameters<typeof AppGridView>[0]["state"] => ({
    kind: "ready",
    canMake: true,
    apps: [
      ...visibleApps(catalog, [
        told("example", { canOpen: true, canManage: true, role: "owner" }),
        told("ledger", { canOpen: true, visibility: "public" }),
      ]),
      { app: app("p-7k2m9q"), isPrivate: true, canManage: true, sections: ["yours"] },
    ],
  });
  const count = (title: string, n: number) =>
    `${title}</span> <span class="app-tab-count">${n}</span>`;

  it("has a list beside the apps that narrows them, saying how many each tab holds", () => {
    const html = render(mixed());
    expect(html).toContain('<nav class="app-tabs" aria-label="Which apps to show">');
    expect(html).toMatch(
      /aria-current="true"><span class="app-tab-name"><svg[^]*?<\/svg>All apps<\/span> <span class="app-tab-count">3<\/span>/,
    );
    expect(html).toContain(count("Your apps", 2));
    expect(html).toContain(count("Slice apps", 2));
    expect(html).toContain(count("Shared with you", 0));
    expect(html.match(/aria-current/g)).toHaveLength(1);
    // Under all apps an app on two lists is still shown once.
    expect(html.match(/>example app<\/a>/g)).toHaveLength(1);
  });

  it("shows only a tab's apps when it is open", () => {
    const yours = render(mixed(), { startingTab: "yours" });
    expect(yours).toContain('<h2 id="apps-yours" class="sr-only">Your apps</h2>');
    expect(yours).toMatch(
      /aria-current="true"><span class="app-tab-name"><svg[^]*?<\/svg>Your apps<\/span> <span class="app-tab-count">2<\/span>/,
    );
    expect(yours).toContain("example app");
    expect(yours).toContain("p-7k2m9q app");
    expect(yours).not.toContain("ledger app");
    const firm = render(mixed(), { startingTab: "firmwide" });
    expect(firm).toContain("example app");
    expect(firm).toContain("ledger app");
    expect(firm).not.toContain("p-7k2m9q app");
  });

  it("says so plainly when a tab has no apps", () => {
    const shared = render(mixed(), { startingTab: "shared" });
    expect(shared).toContain("No apps have been shared with you yet.");
    expect(shared).not.toContain("empty-catalog");
    const tiles = visibleApps(catalog, [told("example", { canOpen: true })]);
    const onNew = () => {};
    const state = { kind: "ready" as const, apps: tiles, canMake: true };
    expect(render(state, { startingTab: "yours", onNew })).toContain(
      "You have no apps of your own yet. Use the plus button to make one.",
    );
    // Without a way to start one, it does not point at a button that is not there.
    expect(render(state, { startingTab: "yours" })).not.toContain("plus button");
  });

  it("names the tab when a search finds nothing in it", () => {
    const html = render(mixed(), { startingTab: "shared", startingQuery: "ledger" });
    expect(html).toContain("No apps match “ledger” in Shared with you. Try another word.");
    expect(html).toContain(count("All apps", 1));
  });

  it("has no list beside the page for someone with no apps at all", () => {
    expect(render({ kind: "ready", apps: [] })).not.toContain("app-tabs");
  });

  it("gives a card its three dots only when there is something for them to open", () => {
    const tiles = visibleApps(catalog, [told("example", { canOpen: true })]);
    const without = render({ kind: "ready", apps: tiles });
    expect(without).not.toContain("More for");
    const withMenu = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: tiles }, onMenu: () => {} }),
    );
    expect(withMenu).toContain('aria-label="More for example app"');
    expect(withMenu).toContain('aria-expanded="false"');
  });

  it("tells someone with no apps that none have been shared yet", () => {
    expect(render({ kind: "ready", apps: [] })).toContain("No apps have been shared with you yet.");
  });

  it("offers a plus button, beside the search and when there are no apps", () => {
    const plus = "Create a New App</button>";
    const onNew = () => {};
    const tiles = visibleApps(catalog, [told("example", { canOpen: true })]);
    const some = render({ kind: "ready", apps: tiles, canMake: true }, { onNew });
    expect(some).toContain(plus);
    expect(some).toContain('aria-expanded="false"');
    // It starts the app where the person is; it is not a link to another page.
    expect(some).not.toContain('href="/build"');
    const empty = render({ kind: "ready", apps: [], canMake: true }, { onNew });
    expect(empty).toContain("No apps have been shared with you yet.");
    expect(empty).toContain("Use the plus button to make one.");
    expect(empty).toContain(plus);
    // A page that cannot start anything does not offer to.
    expect(render({ kind: "ready", apps: [], canMake: true })).not.toContain("Create a New App");
  });

  it("asks which kind when the plus button is pressed: an app or a skill", () => {
    const closed = render({ kind: "ready", apps: [], canMake: true }, { onNew: () => {} });
    expect(closed).not.toContain("New skill");
    const open = render(
      { kind: "ready", apps: [], canMake: true },
      { onNew: () => {}, startingNewOpen: true },
    );
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain("New app</strong><span>Something people open and use.</span>");
    expect(open).toContain("New skill</strong><span>Instructions and material for an AI.</span>");
  });

  it("says what is being started, and holds the button until it is", () => {
    const starting = (kind: "app" | "skill") =>
      render({ kind: "ready", apps: [], canMake: true }, { onNew: () => {}, starting: kind });
    expect(starting("app")).toContain('title="New app or skill" disabled="">');
    expect(starting("app")).toContain('<p role="status">Starting a new app…</p>');
    expect(starting("skill")).toContain('<p role="status">Starting a new skill…</p>');
  });

  it("says why nothing could be started, where a screen reader hears it", () => {
    const html = render(
      { kind: "ready", apps: [], canMake: true },
      { onNew: () => {}, problem: "You have 5 apps, the most one member can have." },
    );
    expect(html).toContain('role="alert">You have 5 apps, the most one member can have.</p>');
    expect(html).not.toContain("Starting a new");
  });

  it("lists skills as a section inside each tab, under the apps", () => {
    const tiles = [
      ...visibleApps(catalog, [told("example", { canOpen: true })]),
      {
        app: { ...app("slides"), name: "Slice slides", description: "Build a deck the Slice way." },
        kind: "skill" as const,
        isPrivate: true,
        canManage: false,
        sections: ["shared" as const],
        href: "/skills/slides",
      },
    ];
    const state = { kind: "ready" as const, apps: tiles, canMake: true };
    // There is no tab for skills.
    expect(render(state)).not.toMatch(/<button[^>]*>Skills/);
    // Under all apps: the apps, then the skills under a heading of their own.
    const all = render(state);
    expect(all).toContain('<h3 id="skills-all" class="app-section-title">Skills</h3>');
    expect(all.indexOf("example app")).toBeLessThan(all.indexOf("Slice slides"));
    expect(all).toContain('href="/skills/slides"');
    // Under the tab it belongs to, and counted there. A tab with only skills says nothing is missing.
    const shared = render(state, { startingTab: "shared" });
    expect(shared).toContain('Shared with you</span> <span class="app-tab-count">1</span>');
    expect(shared).toContain('<h3 id="skills-shared" class="app-section-title">Skills</h3>');
    expect(shared).toContain("Slice slides");
    expect(shared).not.toContain("No apps have been shared with you yet.");
    expect(shared).not.toContain("example app");
    // A tab it is not on has no Skills section at all.
    const yours = render(state, { startingTab: "yours" });
    expect(yours).not.toContain("app-section-title");
    expect(yours).toContain("You have no apps of your own yet.");
  });

  it("keeps the private apps a Slice admin is not on behind a switch only they are given", () => {
    const mine = visibleApps(catalog, [told("example", { canOpen: true })]);
    const theirs = {
      app: { ...app("payroll"), name: "Payroll run" },
      isPrivate: true,
      canManage: true,
      sections: [],
      unlisted: true,
      href: "/build/payroll",
    };
    // Someone with none of these has no switch.
    expect(render({ kind: "ready", apps: mine })).not.toContain("unlisted-switch");
    const state = { kind: "ready" as const, apps: [...mine, theirs] };
    const off = render(state);
    expect(off).toContain(
      '<label class="unlisted-switch" title="Show the private apps nobody put you on"><input type="checkbox"/><span>Private <span class="app-tab-count">1</span></span></label>',
    );
    expect(off).not.toContain("Payroll run");
    expect(off).toContain('All apps</span> <span class="app-tab-count">1</span>');
    // A search does not bring one out either.
    expect(render(state, { startingQuery: "payroll" })).toContain("0 apps match.");
    const on = render(state, { startingUnlisted: true });
    expect(on).toContain('<input type="checkbox" checked=""/>');
    expect(on).toContain("Payroll run");
    expect(on).toContain('href="/build/payroll"');
    expect(on).toContain('All apps</span> <span class="app-tab-count">2</span>');
    // It was not shared with them, so it is under All apps and nowhere else.
    const shared = render(state, { startingUnlisted: true, startingTab: "shared" });
    expect(shared).not.toContain("Payroll run");
    expect(shared).toContain('Shared with you</span> <span class="app-tab-count">0</span>');
  });

  it("gives an admin whose only apps are ones they are not on the switch, not an empty page", () => {
    const state = {
      kind: "ready" as const,
      apps: [
        {
          app: app("payroll"),
          isPrivate: true,
          canManage: true,
          sections: [],
          unlisted: true,
          href: "/build/payroll",
        },
      ],
    };
    const off = render(state);
    expect(off).toContain("unlisted-switch");
    expect(off).toContain("No apps have been shared with you yet.");
    expect(render(state, { startingUnlisted: true })).toContain("payroll app");
  });

  describe("use cases, grouping and sorting", () => {
    const riley = { id: "riley", name: "Riley Example", title: "" };
    const made = (id: string, name: string, extra: Partial<VisibleApp> = {}): VisibleApp => ({
      app: { ...app(id), name },
      isPrivate: false,
      canManage: false,
      sections: ["firmwide" as const],
      href: `/build/${id}`,
      ...extra,
    });
    const tiles = [
      made("tracker", "Applicant tracker", {
        uses: ["recruiting"],
        owners: [riley],
        updatedAt: "2026-12-01T00:00:00Z",
      }),
      made("match", "Alumni match", {
        uses: ["recruiting", "alumni"],
        updatedAt: "2026-12-05T00:00:00Z",
      }),
      made("guide", "Case guide", { kind: "skill" as const, uses: ["training"], owners: [riley] }),
      made("ledger", "Ledger"),
    ];
    const state = { kind: "ready" as const, apps: tiles, me: "riley" };
    const order = (html: string, ...names: string[]) =>
      names.map((name) => html.indexOf(`>${name}</a>`));
    const rising = (found: number[]) =>
      found.every((at, index) => at > -1 && (index === 0 || at > found[index - 1]!));

    it("says on a card what the app is for, and nothing on a card with no use case", () => {
      const html = render(state);
      expect(html).toContain('<ul aria-label="Use cases"');
      expect(html.match(/<ul aria-label="Use cases"/g)).toHaveLength(3);
      expect(html).toMatch(/<li class="[^"]*">Recruiting<\/li><li class="[^"]*">Alumni<\/li>/);
    });

    it("offers the use cases its apps have as buttons, and how to group and sort them", () => {
      const html = render(state);
      expect(html).toContain(
        '<div class="use-filter" role="group" aria-label="Narrow to a use case">',
      );
      expect(html.match(/class="use-chip" aria-pressed="false"/g)).toHaveLength(3);
      for (const name of ["Recruiting", "Alumni", "Training"])
        expect(html).toContain(`aria-pressed="false">${name}</button>`);
      // A use case no app here has is not offered.
      expect(html).not.toContain(">Marketing</button>");
      expect(html).toContain('<span class="app-arrange-label">Group by</span>');
      expect(html).toContain('<option value="kind" selected="">App or skill</option>');
      expect(html).toContain('<option value="name" selected="">Name</option>');
      // Nobody with untagged apps only is offered use cases, and someone with no apps has no row.
      expect(render({ kind: "ready", apps: [tiles[3]!] })).not.toContain("use-filter");
      expect(render({ kind: "ready", apps: [] })).not.toContain("app-arrange");
    });

    it("starts as it always was: the apps by name, then the skills", () => {
      const html = render(state);
      expect(rising(order(html, "Alumni match", "Applicant tracker", "Ledger", "Case guide"))).toBe(
        true,
      );
      expect(html).toContain('<h3 id="skills-all" class="app-section-title">Skills</h3>');
    });

    it("narrows every tab to the use cases picked, and counts what is left", () => {
      const html = render(state, { startingUses: ["alumni", "training"] });
      expect(html).toContain('aria-pressed="true">Alumni</button>');
      expect(html).toContain('aria-pressed="false">Recruiting</button>');
      expect(html).toContain("Alumni match");
      expect(html).toContain("Case guide");
      expect(html).not.toContain("Applicant tracker");
      expect(html).not.toContain(">Ledger</a>");
      expect(html).toContain('All apps</span> <span class="app-tab-count">2</span>');
      // A tab with none of them says which use cases found nothing there.
      expect(
        render(state, { startingUses: ["alumni", "training"], startingTab: "yours" }),
      ).toContain(
        "No apps in Your apps are tagged Alumni or Training. Clear a use case to see more.",
      );
    });

    it("groups by use case, with a count beside each and an app under each of its own", () => {
      const html = render(state, { startingGroup: "use" });
      expect(html).toContain(
        '<h3 id="use-recruiting-all" class="app-section-title">Recruiting <span class="app-tab-count">2</span></h3>',
      );
      expect(html).toContain('No use case <span class="app-tab-count">1</span>');
      // Alumni match is under Recruiting and under Alumni.
      expect(html.match(/>Alumni match<\/a>/g)).toHaveLength(2);
      expect(html).not.toContain('id="skills-all"');
    });

    it("groups by owner with the person's own first, and by nothing as one list", () => {
      const html = render(state, { startingGroup: "owner" });
      expect(html).toContain('<h3 id="owner-riley-all" class="app-section-title">You <span');
      expect(html).toContain('No owner named <span class="app-tab-count">2</span>');
      const flat = render(state, { startingGroup: "none" });
      expect(flat).not.toContain("app-section-title");
      expect(rising(order(flat, "Alumni match", "Applicant tracker", "Case guide", "Ledger"))).toBe(
        true,
      );
    });

    it("sorts by the last change, and by the person's own use once it is known", () => {
      const updated = render(state, { startingSort: "updated", startingGroup: "none" });
      expect(updated).toContain('<option value="updated" selected="">Last updated</option>');
      expect(
        rising(order(updated, "Alumni match", "Applicant tracker", "Case guide", "Ledger")),
      ).toBe(true);
      const used = render(state, {
        startingSort: "used",
        startingGroup: "none",
        used: { ledger: 900, tracker: 60 },
      });
      expect(rising(order(used, "Ledger", "Applicant tracker", "Alumni match", "Case guide"))).toBe(
        true,
      );
    });
  });

  it("searches skills with the apps and says how many of each it found", () => {
    const tiles = [
      ...visibleApps(catalog, [told("example", { canOpen: true })]),
      {
        app: { ...app("slides"), name: "Slice slides", description: "Build a deck." },
        kind: "skill" as const,
        isPrivate: true,
        canManage: false,
        sections: ["shared" as const],
        href: "/skills/slides",
      },
    ];
    const state = { kind: "ready" as const, apps: tiles };
    const found = render(state, { startingQuery: "deck" });
    expect(found).toContain("1 skill matches.");
    expect(found).toContain("Slice slides");
    expect(found).not.toContain("example app");
    expect(render(state, { startingQuery: "a" })).toContain("1 app and 1 skill match.");
    expect(render(state, { startingQuery: "zzz" })).toContain("0 apps match.");
  });

  it("says on the card where one of a person's own apps stands when others cannot open it", () => {
    const html = render({
      kind: "ready",
      apps: [
        {
          app: app("p-7k2m9q"),
          isPrivate: true,
          canManage: true,
          sections: ["yours"],
          href: "/build/p-7k2m9q",
          standing: "Not built yet",
        },
      ],
    });
    expect(html).toContain('href="/build/p-7k2m9q"');
    expect(html).toContain(">Not built yet</span>");
  });

  it("does not offer it while member apps are switched off, or before a person can use Slice", () => {
    const tiles = visibleApps(catalog, [told("example", { canOpen: true })]);
    const states: Parameters<typeof AppGridView>[0]["state"][] = [
      { kind: "ready", apps: tiles },
      { kind: "ready", apps: tiles, canMake: false },
      { kind: "ready", apps: [] },
      { kind: "join" },
      { kind: "error" },
      { kind: "loading" },
    ];
    for (const state of states) {
      expect(render(state)).not.toContain("Create a New App");
      expect(render(state)).not.toContain("plus button");
    }
  });

  it("sends someone with no profile to their account instead of showing tiles", () => {
    const html = render({ kind: "join" });
    expect(html).toContain('href="/account"');
    expect(html).not.toContain("/apps/");
  });

  it("says so when apps could not be loaded", () => {
    expect(render({ kind: "error" })).toContain("Your apps could not be loaded.");
  });

  it("marks the grid busy while it loads", () => {
    expect(render({ kind: "loading" })).toContain('aria-busy="true"');
  });
});

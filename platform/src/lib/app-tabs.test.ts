import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppView } from "../membership/contracts";
import { AppTabsView, tabForHash, tabHref } from "./app-tabs";
import { everyTile, tabCounts } from "./app-tiles";
import { SiteHeader } from "./site-header";

const render = (props: Parameters<typeof AppTabsView>[0] = {}) =>
  renderToStaticMarkup(createElement(AppTabsView, props));
const counts = { all: 3, yours: 2, firmwide: 1, shared: 0 };

describe("the launcher's tabs in the side bar", () => {
  it("are links to the launcher on a page that is not the launcher", () => {
    const html = render({ counts });
    expect(html).toContain('<nav class="app-tabs" aria-label="Which apps to show">');
    expect(html).toMatch(
      /<a href="\/"><span class="app-tab-name"><svg[^]*?<\/svg>All apps<\/span>/,
    );
    expect(html).toContain('<a href="/#yours">');
    expect(html).toContain('<a href="/#firmwide">');
    expect(html).toContain('<a href="/#shared">');
    expect(html).toContain('Your apps</span> <span class="app-tab-count">2</span>');
    expect(html).toContain('Shared with you</span> <span class="app-tab-count">0</span>');
    expect(html).not.toContain("<button");
    expect(html).not.toContain("aria-current");
  });

  it("are buttons on the launcher, with the open tab marked", () => {
    const html = render({ counts, current: "yours", onPick: () => {} });
    expect(html).toMatch(
      /<button type="button" aria-current="true"><span class="app-tab-name"><svg[^]*?<\/svg>Your apps/,
    );
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(html).not.toContain("<a ");
  });

  it("are named before anyone's apps are known, with no numbers yet", () => {
    const html = render();
    for (const title of ["All apps", "Your apps", "Slice apps", "Shared with you"])
      expect(html).toContain(title);
    expect(html).not.toContain("app-tab-count");
  });

  it("names a tab in the launcher's address, and reads it back", () => {
    expect(tabHref("all")).toBe("/");
    expect(tabHref("shared")).toBe("/#shared");
    expect(tabForHash("#shared")).toBe("shared");
    expect(tabForHash("")).toBe("all");
    expect(tabForHash("#all")).toBe("all");
    expect(tabForHash("#nothing")).toBe("all");
  });
});

describe("how many each tab holds", () => {
  const told = (id: string, overrides: Partial<AppView> = {}): AppView => ({
    id,
    canOpen: true,
    canManage: false,
    canEdit: false,
    role: null,
    visibility: "private",
    managers: [],
    owners: [],
    ...overrides,
  });
  const member = (id: string, overrides: Partial<AppView> = {}) =>
    told(id, {
      member: { name: `${id} app`, description: "", status: "live" },
      ...overrides,
    } as Partial<AppView>);

  it("counts a person's apps and skills from their membership view", () => {
    const tiles = everyTile({
      appHost: "apps.example",
      apps: [
        member("p-own", { role: "owner", canManage: true }),
        member("p-open", { visibility: "public" }),
        member("p-lent", { role: "viewer" }),
      ],
    });
    expect(tabCounts(tiles)).toEqual({ all: 3, yours: 1, firmwide: 1, shared: 1 });
    expect(tabCounts(tiles, "p-own")).toEqual({ all: 1, yours: 1, firmwide: 0, shared: 0 });
  });

  it("leaves out the private apps a Slice admin is not on until they ask for them", () => {
    const tiles = everyTile({
      appHost: "apps.example",
      apps: [
        member("p-own", { role: "owner", canManage: true }),
        // Nobody put the admin on this one: they are told about it only because they are an admin.
        member("p-theirs", { canManage: true, canEdit: true }),
      ],
    });
    expect(tabCounts(tiles)).toEqual({ all: 1, yours: 1, firmwide: 0, shared: 0 });
    // Asked for, it is under All apps and nowhere else: it was not shared with them.
    expect(tabCounts(tiles, "", { unlisted: true })).toEqual({
      all: 2,
      yours: 1,
      firmwide: 0,
      shared: 0,
    });
  });

  it("is nothing in every tab for someone with no apps", () => {
    expect(tabCounts(everyTile({ appHost: null, apps: [] }))).toEqual({
      all: 0,
      yours: 0,
      firmwide: 0,
      shared: 0,
    });
  });
});

describe("the side bar on every page", () => {
  const bar = (here: Parameters<typeof SiteHeader>[0]["here"]) =>
    renderToStaticMarkup(createElement(SiteHeader, { here }));

  it("lists the launcher's tabs under Applications, on the launcher and off it", () => {
    for (const here of [
      "apps",
      "files",
      "organization",
      "platform",
      "ai",
      "account",
      "other",
    ] as const) {
      const html = bar(here);
      expect(html).toContain('<p class="site-nav-label">Applications</p>');
      expect(html).toContain('<nav class="app-tabs" aria-label="Which apps to show">');
      expect(html).toContain('href="/#yours"');
    }
  });

  it("differs between pages only in the place the launcher draws its own tabs", () => {
    const launcher = bar("apps").replace('<div id="side-slot"></div>', "");
    expect(launcher).not.toBe(bar("apps"));
    // The open tab is marked on the launcher; nothing else is different.
    expect(launcher.replace(' aria-current="true"', "")).toBe(bar("organization"));
    expect(bar("organization")).toBe(bar("other"));
    expect(bar("files")).toBe(bar("other"));
  });
});

import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppView } from "../membership/contracts";
import { AppGridView, visibleApps } from "./app-grid-view";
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
  visibility: "private",
  managers: [],
  ...overrides,
});
const catalog = [app("alumni"), app("notes"), app("ledger")];
const render = (state: Parameters<typeof AppGridView>[0]["state"]) =>
  renderToStaticMarkup(createElement(AppGridView, { state }));

describe("which tiles a person sees", () => {
  it("keeps the apps they can open or run and hides the rest", () => {
    const shown = visibleApps(catalog, [
      told("ledger", { canOpen: true, visibility: "public" }),
      told("alumni", { canManage: true }),
      told("notes"),
    ]);
    expect(shown.map((entry) => entry.app.id)).toEqual(["alumni", "ledger"]);
    expect(shown.map((entry) => entry.isPrivate)).toEqual([true, false]);
    expect(shown.map((entry) => entry.canManage)).toEqual([true, false]);
    // Built-in apps are the firm's apps, whoever runs them.
    expect(shown.map((entry) => entry.section)).toEqual(["firmwide", "firmwide"]);
  });

  it("shows nothing for an app the membership view did not mention", () => {
    expect(visibleApps(catalog, [])).toEqual([]);
  });
});

describe("the launcher grid", () => {
  it("makes each card one link to its app, under the Apps heading", () => {
    const html = render({
      kind: "ready",
      apps: visibleApps(catalog, [told("alumni", { canOpen: true })]),
    });
    expect(html).toContain('<h2 id="apps-firmwide" class="grid-heading">Apps</h2>');
    expect(html.match(/href="\/apps\/alumni"/g)).toHaveLength(1);
    expect(html).toContain(">alumni app</a></h3>");
    expect(html).not.toContain("/about/alumni");
    expect(html).toContain("Private");
    expect(html).not.toContain("notes app");
  });

  it("lists each shelf in alphabetical order, whatever order the apps arrived in", () => {
    const tiles = visibleApps(catalog, [
      told("notes", { canOpen: true }),
      told("ledger", { canOpen: true }),
      told("alumni", { canOpen: true }),
    ]);
    const html = render({ kind: "ready", apps: tiles });
    const at = (name: string) => html.indexOf(`>${name} app</a>`);
    expect(at("alumni")).toBeGreaterThan(-1);
    expect(at("alumni")).toBeLessThan(at("ledger"));
    expect(at("ledger")).toBeLessThan(at("notes"));
  });

  it("has a labelled search box above the apps", () => {
    const html = render({ kind: "ready", apps: [] });
    expect(html).toContain('<span class="sr-only">Search apps</span>');
    expect(html).toContain('type="search"');
  });

  it("narrows the apps to a search and says how many it found", () => {
    const tiles = visibleApps(catalog, [
      told("alumni", { canOpen: true }),
      told("ledger", { canOpen: true }),
    ]);
    const html = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: tiles }, startingQuery: "LEDG" }),
    );
    expect(html).toContain("ledger app");
    expect(html).not.toContain("alumni app");
    expect(html).toContain("1 app matches.");
  });

  it("says so when a search finds nothing, without hiding the search box", () => {
    const tiles = visibleApps(catalog, [told("alumni", { canOpen: true })]);
    const html = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: tiles }, startingQuery: "zzz" }),
    );
    expect(html).toContain("No apps match “zzz”. Try another word.");
    expect(html).toContain("0 apps match.");
    expect(html).toContain('type="search"');
    expect(html).not.toContain("grid-heading");
  });

  it("gives a card its three dots only when there is something for them to open", () => {
    const tiles = visibleApps(catalog, [told("alumni", { canOpen: true })]);
    const without = render({ kind: "ready", apps: tiles });
    expect(without).not.toContain("More for");
    const withMenu = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: tiles }, onMenu: () => {} }),
    );
    expect(withMenu).toContain('aria-label="More for alumni app"');
    expect(withMenu).toContain('aria-expanded="false"');
  });

  it("tells someone with no apps that none have been shared yet", () => {
    expect(render({ kind: "ready", apps: [] })).toContain("No apps have been shared with you yet.");
  });

  it("offers a plus button for a new app, beside the search and when there are no apps", () => {
    const plus = 'href="/build" aria-label="New app"';
    const tiles = visibleApps(catalog, [told("alumni", { canOpen: true })]);
    expect(render({ kind: "ready", apps: tiles, canMake: true })).toContain(plus);
    const empty = render({ kind: "ready", apps: [], canMake: true });
    expect(empty).toContain("No apps have been shared with you yet.");
    expect(empty).toContain("Use the plus button to make one.");
    expect(empty).toContain(plus);
  });

  it("does not offer it while member apps are switched off, or before a person can use Slice", () => {
    const tiles = visibleApps(catalog, [told("alumni", { canOpen: true })]);
    const states: Parameters<typeof AppGridView>[0]["state"][] = [
      { kind: "ready", apps: tiles },
      { kind: "ready", apps: tiles, canMake: false },
      { kind: "ready", apps: [] },
      { kind: "join" },
      { kind: "error" },
      { kind: "loading" },
    ];
    for (const state of states) {
      expect(render(state)).not.toContain("New app");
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

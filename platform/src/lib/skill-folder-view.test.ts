import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { skillFolders } from "./app-arrange";
import { AppGridView } from "./app-grid-view";
import type { VisibleApp } from "./app-sections";
import { addressWithFolder, folderInAddress } from "./skill-folder-view";

// The launcher's skills in folders (docs/skills.md#folders), with made-up skills.
const tile = (id: string, name: string, extra: Partial<VisibleApp> = {}): VisibleApp => ({
  app: { id, name, description: `About ${name}`, permissions: [], icon: null },
  isPrivate: false,
  canManage: false,
  sections: ["firmwide"],
  href: `/skills/${id}`,
  ...extra,
});
const skill = (id: string, name: string, extra: Partial<VisibleApp> = {}) =>
  tile(id, name, { kind: "skill", ...extra });
const tiles = [
  tile("tracker", "Applicant tracker"),
  skill("swot", "Swot drill", { folder: "strategy", uses: ["training"] }),
  skill("forces", "Forces drill", { folder: "strategy" }),
  skill("house", "House style", { folder: "slice" }),
  skill("loose", "Loose notes"),
];
const state = { kind: "ready" as const, apps: tiles };
const render = (props: Partial<Parameters<typeof AppGridView>[0]> = {}) =>
  renderToStaticMarkup(createElement(AppGridView, { state, ...props }));
const linked = (html: string, name: string) => html.includes(`>${name}</a>`);

describe("gathering skills into folders", () => {
  it("lists the folders in the list's order, Slice first and the unfiled last, leaving out empty ones", () => {
    const folders = skillFolders(tiles.filter((item) => item.kind === "skill"));
    expect(folders.map((folder) => folder.id)).toEqual(["slice", "strategy", "other"]);
    expect(folders[1]!.tiles.map((item) => item.app.name)).toEqual(["Swot drill", "Forces drill"]);
    expect(folders[2]!.name).toBe("Other");
  });

  it("is nothing for no skills", () => {
    expect(skillFolders([])).toEqual([]);
  });
});

describe("the folder in the address", () => {
  it("reads the folder from the address", () => {
    expect(folderInAddress("?folder=strategy")).toBe("strategy");
    expect(folderInAddress("?tab=x")).toBeNull();
  });

  it("opens and closes a folder, keeping the rest of the address and the tab", () => {
    const at = { pathname: "/", search: "?x=1", hash: "#firmwide" };
    expect(addressWithFolder(at, "strategy")).toBe("/?x=1&folder=strategy#firmwide");
    expect(addressWithFolder({ ...at, search: "?folder=strategy" }, null)).toBe("/#firmwide");
    expect(addressWithFolder({ pathname: "/", search: "", hash: "" }, null)).toBe("/");
  });
});

describe("the launcher's skills in folders", () => {
  it("shows a tile for each folder instead of the skills, under Skills, after the apps", () => {
    const html = render();
    expect(linked(html, "Applicant tracker")).toBe(true);
    expect(html).toContain('<h3 id="skills-all" class="app-section-title">Skills</h3>');
    for (const name of ["Slice", "Strategy", "Other"]) expect(linked(html, name)).toBe(true);
    expect(html).toContain('href="?folder=strategy"');
    expect(html).toContain("2 skills");
    expect(html).toContain("The firm&#x27;s own way of doing things.");
    // The skills themselves wait inside their folders.
    for (const name of ["Swot drill", "Forces drill", "House style", "Loose notes"])
      expect(linked(html, name)).toBe(false);
    expect(html.indexOf(">Slice</a>")).toBeLessThan(html.indexOf(">Strategy</a>"));
    expect(html.indexOf(">Strategy</a>")).toBeLessThan(html.indexOf(">Other</a>"));
  });

  it("opens one folder in place, with the way back to every folder", () => {
    const html = render({ startingFolder: "strategy" });
    expect(html).toContain('class="app-section-title folder-heading"');
    expect(html).toContain("All folders</a>");
    expect(html).toContain('href="?"');
    expect(linked(html, "Swot drill")).toBe(true);
    expect(linked(html, "Forces drill")).toBe(true);
    expect(linked(html, "House style")).toBe(false);
    expect(linked(html, "Loose notes")).toBe(false);
  });

  it("shows the folders when the folder asked for has no skills here", () => {
    const html = render({ startingFolder: "finance" });
    expect(html).not.toContain("All folders");
    expect(linked(html, "Strategy")).toBe(true);
  });

  it("shows matching skills, each naming its folder, while searching", () => {
    const html = render({ startingQuery: "drill" });
    expect(linked(html, "Swot drill")).toBe(true);
    expect(linked(html, "Forces drill")).toBe(true);
    expect(html).not.toContain('href="?folder=strategy"');
    expect(html.match(/In the folder <\/span>Strategy/g)).toHaveLength(2);
  });

  it("shows skills, not folders, while a use case narrows them", () => {
    const html = render({ startingUses: ["training"] });
    expect(linked(html, "Swot drill")).toBe(true);
    expect(html).not.toContain("All folders");
    expect(html).not.toContain('href="?folder=strategy"');
  });

  it("shows skills as cards, as before, when none is in a folder", () => {
    const loose = [tile("tracker", "Applicant tracker"), skill("loose", "Loose notes")];
    const html = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: loose } }),
    );
    expect(linked(html, "Loose notes")).toBe(true);
    expect(html).not.toContain("?folder=");
    expect(html).not.toContain("In the folder");
  });

  it("leaves folders to the grouping by app or skill; the others list skills as cards", () => {
    const html = render({ startingGroup: "none" });
    expect(linked(html, "House style")).toBe(true);
    expect(html).toContain("In the folder </span>Slice");
    expect(html).not.toContain('href="?folder=slice"');
  });
});

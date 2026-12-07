import { describe, expect, it } from "vitest";
import type { AppView } from "../membership/contracts";
import {
  browse,
  builtInSections,
  isUnlisted,
  memberSections,
  TABS,
  type SectionId,
  type TabId,
  type VisibleApp,
} from "./app-sections";

const tile = (name: string, sections: SectionId[], description = ""): VisibleApp => ({
  app: {
    id: name.toLowerCase().replace(/\W+/g, "-"),
    name,
    description,
    permissions: [],
    icon: "",
  },
  isPrivate: false,
  canManage: false,
  sections,
});
const told = (overrides: Partial<AppView> = {}): AppView => ({
  id: "notes",
  canOpen: true,
  canManage: false,
  canEdit: false,
  role: "viewer",
  visibility: "private",
  managers: [],
  owners: [],
  ...overrides,
});
const owned = { canManage: true, canEdit: true, role: "owner" as const };

describe("which lists a member's app is on", () => {
  it("is yours when you are one of its owners", () => {
    expect(memberSections(told(owned))).toEqual(["yours"]);
  });

  it("is yours and the firm's when you own it and it is open to everyone", () => {
    expect(memberSections(told({ ...owned, visibility: "public" }))).toEqual(["yours", "firmwide"]);
  });

  it("is the firm's when it is open to everyone and someone else owns it", () => {
    expect(memberSections(told({ visibility: "public", role: null }))).toEqual(["firmwide"]);
    expect(memberSections(told({ visibility: "public", canEdit: true, role: "editor" }))).toEqual([
      "firmwide",
    ]);
  });

  it("is shared with you when it is private and someone else owns it", () => {
    expect(memberSections(told())).toEqual(["shared"]);
    expect(memberSections(told({ canEdit: true, role: "editor" }))).toEqual(["shared"]);
  });

  it("is not shared with a Slice admin nobody put on it, who is told about it all the same", () => {
    const admin = { canManage: true, canEdit: true, role: null };
    expect(isUnlisted(told(admin))).toBe(true);
    // Being put on it, in any role, is what puts it on a list.
    expect(isUnlisted(told())).toBe(false);
    expect(isUnlisted(told({ canEdit: true, role: "editor" }))).toBe(false);
    expect(isUnlisted(told(owned))).toBe(false);
    // An app open to everyone is one of the firm's, for an admin as for anyone.
    expect(isUnlisted(told({ ...admin, visibility: "public" }))).toBe(false);
  });
});

describe("which lists a built-in app is on", () => {
  it("is the firm's for everyone who can open it", () => {
    expect(builtInSections(told({ role: null }))).toEqual(["firmwide"]);
    expect(builtInSections(told({ role: "viewer" }))).toEqual(["firmwide"]);
  });

  it("is yours as well when you are named as one of its owners", () => {
    expect(builtInSections(told(owned))).toEqual(["yours", "firmwide"]);
  });

  it("is not yours for a Slice admin who runs it without being named", () => {
    expect(builtInSections(told({ canManage: true, canEdit: true, role: null }))).toEqual([
      "firmwide",
    ]);
  });
});

describe("the tabs", () => {
  const tiles = [
    tile("Zebra", ["firmwide"]),
    tile("notes", ["yours"], "Shared notes for the team"),
    tile("Example app", ["yours", "firmwide"], "Find Slice example"),
    tile("Deal tracker", ["shared"]),
    tile("Budget", ["yours"]),
  ];
  const names = (id: TabId, list = tiles, query = "") =>
    browse(list, query)
      .find((tab) => tab.id === id)!
      .tiles.map((item) => item.app.name);

  it("come in a fixed order: everything, yours, the firm's, then shared with you", () => {
    expect(TABS.map((tab) => tab.title)).toEqual([
      "All apps",
      "Your apps",
      "Slice apps",
      "Shared with you",
    ]);
    expect(browse(tiles).map((tab) => tab.id)).toEqual(["all", "yours", "firmwide", "shared"]);
  });

  it("list their apps alphabetically, ignoring capitals", () => {
    expect(names("yours")).toEqual(["Budget", "Example app", "notes"]);
    expect(names("firmwide")).toEqual(["Example app", "Zebra"]);
    expect(names("shared")).toEqual(["Deal tracker"]);
  });

  it("show an app on every list it is on, and once under all apps", () => {
    expect(names("all")).toEqual(["Budget", "Deal tracker", "Example app", "notes", "Zebra"]);
  });

  it("leave out the private apps a Slice admin is not on, unless they are asked for", () => {
    const withTheirs = [...tiles, { ...tile("Payroll", []), unlisted: true }];
    for (const id of ["all", "yours", "firmwide", "shared"] as const)
      expect(names(id, withTheirs)).not.toContain("Payroll");
    // A search does not find one either.
    expect(names("all", withTheirs, "payroll")).toEqual([]);
    const asked = (id: TabId, query = "") =>
      browse(withTheirs, query, { unlisted: true })
        .find((tab) => tab.id === id)!
        .tiles.map((item) => item.app.name);
    expect(asked("all")).toEqual([
      "Budget",
      "Deal tracker",
      "Example app",
      "notes",
      "Payroll",
      "Zebra",
    ]);
    expect(asked("all", "payroll")).toEqual(["Payroll"]);
    // Nobody shared it with them, so it is not under Shared with you.
    expect(asked("shared")).toEqual(["Deal tracker"]);
  });

  it("keep a tab that has nothing on it, so it can say so", () => {
    expect(names("shared", [tile("Zebra", ["firmwide"])])).toEqual([]);
    expect(browse([]).map((tab) => tab.tiles.length)).toEqual([0, 0, 0, 0]);
  });

  it("do not change the list they were given", () => {
    const before = tiles.map((item) => item.app.name);
    browse(tiles);
    expect(tiles.map((item) => item.app.name)).toEqual(before);
  });
});

describe("searching the tabs", () => {
  const tiles = [
    tile("Notes", ["yours"], "Shared notes for the team"),
    tile("Example app", ["firmwide"], "Find Slice example"),
    tile("Deal tracker", ["shared"], "Follow each deal"),
  ];
  const found = (query: string, id: TabId = "all") =>
    browse(tiles, query)
      .find((tab) => tab.id === id)!
      .tiles.map((item) => item.app.name);

  it("matches the name in any case", () => {
    expect(found("EXAMPLE")).toEqual(["Example app"]);
  });

  it("matches the description as well", () => {
    expect(found("team")).toEqual(["Notes"]);
  });

  it("needs every word typed, in any order", () => {
    expect(found("app example")).toEqual(["Example app"]);
    expect(found("example deal")).toEqual([]);
  });

  it("treats an empty or blank search as no search", () => {
    expect(found("")).toHaveLength(3);
    expect(found("   ")).toHaveLength(3);
  });

  it("narrows every tab, so each says how many of its apps match", () => {
    expect(browse(tiles, "deal").map((tab) => tab.tiles.length)).toEqual([1, 0, 0, 1]);
    expect(found("deal", "shared")).toEqual(["Deal tracker"]);
  });
});

describe("skills inside the tabs", () => {
  const skill = (name: string, sections: SectionId[], description = ""): VisibleApp => ({
    ...tile(name, sections, description),
    kind: "skill",
  });
  const tiles = [
    tile("Notes", ["yours"]),
    skill("Slice slides", ["yours", "firmwide"], "Build a deck the Slice way"),
    skill("Interview guide", ["shared"]),
    tile("Zebra", ["firmwide"]),
  ];
  const names = (list: readonly VisibleApp[]) => list.map((item) => item.app.name);
  const of = (id: TabId, query = "") => {
    const tab = browse(tiles, query).find((item) => item.id === id)!;
    return { apps: names(tab.tiles), skills: names(tab.skills) };
  };

  it("are a section of each tab they belong to, apart from its apps", () => {
    expect(of("yours")).toEqual({ apps: ["Notes"], skills: ["Slice slides"] });
    expect(of("firmwide")).toEqual({ apps: ["Zebra"], skills: ["Slice slides"] });
    expect(of("shared")).toEqual({ apps: [], skills: ["Interview guide"] });
  });

  it("are all under all apps, each once, in alphabetical order", () => {
    expect(of("all")).toEqual({
      apps: ["Notes", "Zebra"],
      skills: ["Interview guide", "Slice slides"],
    });
  });

  it("have no tab of their own", () => {
    expect(TABS.map((tab) => tab.id)).not.toContain("skills");
  });

  it("are narrowed by a search with the apps", () => {
    expect(of("all", "deck")).toEqual({ apps: [], skills: ["Slice slides"] });
    expect(of("yours", "notes")).toEqual({ apps: ["Notes"], skills: [] });
  });

  it("leave a tab with no skills an empty section", () => {
    expect(browse([tile("Notes", ["yours"])]).map((tab) => tab.skills)).toEqual([[], [], [], []]);
  });
});

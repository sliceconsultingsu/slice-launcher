import { describe, expect, it } from "vitest";
import type { AppView } from "../membership/contracts";
import {
  browse,
  builtInSections,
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
    // A Slice admin may manage it without being one of its owners.
    expect(memberSections(told({ canManage: true, canEdit: true, role: null }))).toEqual([
      "shared",
    ]);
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
    tile("Alumni directory", ["yours", "firmwide"], "Find Slice alumni"),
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
      "Skills",
    ]);
    expect(browse(tiles).map((tab) => tab.id)).toEqual([
      "all",
      "yours",
      "firmwide",
      "shared",
      "skills",
    ]);
  });

  it("list their apps alphabetically, ignoring capitals", () => {
    expect(names("yours")).toEqual(["Alumni directory", "Budget", "notes"]);
    expect(names("firmwide")).toEqual(["Alumni directory", "Zebra"]);
    expect(names("shared")).toEqual(["Deal tracker"]);
  });

  it("show an app on every list it is on, and once under all apps", () => {
    expect(names("all")).toEqual(["Alumni directory", "Budget", "Deal tracker", "notes", "Zebra"]);
  });

  it("keep a tab that has nothing on it, so it can say so", () => {
    expect(names("shared", [tile("Zebra", ["firmwide"])])).toEqual([]);
    expect(browse([]).map((tab) => tab.tiles.length)).toEqual([0, 0, 0, 0, 0]);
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
    tile("Alumni directory", ["firmwide"], "Find Slice alumni"),
    tile("Deal tracker", ["shared"], "Follow each deal"),
  ];
  const found = (query: string, id: TabId = "all") =>
    browse(tiles, query)
      .find((tab) => tab.id === id)!
      .tiles.map((item) => item.app.name);

  it("matches the name in any case", () => {
    expect(found("ALUMNI")).toEqual(["Alumni directory"]);
  });

  it("matches the description as well", () => {
    expect(found("team")).toEqual(["Notes"]);
  });

  it("needs every word typed, in any order", () => {
    expect(found("directory alumni")).toEqual(["Alumni directory"]);
    expect(found("alumni deal")).toEqual([]);
  });

  it("treats an empty or blank search as no search", () => {
    expect(found("")).toHaveLength(3);
    expect(found("   ")).toHaveLength(3);
  });

  it("narrows every tab, so each says how many of its apps match", () => {
    expect(browse(tiles, "deal").map((tab) => tab.tiles.length)).toEqual([1, 0, 0, 1, 0]);
    expect(found("deal", "shared")).toEqual(["Deal tracker"]);
  });
});

describe("skills among the tabs", () => {
  const tiles = [
    tile("Notes", ["yours"]),
    tile("Slice slides", ["skills"], "Build a deck the Slice way"),
    tile("Interview guide", ["skills"]),
  ];
  const names = (id: TabId, query = "") =>
    browse(tiles, query)
      .find((tab) => tab.id === id)!
      .tiles.map((item) => item.app.name);

  it("have a tab of their own, in alphabetical order", () => {
    expect(names("skills")).toEqual(["Interview guide", "Slice slides"]);
  });

  it("are not among the apps: all apps holds apps only", () => {
    expect(names("all")).toEqual(["Notes"]);
    expect(names("yours")).toEqual(["Notes"]);
  });

  it("are found by a search, which counts them on their own tab", () => {
    expect(names("skills", "deck")).toEqual(["Slice slides"]);
    expect(names("all", "deck")).toEqual([]);
  });
});

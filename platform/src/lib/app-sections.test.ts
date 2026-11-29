import { describe, expect, it } from "vitest";
import type { AppView } from "../membership/contracts";
import { memberSection, SECTIONS, shelve, type SectionId, type VisibleApp } from "./app-sections";

const tile = (name: string, section: SectionId, description = ""): VisibleApp => ({
  app: {
    id: name.toLowerCase().replace(/\W+/g, "-"),
    name,
    description,
    permissions: [],
    icon: "",
  },
  isPrivate: false,
  canManage: false,
  section,
});
const told = (overrides: Partial<AppView> = {}): AppView => ({
  id: "notes",
  canOpen: true,
  canManage: false,
  visibility: "private",
  managers: [],
  ...overrides,
});
const settings = (managers: string[]) => ({
  id: "notes",
  visibility: "private" as const,
  managers,
  people: [],
});

describe("which shelf a member's app sits on", () => {
  it("is yours when you are one of the people who run it, even when it is open to everyone", () => {
    expect(memberSection(told({ canManage: true, settings: settings(["me"]) }), "me")).toBe(
      "yours",
    );
    expect(
      memberSection(
        told({ canManage: true, visibility: "public", settings: settings(["ana", "me"]) }),
        "me",
      ),
    ).toBe("yours");
  });

  it("is the firm's when it is open to everyone and someone else runs it", () => {
    expect(memberSection(told({ visibility: "public" }), "me")).toBe("firmwide");
  });

  it("is shared with you when it is private and someone else runs it", () => {
    expect(memberSection(told(), "me")).toBe("shared");
    expect(memberSection(told({ canManage: true, settings: settings(["ana"]) }), "me")).toBe(
      "shared",
    );
  });
});

describe("the shelves", () => {
  const tiles = [
    tile("Zebra", "firmwide"),
    tile("notes", "yours", "Shared notes for the team"),
    tile("Alumni directory", "firmwide", "Find Slice alumni"),
    tile("Deal tracker", "shared"),
    tile("Budget", "yours"),
  ];

  it("come in a fixed order: yours, the firm's, then shared with you", () => {
    expect(SECTIONS.map((section) => section.title)).toEqual([
      "Your apps",
      "Apps",
      "Shared with you",
    ]);
    expect(shelve(tiles).map((shelf) => shelf.id)).toEqual(["yours", "firmwide", "shared"]);
  });

  it("list their apps alphabetically, ignoring capitals", () => {
    const [yours, firmwide] = shelve(tiles);
    expect(yours.tiles.map((item) => item.app.name)).toEqual(["Budget", "notes"]);
    expect(firmwide.tiles.map((item) => item.app.name)).toEqual(["Alumni directory", "Zebra"]);
  });

  it("leave out a shelf with nothing on it", () => {
    expect(shelve([tile("Zebra", "firmwide")]).map((shelf) => shelf.id)).toEqual(["firmwide"]);
    expect(shelve([])).toEqual([]);
  });

  it("put every app on exactly one shelf", () => {
    const names = shelve(tiles).flatMap((shelf) => shelf.tiles.map((item) => item.app.name));
    expect(names.sort()).toEqual(tiles.map((item) => item.app.name).sort());
  });

  it("do not change the list they were given", () => {
    const before = tiles.map((item) => item.app.name);
    shelve(tiles);
    expect(tiles.map((item) => item.app.name)).toEqual(before);
  });
});

describe("searching the shelves", () => {
  const tiles = [
    tile("Notes", "yours", "Shared notes for the team"),
    tile("Alumni directory", "firmwide", "Find Slice alumni"),
    tile("Deal tracker", "shared", "Follow each deal"),
  ];
  const found = (query: string) =>
    shelve(tiles, query).flatMap((shelf) => shelf.tiles.map((item) => item.app.name));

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

  it("drops the shelves a search empties", () => {
    expect(shelve(tiles, "deal").map((shelf) => shelf.id)).toEqual(["shared"]);
  });
});

import { describe, expect, it } from "vitest";
import type { UseCaseId } from "../membership/use-cases";
import {
  GROUPS,
  groupTiles,
  isGroup,
  isSort,
  SORTS,
  sortTiles,
  usesAmong,
  withUses,
} from "./app-arrange";
import type { VisibleApp } from "./app-sections";

const owner = (id: string, name: string) => ({ id, name, title: "" });
const tile = (name: string, extra: Partial<VisibleApp> = {}): VisibleApp => ({
  app: {
    id: name.toLowerCase().replace(/\W+/g, "-"),
    name,
    description: "",
    permissions: [],
    icon: "",
  },
  isPrivate: false,
  canManage: false,
  sections: ["firmwide"],
  ...extra,
});
const uses = (...ids: UseCaseId[]) => ({ uses: ids });
const names = (tiles: readonly VisibleApp[]) => tiles.map((item) => item.app.name);

describe("the order of the apps", () => {
  const tiles = [
    tile("Zebra", { updatedAt: "2026-12-01T10:00:00Z" }),
    tile("budget", { updatedAt: "2026-12-05T10:00:00Z" }),
    tile("Example app"),
    tile("Alumni list", { updatedAt: "2026-11-02T10:00:00Z" }),
  ];

  it("offers name first, then last updated and most used by you", () => {
    expect(SORTS.map((item) => item.label)).toEqual(["Name", "Last updated", "Most used by you"]);
    expect(isSort("updated")).toBe(true);
    expect(isSort("newest")).toBe(false);
    expect(isSort(undefined)).toBe(false);
  });

  it("is by name, ignoring capitals, and leaves the list it was given alone", () => {
    expect(names(sortTiles(tiles, "name"))).toEqual([
      "Alumni list",
      "budget",
      "Example app",
      "Zebra",
    ]);
    expect(names(tiles)[0]).toBe("Zebra");
  });

  it("puts the newest change first, and an app that does not say when it changed last", () => {
    expect(names(sortTiles(tiles, "updated"))).toEqual([
      "budget",
      "Zebra",
      "Alumni list",
      "Example app",
    ]);
  });

  it("puts the app a person spent longest in first, and the rest by name", () => {
    const used = { zebra: 600, "alumni-list": 4000 };
    expect(names(sortTiles(tiles, "used", used))).toEqual([
      "Alumni list",
      "Zebra",
      "budget",
      "Example app",
    ]);
    // Before a person's use has been read, the apps are by name.
    expect(names(sortTiles(tiles, "used"))).toEqual(names(sortTiles(tiles, "name")));
  });
});

describe("narrowing the apps to a use case", () => {
  const tiles = [
    tile("Applicant tracker", uses("recruiting")),
    tile("Alumni match", uses("recruiting", "alumni")),
    tile("Deck checker", uses("client-work", "training")),
    tile("Example app"),
  ];

  it("offers only the use cases some app has, in the list's order", () => {
    expect(usesAmong(tiles).map((item) => item.name)).toEqual([
      "Recruiting",
      "Client work",
      "Alumni",
      "Training",
    ]);
    expect(usesAmong([tile("Example app")])).toEqual([]);
  });

  it("keeps an app that has any of the use cases picked, and every app when none is", () => {
    expect(names(withUses(tiles, ["alumni"]))).toEqual(["Alumni match"]);
    expect(names(withUses(tiles, ["alumni", "training"]))).toEqual([
      "Alumni match",
      "Deck checker",
    ]);
    expect(withUses(tiles, [])).toHaveLength(4);
  });
});

describe("grouping the apps", () => {
  const riley = owner("riley", "Riley Example");
  const noor = owner("noor", "Noor Example");
  const tiles = [
    tile("Alumni match", { ...uses("recruiting", "alumni"), owners: [noor] }),
    tile("Applicant tracker", { ...uses("recruiting"), owners: [riley, noor] }),
    tile("Case guide", { kind: "skill", ...uses("training"), owners: [riley] }),
    tile("Example app"),
  ];
  const shape = (groups: ReturnType<typeof groupTiles>) =>
    groups.map((group) => [group.title, names(group.tiles)]);

  it("offers app or skill first, which is how the launcher starts", () => {
    expect(GROUPS.map((item) => item.label)).toEqual([
      "App or skill",
      "Use case",
      "Owner",
      "Nothing",
    ]);
    expect(isGroup("owner")).toBe(true);
    expect(isGroup("team")).toBe(false);
  });

  it("puts the apps first with no heading, then the skills under Skills", () => {
    expect(shape(groupTiles(tiles, "kind"))).toEqual([
      ["", ["Alumni match", "Applicant tracker", "Example app"]],
      ["Skills", ["Case guide"]],
    ]);
    expect(groupTiles(tiles, "kind").map((group) => group.key)).toEqual(["apps", "skills"]);
    // A group with nothing in it is left out.
    expect(shape(groupTiles([tiles[2]!], "kind"))).toEqual([["Skills", ["Case guide"]]]);
  });

  it("puts an app under each of its use cases, in the list's order, and the untagged last", () => {
    expect(shape(groupTiles(tiles, "use"))).toEqual([
      ["Recruiting", ["Alumni match", "Applicant tracker"]],
      ["Alumni", ["Alumni match"]],
      ["Training", ["Case guide"]],
      ["No use case", ["Example app"]],
    ]);
  });

  it("puts an app under each of its owners, the person looking first, and the unnamed last", () => {
    expect(shape(groupTiles(tiles, "owner", "riley"))).toEqual([
      ["You", ["Applicant tracker", "Case guide"]],
      ["Noor Example", ["Alumni match", "Applicant tracker"]],
      ["No owner named", ["Example app"]],
    ]);
    // Someone who owns none of them sees the owners by name.
    expect(groupTiles(tiles, "owner", "sam").map((group) => group.title)).toEqual([
      "Noor Example",
      "Riley Example",
      "No owner named",
    ]);
  });

  it("keeps the order it was given inside each group, and makes one group of nothing", () => {
    const newest = sortTiles(
      [
        tile("Old", { ...uses("alumni"), updatedAt: "2026-11-01T00:00:00Z" }),
        tile("New", { ...uses("alumni"), updatedAt: "2026-12-01T00:00:00Z" }),
      ],
      "updated",
    );
    expect(shape(groupTiles(newest, "use"))).toEqual([["Alumni", ["New", "Old"]]]);
    expect(shape(groupTiles(tiles, "none"))).toEqual([
      ["", ["Alumni match", "Applicant tracker", "Case guide", "Example app"]],
    ]);
    expect(groupTiles([], "none")).toEqual([]);
  });
});

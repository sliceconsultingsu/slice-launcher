import { describe, expect, it } from "vitest";
import type { AppView } from "../membership/contracts";
import {
  browse,
  builtInSections,
  byPerson,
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
});

describe("which lists someone else's app is on for a Slice admin", () => {
  // A Slice admin can run every app without being named on it. That does not make it theirs.
  const admin = { canManage: true, canEdit: true };

  it("is only with the other people's apps when it is private and they were not given it", () => {
    expect(memberSections(told({ ...admin, role: null }))).toEqual(["others"]);
  });

  it("is shared with them too when its owner named them on it", () => {
    expect(memberSections(told({ ...admin, role: "viewer" }))).toEqual(["shared", "others"]);
    expect(memberSections(told({ ...admin, role: "editor" }))).toEqual(["shared", "others"]);
  });

  it("is with the Slice apps too when it is open to everyone", () => {
    expect(memberSections(told({ ...admin, role: null, visibility: "public" }))).toEqual([
      "firmwide",
      "others",
    ]);
  });

  it("is theirs, and not other people's, when they are named as one of its owners", () => {
    expect(memberSections(told({ ...admin, role: "owner" }))).toEqual(["yours"]);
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

  describe("for a Slice admin who runs it without being named", () => {
    const admin = { canManage: true, canEdit: true, role: null };
    const owners = [{ id: "dana", name: "Dana", title: "" }];

    it("is the firm's and nobody else's while no owner is named on it", () => {
      expect(builtInSections(told(admin))).toEqual(["firmwide"]);
      expect(builtInSections(told({ ...admin, visibility: "public" }))).toEqual(["firmwide"]);
    });

    it("is only with the other people's apps when it is private and has an owner", () => {
      expect(builtInSections(told({ ...admin, owners }))).toEqual(["others"]);
    });

    it("stays with the Slice apps when it is open to everyone or they were named on it", () => {
      expect(builtInSections(told({ ...admin, owners, visibility: "public" }))).toEqual([
        "firmwide",
        "others",
      ]);
      expect(builtInSections(told({ ...admin, owners, role: "viewer" }))).toEqual([
        "firmwide",
        "others",
      ]);
    });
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
      "Other people's apps",
    ]);
    // The last is left out for anyone with no app on it, which is everyone but a Slice admin.
    expect(browse(tiles).map((tab) => tab.id)).toEqual(["all", "yours", "firmwide", "shared"]);
  });

  describe("for a Slice admin, who has other people's apps", () => {
    const withOthers = [
      ...tiles,
      tile("Ledger", ["others"], "Someone's private books"),
      tile("Handbook", ["firmwide", "others"]),
    ];

    it("end with a tab of other people's apps", () => {
      expect(TABS.at(-1)).toEqual({ id: "others", title: "Other people's apps" });
      expect(browse(withOthers).map((tab) => tab.id)).toEqual([
        "all",
        "yours",
        "firmwide",
        "shared",
        "others",
      ]);
      expect(names("others", withOthers)).toEqual(["Handbook", "Ledger"]);
    });

    it("leave an app that is only other people's out of all apps", () => {
      expect(names("all", withOthers)).toEqual([
        "Budget",
        "Deal tracker",
        "Example app",
        "Handbook",
        "notes",
        "Zebra",
      ]);
    });

    it("keep that tab while a search finds nothing on it", () => {
      expect(names("others", withOthers, "zebra")).toEqual([]);
      expect(names("others", withOthers, "books")).toEqual(["Ledger"]);
      expect(names("all", withOthers, "books")).toEqual([]);
    });
  });

  it("list their apps alphabetically, ignoring capitals", () => {
    expect(names("yours")).toEqual(["Budget", "Example app", "notes"]);
    expect(names("firmwide")).toEqual(["Example app", "Zebra"]);
    expect(names("shared")).toEqual(["Deal tracker"]);
  });

  it("show an app on every list it is on, and once under all apps", () => {
    expect(names("all")).toEqual(["Budget", "Deal tracker", "Example app", "notes", "Zebra"]);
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

describe("other people's apps, grouped by person", () => {
  const person = (id: string, name: string, made = false) => ({
    id,
    name,
    title: "",
    ...(made ? { made: true as const } : {}),
  });
  const of = (name: string, owners: ReturnType<typeof person>[], kind?: "skill"): VisibleApp => ({
    ...tile(name, ["others"]),
    owners,
    ...(kind ? { kind } : {}),
  });
  const shape = (tiles: VisibleApp[]) =>
    byPerson(tiles).map((group) => ({
      person: group.person?.name ?? null,
      apps: group.tiles.map((item) => item.app.name),
      skills: group.skills.map((item) => item.app.name),
    }));

  it("lists people in alphabetical order, each with their apps and their skills", () => {
    expect(
      shape([
        of("Ledger", [person("max", "Max")]),
        of("Field notes", [person("ana", "ana")]),
        of("Interview guide", [person("max", "Max")], "skill"),
      ]),
    ).toEqual([
      { person: "ana", apps: ["Field notes"], skills: [] },
      { person: "Max", apps: ["Ledger"], skills: ["Interview guide"] },
    ]);
  });

  it("puts an app once, under whoever started it, or the first owner by name", () => {
    expect(
      shape([
        of("Ledger", [person("ana", "Ana"), person("max", "Max", true)]),
        of("Budget", [person("zoe", "Zoe"), person("ana", "Ana")]),
      ]),
    ).toEqual([
      { person: "Ana", apps: ["Budget"], skills: [] },
      { person: "Max", apps: ["Ledger"], skills: [] },
    ]);
  });

  it("puts the apps with no owner named last", () => {
    expect(
      shape([of("Orphan", []), tile("Loose", ["others"]), of("Ledger", [person("max", "Max")])]),
    ).toEqual([
      { person: "Max", apps: ["Ledger"], skills: [] },
      { person: null, apps: ["Orphan", "Loose"], skills: [] },
    ]);
  });
});

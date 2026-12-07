import { describe, expect, it } from "vitest";
import type { AppSettings, AppView } from "../membership/contracts";
import { startingDraft } from "./app-manage-model";
import {
  historyRows,
  memberLauncherApp,
  memberTiles,
  publicNote,
  publicRule,
  skillTiles,
  toolsWaitingForAdmin,
  waitingForAdmin,
} from "./member-app-model";

const manage = {
  powers: [{ id: "edit", label: "Edit notes" }],
  liveVersion: 1 as number | null,
  preview: null as number | null,
  latest: 1,
  publicApproved: false,
  publicRequestedBy: null as string | null,
  tools: null as { digest: string; count: number; approved: boolean } | null,
  brief: null as { audience: "me" | "team" | "everyone"; saves: boolean } | null,
};
/** Someone the app is shared with as a viewer, unless a test says otherwise. */
const told = (id: string, overrides: Partial<AppView> = {}): AppView => ({
  id,
  canOpen: true,
  canManage: false,
  canEdit: overrides.canManage ?? false,
  role: "viewer",
  visibility: "private",
  managers: ["Ana"],
  owners: [{ id: "ana", name: "Ana", title: "" }],
  member: { name: `${id} app`, description: `About ${id}`, live: true },
  ...overrides,
});
const builtIn: AppView = {
  id: "example",
  canOpen: true,
  canManage: true,
  canEdit: true,
  role: null,
  visibility: "public",
  managers: [],
  owners: [],
};

describe("tiles for apps members made", () => {
  it("opens a live app on Slice OS, under its bar", () => {
    const tiles = memberTiles([builtIn, told("notes")], "slice.example");
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({
      app: { id: "notes", name: "notes app", description: "About notes" },
      isPrivate: true,
      href: "/build/notes",
    });
    // An app with no icon of its own has none here: its card draws a tile from its name.
    expect(tiles[0].app.icon).toBeNull();
  });

  it("shows an offline app without a way to open it", () => {
    const [tile] = memberTiles(
      [told("notes", { member: { name: "Notes", description: "", live: false } })],
      "slice.example",
    );
    expect(tile).toMatchObject({ href: null, unavailable: "Offline" });
  });

  it("lets someone who manages an app open its preview before anything is live", () => {
    // A Slice admin, not named on it: the app itself, at its address.
    const draft = told("notes", {
      canManage: true,
      role: null,
      member: {
        name: "Notes",
        description: "",
        live: false,
        manage: { ...manage, liveVersion: null, preview: 1 },
      },
    });
    expect(memberTiles([draft], "slice.example")[0]).toMatchObject({
      href: "/build/notes",
    });
    expect(memberTiles([draft], "slice.example")[0]).not.toHaveProperty("unavailable");
  });

  it("opens an app this person owns in its workspace, built or not", () => {
    const mine = {
      id: "notes",
      visibility: "private" as const,
      managers: ["me"],
      editors: [],
      people: [],
    };
    const tile = (managing: Partial<typeof manage>, live = false) =>
      memberTiles(
        [
          told("notes", {
            canManage: true,
            role: "owner",
            settings: mine,
            member: { name: "Notes", description: "", live, manage: { ...manage, ...managing } },
          }),
        ],
        "slice.example",
      )[0];
    // Live, or with a preview: the workspace shows it, and the card says nothing more.
    expect(tile({}, true)).toMatchObject({ sections: ["yours"], href: "/build/notes" });
    expect(tile({}, true)).not.toHaveProperty("standing");
    expect(tile({ liveVersion: null, preview: 1 })).not.toHaveProperty("standing");
    // Nothing published yet, and taken offline: still opens, and the card says where it stands.
    expect(tile({ liveVersion: null, latest: 0 })).toMatchObject({
      href: "/build/notes",
      standing: "Not built yet",
    });
    expect(tile({ liveVersion: null, latest: 2 })).toMatchObject({
      href: "/build/notes",
      standing: "Offline",
    });
    expect(tile({ liveVersion: null, latest: 2 })).not.toHaveProperty("unavailable");
  });

  it("opens an app this person edits in its workspace too, on the shelf of what was shared", () => {
    const tile = (overrides: Partial<AppView>, managing: Partial<typeof manage> = {}) =>
      memberTiles(
        [
          told("notes", {
            canEdit: true,
            role: "editor",
            member: {
              name: "Notes",
              description: "",
              live: managing.liveVersion !== null,
              manage: { ...manage, ...managing },
            },
            ...overrides,
          }),
        ],
        "slice.example",
      )[0];
    expect(tile({})).toMatchObject({
      sections: ["shared"],
      href: "/build/notes",
      canManage: false,
    });
    expect(tile({ visibility: "public" })).toMatchObject({
      sections: ["firmwide"],
      href: "/build/notes",
    });
    // Their owner has not built it yet: it still opens, and the card says so.
    expect(tile({}, { liveVersion: null, latest: 0 })).toMatchObject({
      href: "/build/notes",
      standing: "Not built yet",
    });
  });

  it("opens every other app in the same place, for a Slice admin and for someone it is shared with", () => {
    // A Slice admin nobody put on a private app is told about it, and it is kept off their lists.
    const theirs = {
      id: "notes",
      visibility: "private" as const,
      managers: ["ana"],
      editors: [],
      people: [],
    };
    const [tile] = memberTiles(
      [
        told("notes", {
          canManage: true,
          role: null,
          settings: theirs,
          member: { name: "Notes", description: "", live: true, manage },
        }),
      ],
      "slice.example",
    );
    expect(tile).toMatchObject({ sections: [], unlisted: true, href: "/build/notes" });
    // Someone who can only open it gets the same address, and nothing while it is offline.
    const viewer = (live: boolean) =>
      memberTiles(
        [told("notes", { member: { name: "Notes", description: "", live } })],
        "slice.example",
      )[0];
    expect(viewer(true).href).toBe("/build/notes");
    expect(viewer(false)).toMatchObject({ href: null, unavailable: "Offline" });
  });

  it("puts each app on its lists: yours, the firm's, or shared with you", () => {
    const mine = {
      id: "mine",
      visibility: "private" as const,
      managers: ["me"],
      editors: [],
      people: [],
    };
    const shelf = (view: AppView) => memberTiles([view], "slice.example")[0].sections;
    const owned = { canManage: true, role: "owner" as const, settings: mine };
    expect(shelf(told("mine", owned))).toEqual(["yours"]);
    // Open to everyone and owned by you is yours and one of the firm's.
    expect(shelf(told("mine", { ...owned, visibility: "public" }))).toEqual(["yours", "firmwide"]);
    expect(shelf(told("notes", { visibility: "public", role: null }))).toEqual(["firmwide"]);
    expect(shelf(told("notes"))).toEqual(["shared"]);
    // A Slice admin, who may change an app's settings without being one of its owners: nobody
    // shared it with them, so it is on no list, and it is marked so they can ask for it.
    const theirs = { ...mine, managers: ["ana"] };
    const admins = told("notes", { canManage: true, role: null, settings: theirs });
    expect(shelf(admins)).toEqual([]);
    expect(memberTiles([admins], "slice.example")[0].unlisted).toBe(true);
    expect(memberTiles([told("notes")], "slice.example")[0].unlisted).toBeUndefined();
    // Once it is open to everyone it is one of the firm's for them too.
    expect(shelf({ ...admins, visibility: "public" })).toEqual(["firmwide"]);
  });

  it("says whether the person manages the app, so the card can offer its settings", () => {
    const tiles = (view: AppView) => memberTiles([view], "slice.example")[0].canManage;
    expect(tiles(told("notes"))).toBe(false);
    expect(tiles(told("notes", { canManage: true }))).toBe(true);
  });

  it("shows nothing while member apps are switched off", () => {
    expect(memberTiles([told("notes")], null)).toEqual([]);
  });

  it("sorts by name", () => {
    const tiles = memberTiles(
      [
        told("b", { member: { name: "Zebra", description: "", live: true } }),
        told("a", { member: { name: "apple", description: "", live: true } }),
      ],
      "slice.example",
    );
    expect(tiles.map((tile) => tile.app.name)).toEqual(["apple", "Zebra"]);
  });

  it("lists for a Slice admin the apps waiting for their OK", () => {
    const apps = [
      told("notes", {
        canManage: true,
        member: {
          name: "Notes",
          description: "",
          live: true,
          manage: { ...manage, publicRequestedBy: "Ana" },
        },
      }),
      told("ledger", {
        canManage: true,
        member: { name: "Ledger", description: "", live: true, manage },
      }),
    ];
    expect(waitingForAdmin(apps, true)).toEqual([{ id: "notes", name: "Notes", by: "Ana" }]);
    expect(waitingForAdmin(apps, false)).toEqual([]);
  });
});

describe("the rows of an app's History", () => {
  const versions = [
    { version: 3, at: "2026-11-20T15:00:00.000Z", by: "Ana", byHand: true },
    { version: 2, at: "2026-11-19T15:00:00.000Z", by: "Max" },
    { version: 1, at: "2026-11-18T15:00:00.000Z", by: "Ana" },
  ];
  const app = (managing: Partial<typeof manage>, overrides: Partial<AppView> = {}) =>
    told("notes", {
      canManage: true,
      role: "owner",
      member: {
        name: "Notes",
        description: "",
        live: (managing.liveVersion ?? null) !== null,
        manage: { ...manage, latest: 3, ...managing },
      },
      ...overrides,
    });
  const can = (rows: ReturnType<typeof historyRows>) => rows.map((row) => row.can);
  const no = { view: false, stop: false, live: false };

  it("says when, by whom and how each version was made, newest first", () => {
    const rows = historyRows(app({ liveVersion: 3 }), versions);
    expect(rows.map((row) => row.version)).toEqual([3, 2, 1]);
    expect(rows.map((row) => row.line)).toEqual([
      "Nov 20, 2026 · Ana · changed by hand",
      "Nov 19, 2026 · Max",
      "Nov 18, 2026 · Ana",
    ]);
  });

  it("offers a look at every version but the live one and the one being looked at", () => {
    expect(can(historyRows(app({ liveVersion: 3 }), versions))).toEqual([
      no,
      { ...no, view: true },
      { ...no, view: true },
    ]);
    const looking = historyRows(app({ liveVersion: 3, preview: 1 }), versions);
    expect(looking.map((row) => [row.live, row.viewed])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
    expect(can(looking)).toEqual([
      no,
      { ...no, view: true },
      { view: false, stop: true, live: true },
    ]);
  });

  it("lets an editor bring a version back while something is live, and only an owner otherwise", () => {
    const editor = { canManage: false, role: "editor" as const };
    const viewed = (rows: ReturnType<typeof historyRows>) => rows.find((row) => row.viewed)!.can;
    expect(viewed(historyRows(app({ liveVersion: 3, preview: 1 }, editor), versions)).live).toBe(
      true,
    );
    expect(viewed(historyRows(app({ liveVersion: null, preview: 1 }, editor), versions))).toEqual({
      view: false,
      stop: true,
      live: false,
    });
    expect(viewed(historyRows(app({ liveVersion: null, preview: 1 }), versions)).live).toBe(true);
  });

  it("has nothing for someone who is not told how the app stands", () => {
    expect(historyRows(told("notes"), versions)).toEqual([]);
  });
});

describe("tools waiting for an owner", () => {
  const tools = { digest: "d".repeat(32), count: 3, approved: false };
  const apps = [
    told("notes", {
      canManage: true,
      member: { name: "Notes", description: "", live: true, manage: { ...manage, tools } },
    }),
    told("agreed", {
      canManage: true,
      member: {
        name: "Agreed",
        description: "",
        live: true,
        manage: { ...manage, tools: { ...tools, approved: true } },
      },
    }),
    told("plain", {
      canManage: true,
      member: { name: "Plain", description: "", live: true, manage },
    }),
    builtIn,
  ];

  it("lists for an owner the apps whose tools nobody has agreed to", () => {
    expect(toolsWaitingForAdmin(apps, true)).toEqual([{ id: "notes", name: "Notes", count: 3 }]);
  });

  it("lists nothing for anyone else", () => {
    expect(toolsWaitingForAdmin(apps, false)).toEqual([]);
  });
});

describe("a member app on its page", () => {
  it("is described like a built-in app, with its powers as its permissions", () => {
    const app = memberLauncherApp(
      told("notes", {
        canManage: true,
        member: { name: "Notes", description: "Shared notes.", live: true, manage },
      }),
    );
    expect(app).toMatchObject({
      id: "notes",
      name: "Notes",
      description: "Shared notes.",
      permissions: [{ id: "edit", label: "Edit notes" }],
    });
    expect(memberLauncherApp(builtIn)).toBeNull();
  });
});

describe("making a member app Public", () => {
  const app = (overrides: Partial<typeof manage>, canManage = true) =>
    told("notes", {
      canManage,
      member: { name: "Notes", description: "", live: true, manage: { ...manage, ...overrides } },
    });

  it("is free for every app: an owner makes it Public and nothing waits on a Slice admin", () => {
    expect(publicRule(builtIn, false)).toBe("free");
    expect(publicRule(app({ publicApproved: true }), false)).toBe("free");
    expect(publicRule(app({ publicApproved: true }), true)).toBe("free");
    // An app that has never been Public is free as well, for its owner and for an admin.
    expect(publicRule(app({}), false)).toBe("free");
    expect(publicRule(app({}), true)).toBe("free");
  });

  it("says under Public what saving will do", () => {
    expect(publicNote("free", null)).toBe("Every active member of Slice");
    expect(publicNote("ask", null)).toMatch(/needs a Slice admin's OK/);
    expect(publicNote("ask", "Ana")).toMatch(/Waiting for a Slice admin's OK/);
    expect(publicNote("approve", "Ana")).toMatch(/Ana asked for this/);
    expect(publicNote("approve", null)).toMatch(/Every active member of Slice/);
  });

  it("keeps a pending request when its manager saves something else", () => {
    const settings: AppSettings = { id: "notes", visibility: "private", managers: [], people: [] };
    const launcherApp = memberLauncherApp(app({ publicRequestedBy: "Ana" }))!;
    // The form starts on Public while a request is waiting, so saving again asks again.
    expect(startingDraft(settings, launcherApp, true).visibility).toBe("public");
    expect(startingDraft(settings, launcherApp, false).visibility).toBe("private");
    expect(startingDraft(settings, launcherApp).visibility).toBe("private");
  });
});

describe("skill tiles", () => {
  const skill = (
    id: string,
    overrides: Partial<AppView> = {},
    member: Partial<NonNullable<AppView["member"]>> = {},
  ) =>
    told(id, {
      ...overrides,
      member: {
        kind: "skill",
        added: false,
        name: `${id} skill`,
        description: `About ${id}`,
        live: true,
        ...member,
      },
    });
  const owned = { role: "owner" as const, canManage: true, canEdit: true };

  it("open at the skill's page and are marked as skills", () => {
    const [tile] = skillTiles([skill("slides"), told("notes")]);
    expect(tile).toMatchObject({
      kind: "skill",
      app: { id: "slides", name: "slides skill", icon: null, permissions: [] },
      href: "/skills/slides",
      isPrivate: true,
    });
    expect(skillTiles([told("notes"), builtIn])).toEqual([]);
  });

  it("carry the skill's owners, as an app's tile does, and none the viewer was not told", () => {
    expect(skillTiles([skill("slides")])[0].owners).toEqual([
      { id: "ana", name: "Ana", title: "" },
    ]);
    expect(skillTiles([skill("slides", { owners: [] })])[0].owners).toEqual([]);
  });

  it("are on the tabs an app would be on: yours, the firm's when Public, or shared with you", () => {
    const sections = (view: AppView) => skillTiles([view])[0].sections;
    expect(sections(skill("a", owned, { manage: { ...manage } }))).toEqual(["yours"]);
    expect(
      sections(skill("a", { ...owned, visibility: "public" }, { manage: { ...manage } })),
    ).toEqual(["yours", "firmwide"]);
    expect(sections(skill("a"))).toEqual(["shared"]);
    expect(sections(skill("a", { visibility: "public" }))).toEqual(["firmwide"]);
    expect(
      sections(skill("a", { role: "editor", canEdit: true }, { manage: { ...manage } })),
    ).toEqual(["shared"]);
    // A private skill a Slice admin is not on is kept off their lists, as an app is.
    const admins = skill("a", { role: null, canManage: true }, { manage: { ...manage } });
    expect(skillTiles([admins])[0]).toMatchObject({ sections: [], unlisted: true });
  });

  it("say where one stands only when its owner has not built it", () => {
    const standing = (view: AppView) => skillTiles([view])[0].standing;
    expect(
      standing(
        skill("a", owned, { live: false, manage: { ...manage, latest: 0, liveVersion: null } }),
      ),
    ).toBe("Not built yet");
    // Whose it is, the tab already says.
    expect(standing(skill("a", owned, { manage: { ...manage } }))).toBeUndefined();
    expect(standing(skill("a"))).toBeUndefined();
    expect(standing(skill("a", { visibility: "public" }))).toBeUndefined();
  });

  it("cannot be opened while offline by someone who only reads them", () => {
    const [tile] = skillTiles([skill("a", {}, { live: false })]);
    expect(tile).toMatchObject({ href: null, unavailable: "Offline" });
    const [mine] = skillTiles([
      skill("a", owned, { live: false, manage: { ...manage, liveVersion: null } }),
    ]);
    expect(mine.href).toBe("/skills/a");
  });

  it("are listed alphabetically", () => {
    expect(skillTiles([skill("b"), skill("a")]).map((tile) => tile.app.id)).toEqual(["a", "b"]);
  });
});

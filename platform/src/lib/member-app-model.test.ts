import { describe, expect, it } from "vitest";
import type { AppSettings, AppView } from "../membership/contracts";
import { startingDraft } from "./app-manage-model";
import {
  memberLauncherApp,
  memberTiles,
  publicNote,
  publicRule,
  waitingForOwner,
} from "./member-app-model";

const manage = {
  powers: [{ id: "edit", label: "Edit notes" }],
  liveVersion: 1 as number | null,
  preview: null as number | null,
  latest: 1,
  publicApproved: false,
  publicRequestedBy: null as string | null,
  brief: null as { audience: "me" | "team" | "everyone"; saves: boolean } | null,
};
const told = (id: string, overrides: Partial<AppView> = {}): AppView => ({
  id,
  canOpen: true,
  canManage: false,
  visibility: "private",
  managers: ["Ana"],
  member: { name: `${id} app`, description: `About ${id}`, live: true },
  ...overrides,
});
const builtIn: AppView = {
  id: "alumni",
  canOpen: true,
  canManage: true,
  visibility: "public",
  managers: [],
};

describe("tiles for apps members made", () => {
  it("links a live app to its own address and to its page in the launcher", () => {
    const tiles = memberTiles([builtIn, told("notes")], "slice.example", "me");
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({
      app: { id: "notes", name: "notes app", description: "About notes" },
      isPrivate: true,
      href: "https://notes.slice.example",
    });
    expect(tiles[0].app.icon).toMatch(/^\/brand\/.+\.svg$/);
  });

  it("shows an offline app without a way to open it", () => {
    const [tile] = memberTiles(
      [told("notes", { member: { name: "Notes", description: "", live: false } })],
      "slice.example",
      "me",
    );
    expect(tile).toMatchObject({ href: null, unavailable: "Offline" });
  });

  it("lets the people who run an app open its preview before anything is live", () => {
    const draft = told("notes", {
      canManage: true,
      member: {
        name: "Notes",
        description: "",
        live: false,
        manage: { ...manage, liveVersion: null, preview: 1 },
      },
    });
    expect(memberTiles([draft], "slice.example", "me")[0]).toMatchObject({
      href: "https://notes.slice.example",
    });
    expect(memberTiles([draft], "slice.example", "me")[0]).not.toHaveProperty("unavailable");
  });

  it("opens an app this person runs in its workspace, built or not", () => {
    const mine = { id: "notes", visibility: "private" as const, managers: ["me"], people: [] };
    const tile = (managing: Partial<typeof manage>, live = false) =>
      memberTiles(
        [
          told("notes", {
            canManage: true,
            settings: mine,
            member: { name: "Notes", description: "", live, manage: { ...manage, ...managing } },
          }),
        ],
        "slice.example",
        "me",
      )[0];
    // Live, or with a preview: the workspace shows it, and the card says nothing more.
    expect(tile({}, true)).toMatchObject({ section: "yours", href: "/build/notes" });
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

  it("opens every other app at its own address, even for an owner who could change it", () => {
    const theirs = { id: "notes", visibility: "private" as const, managers: ["ana"], people: [] };
    const [tile] = memberTiles(
      [
        told("notes", {
          canManage: true,
          settings: theirs,
          member: { name: "Notes", description: "", live: true, manage },
        }),
      ],
      "slice.example",
      "me",
    );
    expect(tile).toMatchObject({ section: "shared", href: "https://notes.slice.example" });
  });

  it("puts each app on one shelf: yours, the firm's, or shared with you", () => {
    const mine = { id: "mine", visibility: "private" as const, managers: ["me"], people: [] };
    const shelf = (view: AppView) => memberTiles([view], "slice.example", "me")[0].section;
    expect(shelf(told("mine", { canManage: true, settings: mine }))).toBe("yours");
    // Open to everyone and run by you is still yours.
    expect(shelf(told("mine", { canManage: true, visibility: "public", settings: mine }))).toBe(
      "yours",
    );
    expect(shelf(told("notes", { visibility: "public" }))).toBe("firmwide");
    expect(shelf(told("notes"))).toBe("shared");
    // Someone who may change an app's settings without being one of the people who run it.
    const theirs = { ...mine, managers: ["ana"] };
    expect(shelf(told("notes", { canManage: true, settings: theirs }))).toBe("shared");
  });

  it("says whether the person runs the app, so the card can offer its settings", () => {
    const tiles = (view: AppView) => memberTiles([view], "slice.example", "me")[0].canManage;
    expect(tiles(told("notes"))).toBe(false);
    expect(tiles(told("notes", { canManage: true }))).toBe(true);
  });

  it("shows nothing while member apps are switched off", () => {
    expect(memberTiles([told("notes")], null, "me")).toEqual([]);
  });

  it("sorts by name", () => {
    const tiles = memberTiles(
      [
        told("b", { member: { name: "Zebra", description: "", live: true } }),
        told("a", { member: { name: "apple", description: "", live: true } }),
      ],
      "slice.example",
      "me",
    );
    expect(tiles.map((tile) => tile.app.name)).toEqual(["apple", "Zebra"]);
  });

  it("lists for an owner the apps waiting for their OK", () => {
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
    expect(waitingForOwner(apps, true)).toEqual([{ id: "notes", name: "Notes", by: "Ana" }]);
    expect(waitingForOwner(apps, false)).toEqual([]);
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

  it("is free for a built-in app and for a member app an owner has approved", () => {
    expect(publicRule(builtIn, false)).toBe("free");
    expect(publicRule(app({ publicApproved: true }), false)).toBe("free");
    expect(publicRule(app({ publicApproved: true }), true)).toBe("free");
  });

  it("is a request from a manager and an approval from an owner", () => {
    expect(publicRule(app({}), false)).toBe("ask");
    expect(publicRule(app({}), true)).toBe("approve");
  });

  it("says under Public what saving will do", () => {
    expect(publicNote("free", null)).toBe("Every active member of Slice");
    expect(publicNote("ask", null)).toMatch(/needs the Slice owner's OK/);
    expect(publicNote("ask", "Ana")).toMatch(/Waiting for the Slice owner's OK/);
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

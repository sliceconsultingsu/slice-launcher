import { describe, expect, it } from "vitest";
import type { AppView, View } from "../membership/contracts";
import { briefFor, messageFor, workspaceApp } from "./model";
import { BLANK_PURPOSE } from "./new-app";

const manage = {
  powers: [],
  liveVersion: null as number | null,
  preview: null as number | null,
  latest: 0,
  publicApproved: false,
  publicRequestedBy: null as string | null,
  brief: null as { audience: "me" | "team" | "everyone"; saves: boolean } | null,
  tools: null as { digest: string; count: number; approved: boolean } | null,
};
const app = (
  id: string,
  managing: Partial<typeof manage> = {},
  overrides: Partial<AppView> = {},
): AppView => ({
  id,
  canOpen: true,
  canManage: true,
  canEdit: true,
  role: "owner",
  visibility: "private",
  managers: ["Ana Example"],
  owners: [{ id: "ana", name: "Ana Example", title: "" }],
  settings: { id, visibility: "private", managers: ["ana"], editors: [], people: [] },
  member: {
    name: `${id} app`,
    description: `What ${id} is for.`,
    live: (managing.liveVersion ?? null) !== null,
    manage: { ...manage, ...managing },
  },
  ...overrides,
});
const view = (apps: AppView[], me = "ana"): View => ({
  revision: 3,
  organization: "Slice Consulting",
  firm: { semester: "Fall 2026", positions: [], projects: [] },
  me: {
    id: me,
    email: `${me}@example.test`,
    name: "Ana Example",
    title: "",
    status: "active",
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
    joinedAt: "2026-11-18",
    signedIn: true,
  },
  permissions: [],
  members: [],
  levels: [],
  catalog: [],
  apps,
  appHost: "slice.example",
  files: false,
  making: { used: apps.length, most: 5, saves: false, skills: { used: 0, most: 5 } },
});

const one = (item: AppView, host: string | null = "slice.example") =>
  workspaceApp({ ...view([item]), appHost: host }, item.id)!;

describe("where an app stands", () => {
  it("calls an app nothing has been published to a draft, waiting for its maker's AI", () => {
    expect(one(app("notes"))).toEqual({
      id: "notes",
      name: "notes app",
      purpose: "What notes is for.",
      stage: "draft",
      line: "Empty. Build it with your AI, or by hand under Code.",
      address: "https://notes.slice.example",
      preview: null,
      shown: null,
      brief: null,
      canShare: true,
      canGoLive: true,
    });
  });

  it("says a preview is ready, and what everyone else still gets", () => {
    expect(one(app("notes", { latest: 1, preview: 1 }))).toMatchObject({
      stage: "preview",
      preview: 1,
      line: "Version 1 is a preview only its owners and editors can see.",
    });
    expect(one(app("notes", { latest: 3, preview: 3, liveVersion: 2 })).line).toBe(
      "Version 3 is a preview. Everyone else still gets version 2.",
    );
  });

  it("says an earlier version chosen from History is only being looked at", () => {
    expect(one(app("notes", { latest: 5, preview: 2, liveVersion: 5 }))).toMatchObject({
      stage: "preview",
      shown: 2,
      line: "You are looking at version 2, an earlier one. Everyone else still gets version 5.",
    });
  });

  it("says who a live app reaches", () => {
    const live = { latest: 2, liveVersion: 2 };
    const line = (overrides: Partial<AppView> = {}) => one(app("notes", live, overrides));
    expect(line()).toMatchObject({
      stage: "live",
      line: "Version 2 is live, and private to its owners and editors.",
    });
    const shared = (count: number) => ({
      settings: {
        id: "notes",
        visibility: "private" as const,
        managers: ["ana"],
        editors: ["eve"],
        people: Array.from({ length: count }, (_, n) => ({ memberId: `m${n}`, powers: [] })),
      },
    });
    expect(line(shared(1)).line).toBe("Version 2 is live, shared with 1 person.");
    expect(line(shared(4)).line).toBe("Version 2 is live, shared with 4 people.");
    expect(line({ visibility: "public" }).line).toBe("Version 2 is live for every member.");
  });

  it("tells an editor where it stands, without who it is shared with or what only an owner does", () => {
    const editing = (managing: Partial<typeof manage>) => {
      const item = app("notes", managing, { canManage: false, role: "editor" });
      delete item.settings;
      return one(item);
    };
    expect(editing({ latest: 2, liveVersion: 2 })).toMatchObject({
      line: "Version 2 is live.",
      canShare: false,
      canGoLive: true,
    });
    expect(editing({ latest: 3, preview: 3, liveVersion: 2 })).toMatchObject({
      line: "Version 3 is a preview. Everyone else still gets version 2.",
      canGoLive: true,
    });
    // Nothing is live: putting it live is an owner's to do.
    expect(editing({ latest: 1, preview: 1 })).toMatchObject({
      line: "Version 1 is a preview only its owners and editors can see. An owner makes it live.",
      canShare: false,
      canGoLive: false,
    });
    expect(editing({ latest: 2 })).toMatchObject({ stage: "offline", canGoLive: false });
  });

  it("says an app taken offline is offline", () => {
    expect(one(app("notes", { latest: 2 }))).toMatchObject({
      stage: "offline",
      line: "Offline. Nobody can open it.",
    });
  });

  it("has no address to give while member apps are off", () => {
    expect(one(app("notes"), null).address).toBeNull();
  });
});

describe("the message that hands an app to a member's AI", () => {
  const started = {
    id: "kickoff-checklist",
    name: "Kickoff checklist",
    purpose: "A checklist for kicking off a new client project.",
    brief: { audience: "team" as const, saves: false },
  };

  it("names the app that already exists, so the AI publishes to it and does not create another", () => {
    const brief = briefFor(started, { saves: false });
    for (const fact of [
      "App ID: kickoff-checklist",
      "Read slice_app_guide first and follow it.",
      "Name: Kickoff checklist",
      "What it should help with: A checklist for kicking off a new client project.",
      "Who it is for: my project team",
      "it does not need to remember anything between visits",
    ])
      expect(brief).toContain(fact);
    // How to work with the member is the guide's to say, so the person is not shown it.
    for (const left of ["slice_app_create", "preview", "one question"])
      expect(brief).not.toContain(left);
  });

  it("is one line for an app started with the plus button, which has nothing to say yet", () => {
    const brief = briefFor(
      { id: "p-7k2m9q", name: "Untitled Project 2", purpose: BLANK_PURPOSE, brief: null },
      { saves: false },
    );
    expect(brief).toBe(
      "Build my Slice app. App ID: p-7k2m9q. Read slice_app_guide first and follow it.",
    );
  });

  it("says plainly when the member wants saved data and apps cannot save any yet", () => {
    const wants = { ...started, brief: { audience: "everyone" as const, saves: true } };
    const off = briefFor(wants, { saves: false });
    expect(off).toContain("Slice apps cannot do that yet");
    expect(off).toContain("which needs a Slice admin's OK");
    const on = briefFor(wants, { saves: true });
    expect(on).toContain("it needs to remember what people enter");
    expect(on).not.toContain("cannot do that yet");
  });

  it("leaves out what was never asked, for an app an AI created", () => {
    const brief = briefFor({ ...started, brief: null }, { saves: false });
    expect(brief).toContain("App ID: kickoff-checklist");
    expect(brief).not.toContain("Who it is for");
    expect(brief).not.toContain("Saved data");
  });
});

describe("one app for its workspace", () => {
  it("is found for its owners and editors and Slice's admins, and nobody else", () => {
    const notes = app("notes", { latest: 2, liveVersion: 2 });
    // Someone who is not named on it but may manage it: a Slice admin.
    expect(workspaceApp(view([{ ...notes, role: null }], "admin"), "notes")).toMatchObject({
      id: "notes",
    });
    expect(workspaceApp(view([notes]), "other")).toBeNull();
    const edited = app("notes", {}, { canManage: false, role: "editor" });
    delete edited.settings;
    expect(workspaceApp(view([edited]), "notes")).toMatchObject({ id: "notes", canShare: false });
    // Shared with this person as a viewer, who is told nothing about working on it.
    const shared = app("notes", {}, { canManage: false, canEdit: false, role: "viewer" });
    delete shared.settings;
    delete shared.member!.manage;
    expect(workspaceApp(view([shared]), "notes")).toBeNull();
    // A built-in app has no workspace.
    const builtIn: AppView = {
      id: "example",
      canOpen: true,
      canManage: true,
      canEdit: true,
      role: "owner",
      visibility: "public",
      managers: [],
      owners: [],
      settings: {
        id: "example",
        visibility: "public",
        managers: ["ana"],
        editors: [],
        people: [],
      },
    };
    expect(workspaceApp(view([builtIn]), "example")).toBeNull();
  });

  it("shows the preview, else what is live, else the latest version of an offline app", () => {
    const shown = (managing: Partial<typeof manage>) =>
      workspaceApp(view([app("notes", managing)]), "notes")!.shown;
    expect(shown({})).toBeNull();
    expect(shown({ latest: 3, preview: 3, liveVersion: 2 })).toBe(3);
    expect(shown({ latest: 3, liveVersion: 2 })).toBe(2);
    expect(shown({ latest: 3 })).toBe(3);
  });
});

describe("the one message a person gives their AI about an app", () => {
  const named = { id: "notes", name: "notes app" };

  it("builds an app that is still empty, without making another", () => {
    const empty = app("notes");
    const text = messageFor(view([empty]), empty, named);
    expect(text).toBe(briefFor(workspaceApp(view([empty]), "notes")!, { saves: false }));
    expect(text).toContain("App ID: notes. Read slice_app_guide first");
  });

  it("asks for a change to an app the person owns or edits, after reading what is there", () => {
    const built = app("notes", { latest: 2, liveVersion: 2 });
    const text = messageFor(view([built]), built, named);
    expect(text).toContain('Change my Slice app "notes app" (app ID: notes).');
    expect(text).toContain("Read slice_app_guide first");
    expect(text.endsWith("What I want changed:\n")).toBe(true);
    const edited = app(
      "notes",
      { latest: 2, liveVersion: 2 },
      { canManage: false, role: "editor" },
    );
    delete edited.settings;
    expect(messageFor(view([edited]), edited, named)).toBe(text);
  });

  it("asks only for help using an app the person can open and not change", () => {
    const shared = app("notes", {}, { canManage: false, canEdit: false, role: "viewer" });
    delete shared.settings;
    delete shared.member!.manage;
    const text = messageFor(view([shared]), shared, named);
    expect(text).toContain('Help me use the Slice app "notes app" (app ID: notes)');
    expect(text).toContain("If you have no Slice tools for it, tell me.");
    expect(text).not.toContain("slice_app_guide");
    expect(text).not.toContain("slice_app_publish");
    // A built-in app is one a person can open and not change here, whoever they are.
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
    expect(messageFor(view([builtIn]), builtIn, { id: "example", name: "Example app" })).toContain(
      'Help me use the Slice app "Example app" (app ID: example)',
    );
  });
});

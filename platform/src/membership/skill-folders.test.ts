import { describe, expect, it } from "vitest";
import { applyCommand, emptyState, enroll, memberView } from "./domain";
import type { State } from "./contracts";
import { foldersFor, knownSkillFolder, SKILL_FOLDERS, SLICE_FOLDER } from "./skill-folders";

// Filing a skill in a folder (docs/skills.md#folders), with made-up members and skills. "owner"
// is the Slice admin; Ana and Max are members on the basic level.
const meta = { id: "event-1", now: "2026-12-08T12:00:00Z" };
const identity = (name: string) => ({
  subject: `${name}-sub`,
  email: `${name}@example.test`,
  emailManaged: true,
});
const next = () => ({ ...meta, id: crypto.randomUUID() });
function act(state: State, command: unknown, actor = "owner") {
  return applyCommand(state, `${actor}-sub`, command, next()).state;
}
function status(run: () => unknown): number | undefined {
  try {
    run();
  } catch (error) {
    return (error as { status?: number }).status;
  }
  return undefined;
}

/** The admin, Ana and Max, with a skill and an app Ana made and owns. */
function organization() {
  let state = enroll(emptyState("owner@example.test"), identity("owner"), meta).state;
  const ids: Record<string, string> = {};
  for (const name of ["ana", "max"]) {
    state = enroll(state, identity(name), next()).state;
    ids[name] = state.members.find((m) => m.subject === `${name}-sub`)!.id;
    state = act(state, {
      type: "member.update",
      id: ids[name],
      status: "active",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
  }
  const create = (id: string, kind?: "skill") => ({
    type: "memberapp.create",
    id,
    name: id,
    description: "Made up for a test.",
    ...(kind ? { kind } : {}),
  });
  state = act(state, create("case-notes", "skill"), "ana");
  state = act(state, create("team-tracker"), "ana");
  return { state, ids };
}
const update = (id: string, managers: string[], overrides: Record<string, unknown> = {}) => ({
  type: "app.update",
  id,
  visibility: "public",
  managers,
  people: [],
  ...overrides,
});
const saved = (state: State, id: string) => state.apps.find((item) => item.id === id);
const told = (state: State, who: string, id: string) =>
  memberView(state, `${who}-sub`).apps.find((app) => app.id === id);

describe("the folder list", () => {
  it("starts with Slice and offers it only to a Slice admin", () => {
    expect(SKILL_FOLDERS[0]!.id).toBe(SLICE_FOLDER);
    expect(foldersFor(true).map((item) => item.id)).toContain(SLICE_FOLDER);
    expect(foldersFor(false).map((item) => item.id)).not.toContain(SLICE_FOLDER);
    expect(foldersFor(false)).toHaveLength(SKILL_FOLDERS.length - 1);
  });

  it("knows only the folders on the list", () => {
    expect(knownSkillFolder("strategy")).toBe("strategy");
    expect(knownSkillFolder("sales")).toBeUndefined();
    expect(knownSkillFolder(null)).toBeUndefined();
  });
});

describe("filing a skill", () => {
  it("lets a skill's owner choose a folder, and tells everyone who can open it", () => {
    const { state, ids } = organization();
    const s = act(state, update("case-notes", [ids.ana!], { folder: "strategy" }), "ana");
    expect(saved(s, "case-notes")!.folder).toBe("strategy");
    expect(told(s, "ana", "case-notes")!.folder).toBe("strategy");
    expect(told(s, "max", "case-notes")!.folder).toBe("strategy");
  });

  it("keeps the folder when a save says nothing about it, and takes it out on null", () => {
    const { state, ids } = organization();
    let s = act(state, update("case-notes", [ids.ana!], { folder: "research" }), "ana");
    s = act(s, update("case-notes", [ids.ana!, ids.max!]), "ana");
    expect(saved(s, "case-notes")!.folder).toBe("research");
    s = act(s, update("case-notes", [ids.ana!], { folder: null }), "ana");
    expect(saved(s, "case-notes")).not.toHaveProperty("folder");
    expect(told(s, "ana", "case-notes")).not.toHaveProperty("folder");
  });

  it("refuses a folder for an app, and a folder that is not on the list", () => {
    const { state, ids } = organization();
    expect(
      status(() => act(state, update("team-tracker", [ids.ana!], { folder: "strategy" }), "ana")),
    ).toBe(400);
    expect(
      status(() => act(state, update("case-notes", [ids.ana!], { folder: "sales" }), "ana")),
    ).toBe(400);
    // Null on an app is the same as none, so a page that always says which folder can save it.
    expect(
      saved(
        act(state, update("team-tracker", [ids.ana!], { folder: null }), "ana"),
        "team-tracker",
      ),
    ).not.toHaveProperty("folder");
  });

  it("refuses anyone who does not own the skill", () => {
    const { state, ids } = organization();
    expect(
      status(() => act(state, update("case-notes", [ids.ana!], { folder: "strategy" }), "max")),
    ).toBe(403);
  });

  it("lets only a Slice admin put a skill in the Slice folder or take it out", () => {
    const { state, ids } = organization();
    expect(
      status(() => act(state, update("case-notes", [ids.ana!], { folder: SLICE_FOLDER }), "ana")),
    ).toBe(403);
    const filed = act(state, update("case-notes", [ids.ana!], { folder: SLICE_FOLDER }));
    expect(saved(filed, "case-notes")!.folder).toBe(SLICE_FOLDER);
    // Its owner can still save its other settings; it stays in the Slice folder.
    const shared = act(
      filed,
      update("case-notes", [ids.ana!, ids.max!], { folder: SLICE_FOLDER }),
      "ana",
    );
    expect(saved(shared, "case-notes")!.folder).toBe(SLICE_FOLDER);
    expect(saved(act(filed, update("case-notes", [ids.ana!]), "ana"), "case-notes")!.folder).toBe(
      SLICE_FOLDER,
    );
    // Moving it out, or taking it out, is the admin's.
    expect(
      status(() => act(filed, update("case-notes", [ids.ana!], { folder: "strategy" }), "ana")),
    ).toBe(403);
    expect(
      status(() => act(filed, update("case-notes", [ids.ana!], { folder: null }), "ana")),
    ).toBe(403);
    expect(
      saved(act(filed, update("case-notes", [ids.ana!], { folder: null })), "case-notes"),
    ).not.toHaveProperty("folder");
  });

  it("files a new skill where its maker asks, Slice's folder only for an admin", () => {
    const { state } = organization();
    const create = (id: string, folder: string, kind: "skill" | null = "skill") => ({
      type: "memberapp.create",
      id,
      name: id,
      description: "Made up for a test.",
      ...(kind ? { kind } : {}),
      folder,
    });
    const s = act(state, create("pitch-notes", "winning-work"), "max");
    expect(saved(s, "pitch-notes")!.folder).toBe("winning-work");
    expect(status(() => act(state, create("house-style", SLICE_FOLDER), "max"))).toBe(403);
    expect(saved(act(state, create("house-style", SLICE_FOLDER)), "house-style")!.folder).toBe(
      SLICE_FOLDER,
    );
    expect(status(() => act(state, create("an-app", "strategy", null), "max"))).toBe(400);
  });
});

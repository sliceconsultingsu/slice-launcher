import { describe, expect, it } from "vitest";
import {
  applyCommand,
  effectivePermissions,
  emptyState,
  enroll,
  memberView,
} from "../membership/domain";
import type { State } from "../membership/contracts";
import { catalogFor, shownVersion, toolsApproved } from "./registry";

// An owner plus active members Ana, Max and Sam; Pia is still pending.
const meta = () => ({ id: crypto.randomUUID(), now: "2026-11-19T12:00:00Z" });
const identity = (name: string) => ({
  subject: `${name}-sub`,
  email: `${name}@example.test`,
  emailManaged: true,
});
function organization() {
  let state = enroll(emptyState("owner@example.test"), identity("owner"), meta()).state;
  const ids: Record<string, string> = {};
  for (const name of ["ana", "max", "sam", "pia"]) {
    state = enroll(state, identity(name), meta()).state;
    ids[name] = state.members.find((m) => m.subject === `${name}-sub`)!.id;
    if (name !== "pia")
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
  ids.owner = state.members.find((m) => m.owner)!.id;
  return { state, ids };
}
function act(state: State, command: unknown, actor = "owner") {
  return applyCommand(state, `${actor}-sub`, command, meta()).state;
}
function status(run: () => unknown): number | undefined {
  try {
    run();
  } catch (error) {
    return (error as { status?: number }).status;
  }
  return undefined;
}
const create = (id = "notes", extra: Record<string, unknown> = {}) => ({
  type: "memberapp.create",
  id,
  name: "Team notes",
  description: "Notes the team shares.",
  ...extra,
});
const publish = (id = "notes", extra: Record<string, unknown> = {}) => ({
  type: "memberapp.publish",
  id,
  name: "Team notes",
  description: "Notes the team shares.",
  powers: [],
  ...extra,
});
const settings = (id = "notes", extra: Record<string, unknown> = {}) => ({
  type: "app.update",
  id,
  visibility: "private",
  managers: [],
  people: [],
  ...extra,
});
const permissionsOf = (state: State, memberId: string) =>
  effectivePermissions(
    state,
    state.members.find((m) => m.id === memberId)!,
  );
const app = (state: State, id = "notes") => state.memberApps.find((item) => item.id === id)!;

describe("creating an app", () => {
  it("records the app and makes the person who created it its owner", () => {
    const { state, ids } = organization();
    const result = applyCommand(state, "ana-sub", create(), meta());
    expect(app(result.state)).toEqual({
      id: "notes",
      name: "Team notes",
      description: "Notes the team shares.",
      powers: [],
      createdBy: ids.ana,
      createdAt: "2026-11-19T12:00:00Z",
      live: null,
      latest: 0,
      publicApproved: false,
      publicRequestedBy: null,
      deletedAt: null,
      database: null,
      preview: null,
    });
    expect(result.state.apps.find((item) => item.id === "notes")).toEqual({
      id: "notes",
      visibility: "private",
      managers: [ids.ana],
      editors: [],
      people: [],
    });
    expect(result.audit).toMatchObject({ action: "memberapp.create", targetId: "notes" });
    expect(result.state.revision).toBe(state.revision + 1);
    expect(permissionsOf(result.state, ids.ana)).toContain("app.notes.open");
    expect(permissionsOf(result.state, ids.max)).not.toContain("app.notes.open");
    expect(catalogFor(result.state).map((item) => item.id)).toContain("notes");
  });

  it.each([
    ["a name that breaks the rules", "My Notes", 400],
    ["a reserved name", "admin", 400],
    ["the name of a built-in app", "example", 409],
  ])("refuses %s", (_why, id, expected) => {
    const { state } = organization();
    expect(status(() => act(state, create(id), "ana"))).toBe(expected);
  });

  it("refuses a name in use, and one a deleted app used", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    expect(status(() => act(s, create(), "max"))).toBe(409);
    s = act(s, { type: "memberapp.delete", id: "notes" }, "ana");
    expect(status(() => act(s, create(), "max"))).toBe(409);
  });

  it("refuses someone who is not an active member", () => {
    const { state, ids } = organization();
    expect(status(() => act(state, create(), "pia"))).toBe(403);
    const suspended = act(state, {
      type: "member.update",
      id: ids.sam,
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    expect(status(() => act(suspended, create(), "sam"))).toBe(403);
  });

  it("stops a member at five apps, not counting deleted ones; owners have no limit", () => {
    const { state } = organization();
    let s = state;
    for (const n of [1, 2, 3, 4, 5]) s = act(s, create(`ana-app-${n}`), "ana");
    expect(status(() => act(s, create("ana-app-6"), "ana"))).toBe(403);
    expect(status(() => act(s, create("max-app-1"), "max"))).toBeUndefined();
    s = act(s, { type: "memberapp.delete", id: "ana-app-1" }, "ana");
    expect(status(() => act(s, create("ana-app-6"), "ana"))).toBeUndefined();
    let owned = state;
    for (const n of [1, 2, 3, 4, 5, 6]) owned = act(owned, create(`owner-app-${n}`));
    expect(owned.memberApps).toHaveLength(6);
  });
});

describe("publishing", () => {
  it("makes each publish the next version and puts it live", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    const first = applyCommand(
      s,
      "ana-sub",
      publish("notes", { name: "Notes", powers: [{ id: "edit", label: "Edit notes" }] }),
      meta(),
    );
    expect(app(first.state)).toMatchObject({
      name: "Notes",
      latest: 1,
      live: 1,
      powers: [{ id: "edit", label: "Edit notes" }],
    });
    expect(first.audit).toMatchObject({ action: "memberapp.publish", targetId: "notes" });
    s = act(first.state, publish(), "ana");
    expect(app(s)).toMatchObject({ name: "Team notes", latest: 2, live: 2, powers: [] });
  });

  it("remembers the app's database from the first publish that has server code", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    expect(app(s).database).toBeNull();
    s = act(s, publish("notes", { database: "db-1" }), "ana");
    expect(app(s).database).toBe("db-1");
    // A later version without server code does not forget it: the data is still the app's.
    s = act(s, publish(), "ana");
    expect(app(s).database).toBe("db-1");
  });

  it("lets only the people who run the app publish it", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    s = act(
      s,
      settings("notes", { managers: [ids.ana], people: [{ memberId: ids.max, powers: [] }] }),
      "ana",
    );
    expect(status(() => act(s, publish(), "max"))).toBe(403);
    expect(status(() => act(s, publish(), "sam"))).toBe(403);
    expect(status(() => act(s, publish()))).toBeUndefined();
  });

  it("refuses an app that does not exist or was deleted", () => {
    const { state } = organization();
    expect(status(() => act(state, publish("nowhere"), "ana"))).toBe(404);
    expect(status(() => act(state, publish("example")))).toBe(404);
    let s = act(state, create(), "ana");
    s = act(s, { type: "memberapp.delete", id: "notes" }, "ana");
    expect(status(() => act(s, publish(), "ana"))).toBe(404);
  });

  it.each([
    [
      "a power listed twice",
      [
        { id: "edit", label: "Edit" },
        { id: "edit", label: "Again" },
      ],
    ],
    ["a power called open", [{ id: "open", label: "Open" }]],
    ["a power with a bad ID", [{ id: "Edit Notes", label: "Edit" }]],
    ["a power with no label", [{ id: "edit", label: " " }]],
    ["more than 20 powers", Array.from({ length: 21 }, (_, n) => ({ id: `p${n}`, label: "P" }))],
  ])("refuses %s", (_why, powers) => {
    const { state } = organization();
    const s = act(state, create(), "ana");
    expect(status(() => act(s, publish("notes", { powers }), "ana"))).toBe(400);
  });

  it("stops granting a power the new version no longer has", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish("notes", { powers: [{ id: "edit", label: "Edit notes" }] }), "ana");
    s = act(
      s,
      settings("notes", { managers: [ids.ana], people: [{ memberId: ids.max, powers: ["edit"] }] }),
      "ana",
    );
    expect(permissionsOf(s, ids.max)).toContain("app.notes.edit");
    s = act(s, publish(), "ana");
    expect(permissionsOf(s, ids.max)).toContain("app.notes.open");
    expect(permissionsOf(s, ids.max)).not.toContain("app.notes.edit");
  });
});

describe("publishing a preview", () => {
  const preview = (extra: Record<string, unknown> = {}) =>
    publish("notes", { preview: true, ...extra });

  it("stores the version without changing what is live", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    const result = applyCommand(s, "ana-sub", preview({ name: "Notes, next" }), meta());
    expect(app(result.state)).toMatchObject({ latest: 2, live: 1, preview: 2 });
    expect(result.audit).toMatchObject({ action: "memberapp.publish", targetId: "notes" });
    // What everyone sees is described by the live version until the preview is made live.
    expect(app(result.state).name).toBe("Team notes");
  });

  it("can be the first thing published: a draft nobody else can open", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, preview(), "ana");
    expect(app(s)).toMatchObject({ latest: 1, live: null, preview: 1 });
  });

  it("names the app when it is the first version, since until then it has only a starting name", () => {
    const { state } = organization();
    let s = act(
      state,
      create("notes", { name: "Untitled Project 1", description: "A new, empty app." }),
      "ana",
    );
    s = act(
      s,
      preview({
        name: "Kickoff checklist",
        description: "A checklist for a new project.",
        powers: [{ id: "edit", label: "Edit" }],
      }),
      "ana",
    );
    expect(app(s)).toMatchObject({
      name: "Kickoff checklist",
      description: "A checklist for a new project.",
      live: null,
      preview: 1,
      // Powers are access, and nobody but the people who run it can open a preview.
      powers: [],
    });
    // A later preview waits to be made live before it renames anything.
    s = act(s, preview({ name: "Kickoff, next" }), "ana");
    expect(app(s)).toMatchObject({ name: "Kickoff checklist", preview: 2 });
  });

  it("is replaced by the next preview and cleared by a live publish", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, preview(), "ana");
    s = act(s, preview(), "ana");
    expect(app(s)).toMatchObject({ latest: 2, live: null, preview: 2 });
    s = act(s, publish(), "ana");
    expect(app(s)).toMatchObject({ latest: 3, live: 3, preview: null });
  });

  it("becomes what everyone sees when it is made live", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    s = act(s, preview({ name: "Notes, next", powers: [{ id: "edit", label: "Edit" }] }), "ana");
    s = act(s, { type: "memberapp.live", id: "notes", version: 2 }, "ana");
    expect(app(s)).toMatchObject({ live: 2, preview: null });
  });

  it("can be discarded, or pointed at an earlier version, by the people who run the app", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    s = act(s, preview(), "ana");
    const discarded = applyCommand(
      s,
      "ana-sub",
      { type: "memberapp.preview", id: "notes", version: null },
      meta(),
    );
    expect(app(discarded.state)).toMatchObject({ live: 1, preview: null, latest: 2 });
    expect(discarded.audit).toMatchObject({ action: "memberapp.preview", targetId: "notes" });
    expect(app(act(s, { type: "memberapp.preview", id: "notes", version: 1 }, "ana")).preview).toBe(
      1,
    );
    expect(
      status(() => act(s, { type: "memberapp.preview", id: "notes", version: 3 }, "ana")),
    ).toBe(400);
    expect(
      status(() => act(s, { type: "memberapp.preview", id: "notes", version: null }, "max")),
    ).toBe(403);
  });

  it("is kept when the app is taken offline and gone when it is deleted", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    s = act(s, preview(), "ana");
    expect(
      app(act(s, { type: "memberapp.live", id: "notes", version: null }, "ana")),
    ).toMatchObject({
      live: null,
      preview: 2,
    });
    expect(app(act(s, { type: "memberapp.delete", id: "notes" }, "ana")).preview).toBeNull();
  });

  it("is what the people who run the app are shown, and nobody else", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    s = act(s, preview(), "ana");
    expect(shownVersion(app(s), true)).toBe(2);
    expect(shownVersion(app(s), false)).toBe(1);
    const draft = act(act(state, create("draft"), "ana"), preview({ id: "draft" }), "ana");
    expect(shownVersion(app(draft, "draft"), true)).toBe(1);
    expect(shownVersion(app(draft, "draft"), false)).toBeNull();
  });
});

describe("taking an app offline, putting a version live, and deleting", () => {
  it("lets a manager unpublish and choose a published version", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    s = act(s, publish(), "ana");
    const off = applyCommand(
      s,
      "ana-sub",
      { type: "memberapp.live", id: "notes", version: null },
      meta(),
    );
    expect(app(off.state)).toMatchObject({ live: null, latest: 2 });
    expect(off.audit).toMatchObject({ action: "memberapp.live", targetId: "notes" });
    s = act(off.state, { type: "memberapp.live", id: "notes", version: 1 }, "ana");
    expect(app(s).live).toBe(1);
  });

  it.each([0, 3, -1, 1.5])("refuses version %s, which was never published", (version) => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    s = act(s, publish(), "ana");
    expect(status(() => act(s, { type: "memberapp.live", id: "notes", version }, "ana"))).toBe(400);
  });

  it("lets an owner stop any app, and nobody else who does not run it", () => {
    const { state } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    expect(
      status(() => act(s, { type: "memberapp.live", id: "notes", version: null }, "max")),
    ).toBe(403);
    expect(app(act(s, { type: "memberapp.live", id: "notes", version: null })).live).toBeNull();
    expect(status(() => act(s, { type: "memberapp.delete", id: "notes" }, "max"))).toBe(403);
  });

  it("deleting takes the app offline, clears who was on it and keeps its name reserved", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    s = act(s, publish(), "ana");
    s = act(
      s,
      settings("notes", { managers: [ids.ana], people: [{ memberId: ids.max, powers: [] }] }),
      "ana",
    );
    const result = applyCommand(s, "ana-sub", { type: "memberapp.delete", id: "notes" }, meta());
    expect(app(result.state)).toMatchObject({ live: null, deletedAt: "2026-11-19T12:00:00Z" });
    expect(result.state.apps.some((item) => item.id === "notes")).toBe(false);
    expect(result.audit).toMatchObject({ action: "memberapp.delete", targetId: "notes" });
    expect(permissionsOf(result.state, ids.ana)).not.toContain("app.notes.open");
    expect(permissionsOf(result.state, ids.owner)).not.toContain("app.notes.open");
    expect(catalogFor(result.state).map((item) => item.id)).not.toContain("notes");
    expect(status(() => act(result.state, settings("notes")))).toBe(400);
    expect(status(() => act(result.state, { type: "memberapp.delete", id: "notes" }, "ana"))).toBe(
      404,
    );
  });
});

describe("sharing a member app", () => {
  it("lets its manager add people at once", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    s = act(
      s,
      settings("notes", { managers: [ids.ana], people: [{ memberId: ids.max, powers: [] }] }),
      "ana",
    );
    expect(permissionsOf(s, ids.max)).toContain("app.notes.open");
    expect(permissionsOf(s, ids.sam)).not.toContain("app.notes.open");
  });

  it("goes Public the moment an owner of the app saves it as Public: no Slice admin has to agree", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    const saved = applyCommand(
      s,
      "ana-sub",
      settings("notes", {
        visibility: "public",
        managers: [ids.ana],
        people: [{ memberId: ids.max, powers: [] }],
      }),
      meta(),
    );
    s = saved.state;
    expect(s.apps.find((item) => item.id === "notes")).toMatchObject({
      visibility: "public",
      people: [{ memberId: ids.max, powers: [] }],
    });
    expect(app(s)).toMatchObject({ publicApproved: true, publicRequestedBy: null });
    expect(saved.audit.after).toMatchObject({ visibility: "public", publicRequested: false });
    // Every member can open it, not only the people named on it.
    expect(permissionsOf(s, ids.sam)).toContain("app.notes.open");
  });

  it("switches either way whenever its owner says, and a Slice admin can too", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    s = act(s, settings("notes", { visibility: "public", managers: [ids.ana] }), "ana");
    expect(permissionsOf(s, ids.sam)).toContain("app.notes.open");
    s = act(s, settings("notes", { managers: [ids.ana] }), "ana");
    expect(permissionsOf(s, ids.sam)).not.toContain("app.notes.open");
    s = act(s, settings("notes", { visibility: "public", managers: [ids.ana] }));
    expect(permissionsOf(s, ids.sam)).toContain("app.notes.open");
    expect(app(s).publicRequestedBy).toBeNull();
  });

  it("makes an app that was waiting for a Slice admin's OK Public from the next change anyone saves", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    s = act(s, settings("notes", { managers: [ids.ana] }), "ana");
    // As it was left by the earlier rule: asked for, still Private.
    const waiting = structuredClone(s);
    waiting.memberApps.find((item) => item.id === "notes")!.publicRequestedBy = ids.ana;
    expect(permissionsOf(waiting, ids.sam)).not.toContain("app.notes.open");
    // Until then its owner is still told who asked.
    expect(
      memberView(waiting, "ana-sub").apps.find((item) => item.id === "notes")!.member!.manage!
        .publicRequestedBy,
    ).toBeTruthy();
    // Somebody else changes something unrelated.
    const next = act(waiting, { type: "profile.update", name: "Max", title: "" }, "max");
    expect(app(next)).toMatchObject({ publicApproved: true, publicRequestedBy: null });
    expect(next.apps.find((item) => item.id === "notes")!.visibility).toBe("public");
    expect(permissionsOf(next, ids.sam)).toContain("app.notes.open");
    // A deleted app that was waiting stays as it is.
    const gone = structuredClone(waiting);
    gone.memberApps.find((item) => item.id === "notes")!.deletedAt = "2026-11-19T12:00:00Z";
    expect(
      app(act(gone, { type: "profile.update", name: "Max", title: "" }, "max")).publicRequestedBy,
    ).toBe(ids.ana);
  });

  it("does not ask for approval on a built-in app", () => {
    const { state, ids } = organization();
    const s = act(state, settings("example", { visibility: "public" }));
    expect(permissionsOf(s, ids.sam)).toContain("app.example.open");
  });

  it("keeps the app of someone who is removed", () => {
    const { state, ids } = organization();
    let s = act(state, create(), "ana");
    s = act(s, settings("notes", { visibility: "public", managers: [ids.ana, ids.max] }), "ana");
    s = act(s, { type: "member.remove", id: ids.ana });
    expect(app(s)).toMatchObject({ createdBy: ids.ana, publicRequestedBy: null, deletedAt: null });
    expect(s.apps.find((item) => item.id === "notes")!.managers).toEqual([ids.max]);
  });
});

describe("when a member app was last updated", () => {
  const at = (state: State, now: string, command: unknown) =>
    applyCommand(state, "ana-sub", command, { id: crypto.randomUUID(), now }).state;
  const updated = (state: State) =>
    memberView(state, "ana-sub").apps.find((app) => app.id === "notes")!.member!.updatedAt;

  it("is when what people get last changed: a live version, not a preview or going offline", () => {
    let s = at(organization().state, "2026-11-19T12:00:00Z", create());
    // Nothing published yet: the day it was started stands in.
    expect(updated(s)).toBe("2026-11-19T12:00:00Z");
    s = at(s, "2026-11-20T09:00:00Z", publish());
    expect(updated(s)).toBe("2026-11-20T09:00:00Z");
    // A preview is for its owners and editors only.
    s = at(s, "2026-11-21T09:00:00Z", publish("notes", { preview: true }));
    expect(updated(s)).toBe("2026-11-20T09:00:00Z");
    // Making the preview live is an update.
    s = at(s, "2026-11-22T09:00:00Z", { type: "memberapp.live", id: "notes", version: 2 });
    expect(updated(s)).toBe("2026-11-22T09:00:00Z");
    // Going offline gives people nothing new.
    s = at(s, "2026-11-23T09:00:00Z", { type: "memberapp.live", id: "notes", version: null });
    expect(updated(s)).toBe("2026-11-22T09:00:00Z");
  });
});

describe("owners, editors and viewers of a member app", () => {
  /** Ana's Notes with one version live: Max edits it and Sam views it. */
  function shared() {
    const { state, ids } = organization();
    let s = act(state, { type: "profile.update", name: "Ana", title: "" }, "ana");
    s = act(act(s, create(), "ana"), publish(), "ana");
    s = act(
      s,
      settings("notes", {
        managers: [ids.ana],
        editors: [ids.max],
        people: [{ memberId: ids.sam, powers: [] }],
      }),
      "ana",
    );
    return { state: s, ids };
  }
  const live = (version: number | null) => ({ type: "memberapp.live", id: "notes", version });
  const view = (state: State, name: string) =>
    memberView(state, `${name}-sub`, { appHost: "slice.example" }).apps.find(
      (item) => item.id === "notes",
    )!;

  it("stores the editors an owner names, and nobody else can name any", () => {
    const { state, ids } = shared();
    expect(state.apps.find((item) => item.id === "notes")).toEqual({
      id: "notes",
      visibility: "private",
      managers: [ids.ana],
      editors: [ids.max],
      people: [{ memberId: ids.sam, powers: [] }],
    });
    const change = settings("notes", { managers: [ids.ana, ids.max] });
    expect(status(() => act(state, change, "max"))).toBe(403);
    expect(status(() => act(state, change, "sam"))).toBe(403);
    expect(status(() => act(state, settings("notes", { editors: ["nobody"] }), "ana"))).toBe(400);
  });

  it("lets an editor publish, preview and choose which version is live", () => {
    const { state } = shared();
    let s = act(state, publish("notes", { preview: true }), "max");
    expect(app(s)).toMatchObject({ live: 1, preview: 2, latest: 2 });
    s = act(s, live(2), "max");
    expect(app(s)).toMatchObject({ live: 2, preview: null });
    s = act(s, publish(), "max");
    expect(app(s)).toMatchObject({ live: 3, latest: 3 });
    s = act(s, live(1), "max");
    expect(app(s).live).toBe(1);
    s = act(s, { type: "memberapp.preview", id: "notes", version: 3 }, "max");
    expect(app(s).preview).toBe(3);
  });

  it("leaves taking it offline, deleting it and sharing it to its owners", () => {
    const { state } = shared();
    expect(status(() => act(state, live(null), "max"))).toBe(403);
    expect(status(() => act(state, { type: "memberapp.delete", id: "notes" }, "max"))).toBe(403);
    expect(status(() => act(state, settings("notes", { visibility: "public" }), "max"))).toBe(403);
    // Nothing changed, and the owner still can.
    expect(app(state)).toMatchObject({ live: 1, deletedAt: null });
    expect(app(act(state, live(null), "ana")).live).toBeNull();
    expect(app(act(state, { type: "memberapp.delete", id: "notes" }, "ana")).deletedAt).toBe(
      "2026-11-19T12:00:00Z",
    );
  });

  it("lets only an owner put an app live while nothing is live", () => {
    const { state } = shared();
    // The owner took it offline. An editor cannot bring it back, by either way of going live.
    const offline = act(state, live(null), "ana");
    expect(status(() => act(offline, live(1), "max"))).toBe(403);
    expect(status(() => act(offline, publish(), "max"))).toBe(403);
    expect(app(offline).live).toBeNull();
    // They can still work on it: a preview changes nothing anyone else sees.
    const worked = act(offline, publish("notes", { preview: true }), "max");
    expect(app(worked)).toMatchObject({ live: null, preview: 2 });
    expect(app(act(worked, live(2), "ana")).live).toBe(2);
    // The same holds before an app's first version has ever gone live.
    const { state: fresh, ids } = organization();
    let s = act(fresh, create(), "ana");
    s = act(s, settings("notes", { managers: [ids.ana], editors: [ids.max] }), "ana");
    expect(status(() => act(s, publish(), "max"))).toBe(403);
    s = act(s, publish("notes", { preview: true }), "max");
    expect(status(() => act(s, live(1), "max"))).toBe(403);
    expect(app(act(s, live(1), "ana")).live).toBe(1);
  });

  it("lets a viewer open it and change nothing", () => {
    const { state, ids } = shared();
    expect(permissionsOf(state, ids.sam)).toContain("app.notes.open");
    for (const command of [
      publish(),
      publish("notes", { preview: true }),
      live(1),
      live(null),
      { type: "memberapp.preview", id: "notes", version: 1 },
      { type: "memberapp.delete", id: "notes" },
    ])
      expect(status(() => act(state, command, "sam"))).toBe(403);
  });

  it("gives a person one role: the highest they were named with", () => {
    const { state, ids } = shared();
    const s = act(
      state,
      settings("notes", {
        managers: [ids.ana],
        editors: [ids.ana, ids.max],
        people: [
          { memberId: ids.ana, powers: [] },
          { memberId: ids.max, powers: [] },
          { memberId: ids.sam, powers: [] },
        ],
      }),
      "ana",
    );
    expect(s.apps.find((item) => item.id === "notes")).toMatchObject({
      managers: [ids.ana],
      editors: [ids.max],
      people: [{ memberId: ids.sam, powers: [] }],
    });
  });

  it("keeps the editors when a page loaded before editors existed saves the settings", () => {
    const { state, ids } = shared();
    const s = act(state, settings("notes", { managers: [ids.ana], people: [] }), "ana");
    expect(s.apps.find((item) => item.id === "notes")).toMatchObject({
      editors: [ids.max],
      people: [],
    });
    // Sent as an empty list, it removes them.
    const none = act(s, settings("notes", { managers: [ids.ana], editors: [] }), "ana");
    expect(none.apps.find((item) => item.id === "notes")!.editors).toEqual([]);
  });

  it("takes a removed member off the editors", () => {
    const { state, ids } = shared();
    const s = act(state, { type: "member.remove", id: ids.max });
    expect(s.apps.find((item) => item.id === "notes")!.editors).toEqual([]);
  });

  it("shows an editor the preview, and a viewer what is live", () => {
    const { state } = shared();
    const s = act(state, publish("notes", { preview: true }), "max");
    const edits = (name: string) => view(s, name).canEdit;
    expect(shownVersion(app(s), edits("max"))).toBe(2);
    expect(shownVersion(app(s), edits("ana"))).toBe(2);
    expect(shownVersion(app(s), edits("sam"))).toBe(1);
  });

  it("tells an editor what they need to work on it, and nothing about who it is shared with", () => {
    const { state, ids } = shared();
    // Ana has made it Public, which every member is told; who is named on it is her business.
    const s = act(
      state,
      settings("notes", {
        visibility: "public",
        managers: [ids.ana],
        editors: [ids.max],
        people: [{ memberId: ids.sam, powers: [] }],
      }),
      "ana",
    );
    expect(view(s, "max")).toEqual({
      id: "notes",
      canOpen: true,
      canManage: false,
      canEdit: true,
      role: "editor",
      visibility: "public",
      managers: ["Ana"],
      owners: [{ id: ids.ana, name: "Ana", title: "", made: true }],
      member: {
        name: "Team notes",
        description: "Notes the team shares.",
        icon: null,
        live: true,
        updatedAt: "2026-11-19T12:00:00Z",
        manage: {
          powers: [],
          liveVersion: 1,
          preview: null,
          latest: 1,
          publicApproved: true,
          publicRequestedBy: null,
          brief: null,
          tools: null,
        },
      },
    });
    expect(memberView(s, "max-sub").counts).toBeUndefined();
    expect(view(s, "ana")).toMatchObject({
      canManage: true,
      canEdit: true,
      role: "owner",
      settings: { editors: [ids.max] },
      member: { manage: { publicRequestedBy: null } },
    });
    expect(view(s, "sam")).toMatchObject({ canManage: false, canEdit: false, role: "viewer" });
    expect(view(s, "sam").member!.manage).toBeUndefined();
    expect(view(s, "sam").settings).toBeUndefined();
  });
});

describe("starting an app from the Build page", () => {
  const brief = { audience: "team", saves: true };

  it("keeps what the maker said, so the message for their AI can be written again", () => {
    const { state } = organization();
    const started = act(state, create("notes", { brief }), "ana");
    expect(started.memberApps[0]).toMatchObject({ id: "notes", latest: 0, live: null, brief });
    const told = memberView(started, "ana-sub", { appHost: "slice.example" }).apps.find(
      (item) => item.id === "notes",
    )!;
    expect(told.member).toMatchObject({ live: false, manage: { latest: 0, brief } });
    // Publishing describes the app anew and leaves what its maker first said alone.
    expect(act(started, publish(), "ana").memberApps[0].brief).toEqual(brief);
    // An app an AI created has none.
    const byAi = act(state, create("other"), "ana");
    expect(byAi.memberApps[0]).not.toHaveProperty("brief");
    expect(
      memberView(byAi, "ana-sub").apps.find((item) => item.id === "other")!.member!.manage!.brief,
    ).toBeNull();
  });

  it("refuses an audience it does not know", () => {
    const { state } = organization();
    const bad = create("notes", { brief: { audience: "clients", saves: false } });
    expect(status(() => act(state, bad, "ana"))).toBe(400);
  });

  it("tells an active member how many apps they have made and how many they can have", () => {
    const { state } = organization();
    const on: { appHost: string; appServer?: boolean } = { appHost: "slice.example" };
    const making = (from: State, name: string, options = on) =>
      memberView(from, `${name}-sub`, options).making;
    expect(making(state, "ana")).toMatchObject({ used: 0, most: 5, saves: false });
    let next = act(act(state, create("one"), "ana"), create("two"), "ana");
    next = act(next, create("theirs"), "max");
    expect(making(next, "ana")).toMatchObject({ used: 2, most: 5, saves: false });
    // A deleted app no longer counts, and an owner has no limit.
    next = act(next, { type: "memberapp.delete", id: "one" }, "ana");
    expect(making(next, "ana")).toMatchObject({ used: 1 });
    expect(making(next, "owner")).toMatchObject({ used: 0, most: null, saves: false });
    // Whether an app can save data yet comes from the server, not from a guess on the page.
    expect(making(next, "ana", { ...on, appServer: true })).toMatchObject({ saves: true });
    // Nothing is said while member apps are off, or to someone who is not active yet.
    expect(memberView(next, "ana-sub").making).toBeUndefined();
    expect(making(next, "pia")).toBeUndefined();
  });
});

describe("what a Slice admin says an app is told about people", () => {
  const tell = (details: string | null, id = "notes") => ({
    type: "memberapp.history",
    id,
    details,
  });
  const made = () => {
    const { state, ids } = organization();
    return { ids, state: act(act(state, create(), "ana"), publish(), "ana") };
  };

  it("is nothing until a Slice admin says, and nobody else can: not even the person who runs the app", () => {
    const { state, ids } = made();
    expect(app(state).historyDetails ?? null).toBeNull();
    expect(status(() => act(state, tell("all"), "ana"))).toBe(403);
    expect(status(() => act(state, tell("offered"), "max"))).toBe(403);
    const told = act(state, tell("all"));
    expect(app(told).historyDetails).toEqual({
      level: "all",
      by: ids.owner,
      at: "2026-11-19T12:00:00Z",
    });
    expect(app(act(told, tell("offered"))).historyDetails?.level).toBe("offered");
    expect(app(act(told, tell(null))).historyDetails).toBeNull();
    // A publish does not undo it: it is about the app, not about one version.
    expect(app(act(told, publish(), "ana")).historyDetails?.level).toBe("all");
  });

  it("knows only the two levels, and is never given to a skill or an app that is not there", () => {
    const { state } = made();
    expect(status(() => act(state, tell("everything")))).toBe(400);
    expect(status(() => act(state, tell("all", "nowhere")))).toBe(404);
    const skilled = act(state, create("playbook", { kind: "skill" }), "ana");
    expect(status(() => act(skilled, tell("all", "playbook")))).toBe(400);
  });
});

describe("the kinds of file an app says it opens", () => {
  it("are the live version's: a publish sets them, a preview leaves them, and going offline keeps them", () => {
    const { state } = organization();
    let s = act(act(state, create(), "ana"), publish(), "ana");
    expect(app(s).opens ?? []).toEqual([]);
    s = act(s, publish("notes", { opens: ["csv", "tsv"] }), "ana");
    expect(app(s).opens).toEqual(["csv", "tsv"]);
    s = act(s, publish("notes", { opens: ["xlsx"], preview: true }), "ana");
    expect(app(s).opens).toEqual(["csv", "tsv"]);
    s = act(s, { type: "memberapp.live", id: "notes", version: null }, "ana");
    expect(app(s).opens).toEqual(["csv", "tsv"]);
  });

  it("follow the version that is made live, as its record describes it", () => {
    const { state } = organization();
    let s = act(act(state, create(), "ana"), publish("notes", { opens: ["csv"] }), "ana");
    s = act(s, publish("notes", { opens: ["xlsx"], preview: true }), "ana");
    const as = { name: "Team notes", description: "Notes the team shares.", powers: [] };
    s = act(s, { type: "memberapp.live", id: "notes", version: 2, as: { ...as, opens: ["xlsx"] } });
    expect(app(s).opens).toEqual(["xlsx"]);
    // A version that opens nothing says so.
    s = act(s, { type: "memberapp.live", id: "notes", version: 1, as });
    expect(app(s).opens).toEqual([]);
  });

  it("are refused when one is not an ending", () => {
    const { state } = organization();
    const s = act(state, create(), "ana");
    expect(status(() => act(s, publish("notes", { opens: ["CSV"] }), "ana"))).toBe(400);
    expect(
      status(() =>
        act(s, publish("notes", { opens: Array.from({ length: 21 }, (_, at) => `k${at}`) }), "ana"),
      ),
    ).toBe(400);
  });
});

describe("a Slice admin's say on which apps are offered in Files", () => {
  const agree = (opens: string[] | null, id = "notes") => ({ type: "memberapp.files", id, opens });
  const made = () => {
    const { state, ids } = organization();
    const s = act(act(state, create(), "ana"), publish("notes", { opens: ["csv", "tsv"] }), "ana");
    return { ids, state: s };
  };

  it("is no until a Slice admin agrees to the list they were shown, and nobody else can", () => {
    const { state, ids } = made();
    expect(app(state).filesAllowed ?? null).toBeNull();
    // Not the person who runs the app, and not someone who does not.
    let said = "";
    try {
      act(state, agree(["csv", "tsv"]), "ana");
    } catch (error) {
      said = (error as Error).message;
    }
    expect(said).toBe("Only a Slice admin can say which apps open members' files.");
    expect(status(() => act(state, agree(["csv", "tsv"]), "ana"))).toBe(403);
    expect(status(() => act(state, agree(["csv", "tsv"]), "max"))).toBe(403);
    const told = act(state, agree(["csv", "tsv"]));
    expect(app(told).filesAllowed).toEqual({
      opens: ["csv", "tsv"],
      by: ids.owner,
      at: "2026-11-19T12:00:00Z",
    });
    expect(app(act(told, agree(null))).filesAllowed).toBeNull();
  });

  it("refuses a list that is not the app's own just now, so nothing is agreed to unseen", () => {
    const { state } = made();
    let said = "";
    try {
      act(state, agree(["csv"]));
    } catch (error) {
      said = (error as Error).message;
    }
    expect(said).toBe("This app's list of files changed. Reload and read it again.");
    expect(status(() => act(state, agree(["csv"])))).toBe(409);
    expect(status(() => act(state, agree(["csv", "tsv", "xlsx"])))).toBe(409);
  });

  it("keeps what was agreed to when the app later adds an ending, which nobody agreed to", () => {
    const { state } = made();
    let s = act(state, agree(["csv", "tsv"]));
    s = act(s, publish("notes", { opens: ["csv", "tsv", "xlsx"] }), "ana");
    expect(app(s).opens).toEqual(["csv", "tsv", "xlsx"]);
    expect(app(s).filesAllowed!.opens).toEqual(["csv", "tsv"]);
  });

  it("is never given to a skill, to an app that opens nothing or is offline, or to one that is not there", () => {
    const { state } = made();
    expect(status(() => act(state, agree(["csv"], "nowhere")))).toBe(404);
    expect(status(() => act(state, { type: "memberapp.files", id: "notes", opens: "csv" }))).toBe(
      400,
    );
    const skilled = act(state, create("playbook", { kind: "skill" }), "ana");
    expect(status(() => act(skilled, agree([], "playbook")))).toBe(400);
    const plain = act(act(state, create("plain"), "ana"), publish("plain"), "ana");
    expect(status(() => act(plain, agree([], "plain")))).toBe(409);
    const off = act(state, { type: "memberapp.live", id: "notes", version: null }, "ana");
    expect(status(() => act(off, agree(["csv", "tsv"])))).toBe(409);
    // Taking the say back is always possible, whatever the app has become.
    expect(app(act(off, agree(null))).filesAllowed ?? null).toBeNull();
  });
});

describe("a Slice admin's say on whether an app may ask the outside model", () => {
  const allow = (yes: boolean, id = "notes") => ({ type: "memberapp.model", id, allow: yes });
  const made = () => {
    const { state, ids } = organization();
    return { ids, state: act(act(state, create(), "ana"), publish(), "ana") };
  };

  it("is no until a Slice admin says, and nobody else can: not even the person who runs the app", () => {
    const { state, ids } = made();
    expect(app(state).modelAccess ?? null).toBeNull();
    expect(status(() => act(state, allow(true), "ana"))).toBe(403);
    expect(status(() => act(state, allow(true), "max"))).toBe(403);
    const told = act(state, allow(true));
    expect(app(told).modelAccess).toEqual({ by: ids.owner, at: "2026-11-19T12:00:00Z" });
    // A publish does not undo it: it is about the app, not about one version.
    expect(app(act(told, publish(), "ana")).modelAccess).not.toBeNull();
    expect(app(act(told, allow(false))).modelAccess).toBeNull();
  });

  it("is never given to a skill or to an app that is not there", () => {
    const { state } = made();
    expect(status(() => act(state, allow(true, "nowhere")))).toBe(404);
    expect(status(() => act(state, { type: "memberapp.model", id: "notes", allow: "yes" }))).toBe(
      400,
    );
    const skilled = act(state, create("playbook", { kind: "skill" }), "ana");
    expect(status(() => act(skilled, allow(true, "playbook")))).toBe(400);
  });
});

describe("a Slice admin's say on whether an app has pages open to people outside Slice", () => {
  const allow = (yes: boolean, id = "notes") => ({ type: "memberapp.open", id, allow: yes });
  const made = () => {
    const { state, ids } = organization();
    return { ids, state: act(act(state, create(), "ana"), publish(), "ana") };
  };

  it("is no until a Slice admin says, and nobody else can: not even the person who runs the app", () => {
    const { state, ids } = made();
    expect(app(state).openPages ?? null).toBeNull();
    expect(status(() => act(state, allow(true), "ana"))).toBe(403);
    expect(status(() => act(state, allow(true), "max"))).toBe(403);
    const told = act(state, allow(true));
    expect(app(told).openPages).toEqual({ by: ids.owner, at: "2026-11-19T12:00:00Z" });
    // A publish does not undo it: it is about the app, not about one version.
    expect(app(act(told, publish(), "ana")).openPages).not.toBeNull();
    expect(app(act(told, allow(false))).openPages).toBeNull();
  });

  it("is never given to a skill or to an app that is not there", () => {
    const { state } = made();
    expect(status(() => act(state, allow(true, "nowhere")))).toBe(404);
    expect(status(() => act(state, { type: "memberapp.open", id: "notes", allow: "yes" }))).toBe(
      400,
    );
    const skilled = act(state, create("playbook", { kind: "skill" }), "ana");
    expect(status(() => act(skilled, allow(true, "playbook")))).toBe(400);
  });
});

describe("an app's tools, which reach people as soon as they are live", () => {
  const one = { digest: "1".repeat(32), count: 2 };
  const two = { digest: "2".repeat(32), count: 2 };
  const approve = (digest: string | null) => ({
    type: "memberapp.tools",
    id: "notes",
    approve: digest,
  });
  const app = (state: State) => state.memberApps.find((item) => item.id === "notes")!;
  const published = () => {
    const { state, ids } = organization();
    return {
      ids,
      state: act(act(state, create(), "ana"), publish("notes", { tools: one }), "ana"),
    };
  };

  it("records what the live version offers, and offers it without anyone agreeing first", () => {
    const { state } = published();
    expect(app(state).tools).toEqual(one);
    expect(app(state).toolsApproved ?? null).toBeNull();
    expect(toolsApproved(app(state))).toBe(true);
    // A version with no tools offers none.
    expect(app(act(state, publish(), "ana")).tools).toBeNull();
  });

  it("still lets a Slice admin record having read them, which decides nothing", () => {
    const { state, ids } = published();
    expect(status(() => act(state, approve(one.digest), "ana"))).toBe(403);
    expect(status(() => act(state, approve(one.digest), "max"))).toBe(403);
    const agreed = act(state, approve(one.digest));
    expect(app(agreed).toolsApproved).toEqual({
      digest: one.digest,
      by: ids.owner,
      at: "2026-11-19T12:00:00Z",
    });
    expect(toolsApproved(app(agreed))).toBe(true);
  });

  it("refuses an OK for tools other than the ones that are live", () => {
    const { state } = published();
    expect(status(() => act(state, approve(two.digest)))).toBe(409);
    // Nothing is live: nothing to agree to.
    const offline = act(state, { type: "memberapp.live", id: "notes", version: null }, "ana");
    expect(status(() => act(offline, approve(one.digest)))).toBe(409);
    // No tools at all.
    expect(status(() => act(act(state, publish(), "ana"), approve(one.digest)))).toBe(409);
    expect(status(() => act(state, approve("not-a-fingerprint")))).toBe(400);
  });

  it("goes on offering tools when they change: a new version needs nobody's OK", () => {
    const agreed = act(published().state, approve(one.digest));
    const same = act(agreed, publish("notes", { tools: one }), "ana");
    expect(toolsApproved(app(same))).toBe(true);
    const changed = act(agreed, publish("notes", { tools: two }), "ana");
    expect(app(changed).tools).toEqual(two);
    expect(toolsApproved(app(changed))).toBe(true);
    // Going back to an earlier version offers that version's tools.
    const back = act(
      changed,
      {
        type: "memberapp.live",
        id: "notes",
        version: 1,
        as: { name: "Team notes", description: "Notes the team shares.", powers: [], tools: one },
      },
      "ana",
    );
    expect(toolsApproved(app(back))).toBe(true);
  });

  it("leaves what is live, and its OK, alone when a preview is published", () => {
    const agreed = act(published().state, approve(one.digest));
    const previewing = act(agreed, publish("notes", { tools: two, preview: true }), "ana");
    expect(app(previewing).tools).toEqual(one);
    expect(toolsApproved(app(previewing))).toBe(true);
  });

  it("keeps offering them when a Slice admin takes their note back", () => {
    const agreed = act(published().state, approve(one.digest));
    expect(status(() => act(agreed, approve(null), "ana"))).toBe(403);
    const withdrawn = act(agreed, approve(null));
    expect(app(withdrawn).toolsApproved).toBeNull();
    expect(toolsApproved(app(withdrawn))).toBe(true);
  });

  it("tells the people who run the app how many tools it offers, and that they are offered", () => {
    const { state, ids } = published();
    const told = (from: State) =>
      memberView(from, "ana-sub").apps.find((item) => item.id === "notes")!.member!.manage!.tools;
    expect(told(state)).toEqual({ ...one, approved: true });
    expect(told(act(state, approve(one.digest)))).toEqual({ ...one, approved: true });
    expect(
      told(act(state, { type: "memberapp.live", id: "notes", version: null }, "ana")),
    ).toBeNull();
    // Someone merely on the app is not told.
    const shared = act(
      state,
      settings("notes", { managers: [ids.ana], people: [{ memberId: ids.max, powers: [] }] }),
      "ana",
    );
    expect(
      memberView(shared, "max-sub").apps.find((item) => item.id === "notes")!.member!.manage,
    ).toBeUndefined();
  });
});

describe("what each person is told about member apps", () => {
  /** Ana runs "notes" (published, with a power); Max is on it; Sam is not. */
  function shared() {
    const { state, ids } = organization();
    let s = act(state, { type: "profile.update", name: "Ana", title: "" }, "ana");
    s = act(s, create(), "ana");
    s = act(s, publish("notes", { powers: [{ id: "edit", label: "Edit notes" }] }), "ana");
    s = act(
      s,
      settings("notes", { managers: [ids.ana], people: [{ memberId: ids.max, powers: [] }] }),
      "ana",
    );
    return { state: s, ids };
  }
  const told = (state: State, name: string, id = "notes") =>
    memberView(state, `${name}-sub`, { appHost: "slice.example" }).apps.find(
      (item) => item.id === id,
    );

  it("tells the people who run an app everything needed to manage it", () => {
    const { state, ids } = shared();
    expect(told(state, "ana")).toMatchObject({
      id: "notes",
      canOpen: true,
      canManage: true,
      visibility: "private",
      managers: ["Ana"],
      settings: { id: "notes", managers: [ids.ana] },
      member: {
        name: "Team notes",
        description: "Notes the team shares.",
        icon: null,
        live: true,
        manage: {
          powers: [{ id: "edit", label: "Edit notes" }],
          liveVersion: 1,
          preview: null,
          latest: 1,
          publicApproved: false,
          publicRequestedBy: null,
        },
      },
    });
  });

  it("tells someone on the app only what they need to open it", () => {
    const { state } = shared();
    const view = told(state, "max")!;
    expect(view).toMatchObject({
      canOpen: true,
      canManage: false,
      member: { name: "Team notes", description: "Notes the team shares.", live: true },
    });
    expect(view.member).not.toHaveProperty("manage");
    expect(view).not.toHaveProperty("settings");
  });

  it("does not mention the app to someone who is not on it", () => {
    const { state } = shared();
    expect(told(state, "sam")).toBeUndefined();
    expect(told(state, "pia")).toBeUndefined();
    expect(memberView(state, "sam-sub").permissions).not.toContain("app.notes.open");
  });

  it("shows a Slice admin every member app, with nothing waiting for their OK", () => {
    const { state, ids } = shared();
    const made = act(
      state,
      settings("notes", {
        visibility: "public",
        managers: [ids.ana],
        people: [{ memberId: ids.max, powers: [] }],
      }),
      "ana",
    );
    expect(told(made, "owner")).toMatchObject({
      canManage: true,
      visibility: "public",
      member: { manage: { publicApproved: true, publicRequestedBy: null } },
    });
    expect(told(made, "ana")!.member!.manage!.publicRequestedBy).toBeNull();
  });

  it("keeps an offline app in view, marked as not live, and drops a deleted one", () => {
    const { state } = shared();
    const offline = act(state, { type: "memberapp.live", id: "notes", version: null }, "ana");
    expect(told(offline, "ana")!.member).toMatchObject({
      live: false,
      manage: { liveVersion: null },
    });
    expect(told(offline, "max")!.member).toMatchObject({ live: false });
    const deleted = act(state, { type: "memberapp.delete", id: "notes" }, "ana");
    expect(told(deleted, "ana")).toBeUndefined();
    expect(told(deleted, "owner")).toBeUndefined();
  });

  it("says where member apps live, or that they are off", () => {
    const { state } = shared();
    expect(memberView(state, "ana-sub", { appHost: "slice.example" }).appHost).toBe(
      "slice.example",
    );
    expect(memberView(state, "ana-sub").appHost).toBeNull();
    // Built-in apps are listed as before, for everyone.
    expect(memberView(state, "sam-sub").apps.map((item) => item.id)).toEqual(["example"]);
  });
});

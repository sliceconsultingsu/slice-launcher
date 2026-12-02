import { describe, expect, it } from "vitest";
import {
  applyCommand,
  choosePhoto,
  emptyState,
  enroll,
  memberView,
  photoUndecided,
  setPhoto,
} from "./domain";
import type { State } from "./contracts";

// What the browser is told about apps: enough to draw each person's launcher and app page, and
// the full settings only for the apps they run.
const meta = { id: "event-1", now: "2026-11-18T12:00:00Z" };
const next = () => ({ ...meta, id: crypto.randomUUID() });
const identity = (name: string) => ({
  subject: `${name}-sub`,
  email: `${name}@example.test`,
  emailManaged: true,
});
function act(state: State, command: unknown, actor = "owner") {
  return applyCommand(state, `${actor}-sub`, command, next()).state;
}
/** An owner, active members Ana and Max, a pending Pat and an invited Ivy. */
function organization() {
  let state = enroll(emptyState("owner@example.test"), identity("owner"), meta).state;
  const ids: Record<string, string> = {};
  for (const name of ["ana", "max", "pat"]) {
    state = enroll(state, identity(name), next()).state;
    ids[name] = state.members.find((m) => m.subject === `${name}-sub`)!.id;
    if (name === "pat") continue;
    state = act(state, { type: "profile.update", name: `${name} Example`, title: "" }, name);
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
  state = act(state, {
    type: "member.add",
    email: "ivy@example.test",
    name: "Ivy Example",
    levelId: "member",
  });
  ids.ivy = state.members.find((m) => m.email === "ivy@example.test")!.id;
  return { state, ids };
}
const settings = (overrides: Record<string, unknown> = {}) => ({
  type: "app.update",
  id: "example",
  visibility: "private",
  managers: [],
  people: [],
  ...overrides,
});
const example = (state: State, name: string) =>
  memberView(state, `${name}-sub`).apps.find((app) => app.id === "example")!;

describe("what each person is told about an app", () => {
  it("lists every catalog app, closed by default to everyone but owners", () => {
    const { state } = organization();
    expect(example(state, "ana")).toEqual({
      id: "example",
      canOpen: false,
      canManage: false,
      canEdit: false,
      role: null,
      visibility: "private",
      managers: [],
      owners: [],
    });
    // A Slice admin manages every app without being named on it.
    expect(example(state, "owner")).toMatchObject({
      canOpen: true,
      canManage: true,
      canEdit: true,
      role: null,
    });
  });

  it("tells a member they can open an app they were added to, and who runs it", () => {
    const { state, ids } = organization();
    const s = act(
      state,
      settings({ managers: [ids.max], people: [{ memberId: ids.ana, powers: ["admin"] }] }),
    );
    const view = memberView(s, "ana-sub");
    expect(example(s, "ana")).toEqual({
      id: "example",
      canOpen: true,
      canManage: false,
      canEdit: false,
      role: "viewer",
      visibility: "private",
      managers: ["max Example"],
      owners: [{ id: ids.max, name: "max Example", title: "" }],
    });
    expect(view.counts).toBeUndefined();
    expect(view.permissions).toContain("app.example.admin");
  });

  it("gives the people who run an app its settings and the size of Slice", () => {
    const { state, ids } = organization();
    const s = act(state, settings({ managers: [ids.max] }));
    const view = memberView(s, "max-sub");
    expect(example(s, "max")).toEqual({
      id: "example",
      canOpen: true,
      canManage: true,
      canEdit: true,
      role: "owner",
      visibility: "private",
      managers: ["max Example"],
      owners: [{ id: ids.max, name: "max Example", title: "" }],
      settings: {
        id: "example",
        visibility: "private",
        managers: [ids.max],
        editors: [],
        people: [],
      },
    });
    // The owner, Ana and Max are active; Ivy is invited; Pat is pending and counted in neither.
    expect(view.counts).toEqual({ active: 3, invited: 1 });
    expect(memberView(s, "owner-sub").counts).toEqual({ active: 3, invited: 1 });
  });

  it("tells a pending person nothing about who runs an app", () => {
    const { state, ids } = organization();
    const s = act(state, settings({ visibility: "public", managers: [ids.max] }));
    expect(example(s, "pat")).toEqual({
      id: "example",
      canOpen: false,
      canManage: false,
      canEdit: false,
      role: null,
      visibility: "public",
      managers: [],
      owners: [],
    });
  });

  it("names who runs an app only to people who could already see those names", () => {
    const { state, ids } = organization();
    // Ana's level cannot see the member directory.
    let s = act(state, { type: "level.save", name: "No directory", permissions: [] });
    const level = s.levels.find((item) => item.name === "No directory")!.id;
    s = act(s, {
      type: "member.update",
      id: ids.ana,
      status: "active",
      levelId: level,
      allow: [],
      deny: [],
      owner: false,
    });
    s = act(s, settings({ managers: [ids.max] }));
    expect(memberView(s, "ana-sub").members).toEqual([]);
    expect(example(s, "ana").managers).toEqual([]);
    expect(example(s, "ana").owners).toEqual([]);
    // Once she is on the app she can see who runs it.
    s = act(s, settings({ managers: [ids.max], people: [{ memberId: ids.ana, powers: [] }] }));
    expect(example(s, "ana").managers).toEqual(["max Example"]);
    expect(example(s, "ana").owners.map((owner) => owner.id)).toEqual([ids.max]);
  });

  it("says who each owner is, with their role, so a card can show them and link to them", () => {
    const { state, ids } = organization();
    let s = act(state, { type: "profile.update", name: "Max Example", title: "Analyst" }, "max");
    s = act(s, settings({ visibility: "public", managers: [ids.max, ids.ana] }));
    // In the order the members joined, the same as the names.
    expect(example(s, "owner").owners).toEqual([
      { id: ids.ana, name: "ana Example", title: "" },
      { id: ids.max, name: "Max Example", title: "Analyst" },
    ]);
    expect(example(s, "owner").managers).toEqual(["ana Example", "Max Example"]);
    // A built-in app was started by nobody in particular.
    expect(example(s, "owner").owners.some((owner) => owner.made)).toBe(false);
  });

  it("marks the owner who started an app a member made, and nobody else", () => {
    const { state, ids } = organization();
    let s = act(
      state,
      { type: "memberapp.create", id: "notes", name: "Notes", description: "Meeting notes." },
      "ana",
    );
    s = act(s, {
      type: "app.update",
      id: "notes",
      visibility: "private",
      managers: [ids.ana, ids.max],
      people: [],
    });
    const notes = memberView(s, "max-sub", { appHost: "apps.example.test" }).apps.find(
      (app) => app.id === "notes",
    )!;
    expect(notes.owners).toEqual([
      { id: ids.ana, name: "ana Example", title: "", made: true },
      { id: ids.max, name: "max Example", title: "" },
    ]);
  });

  it("tells where a person's picture is wherever it tells their name, and nowhere else", () => {
    const { state: initial, ids } = organization();
    const key = "0123456789abcdef0123456789abcdef";
    const where = `/api/photos/${key}`;
    const pictured = setPhoto(initial, "max-sub", key, next())!.state;
    let state = act(pictured, settings({ managers: [ids.max], people: [] }));
    state = act(state, {
      type: "position.assign",
      memberId: ids.max,
      semesters: ["Fall 2026"],
      position: "consultant",
      office: "",
    });
    state = act(state, {
      type: "project.save",
      client: "Invented Client",
      semester: "Fall 2026",
      team: [
        { memberId: ids.max, role: "consultant" },
        { memberId: ids.ana, role: "consultant" },
      ],
    });
    const today = { today: new Date("2026-11-30T12:00:00Z") };
    // Ana can see the member directory: the owner, the directory and the position all carry it.
    const ana = memberView(state, "ana-sub", today);
    expect(ana.apps.find((app) => app.id === "example")!.owners).toEqual([
      { id: ids.max, name: "max Example", title: "Consultant", photo: where },
    ]);
    expect(ana.members.find((m) => m.id === ids.max)).toMatchObject({ photo: where });
    expect(ana.firm.positions).toEqual([
      expect.objectContaining({ memberId: ids.max, photo: where }),
    ]);
    expect(ana.firm.projects[0].team.map((person) => person.photo)).toEqual(
      ana.firm.projects[0].team.map((person) => (person.memberId === ids.max ? where : undefined)),
    );
    // Someone with no picture is told without the field, not with an empty one.
    expect(ana.members.find((m) => m.id === ids.ana)).not.toHaveProperty("photo");
    expect(memberView(state, "max-sub", today).me.photo).toBe(where);
    // Someone who manages members is sent whole records, with the address and not the name.
    const admin = memberView(state, "owner-sub", today);
    expect(admin.members.find((m) => m.id === ids.max)).toMatchObject({ photo: where });
    // Pat is pending and is told nobody's name, so nobody's picture either.
    expect(JSON.stringify(memberView(state, "pat-sub", today))).not.toContain("/api/photos/");
  });

  it("gives a member their Google picture once, and after that only they change it", () => {
    const { state } = organization();
    const first = "0123456789abcdef0123456789abcdef";
    const second = "fedcba9876543210fedcba9876543210";
    const max = (from: State) => from.members.find((m) => m.subject === "max-sub")!;
    expect(photoUndecided(max(state))).toBe(true);
    const given = setPhoto(state, "max-sub", first, next())!;
    expect(given.audit).toMatchObject({ action: "member.photo", after: { photo: first } });
    // Sign-in never changes it again, and gives nothing to someone it does not know.
    expect(photoUndecided(max(given.state))).toBe(false);
    expect(setPhoto(given.state, "max-sub", second, next())).toBeNull();
    expect(setPhoto(given.state, "nobody-sub", second, next())).toBeNull();
    // Their own choice replaces it and is recorded as theirs.
    const chosen = choosePhoto(given.state, "max-sub", second, next());
    expect(max(chosen.state).photo).toBe(second);
    expect(chosen.audit).toMatchObject({
      action: "profile.photo",
      before: { photo: first },
      after: { photo: second },
    });
    // Taking it off is remembered, so sign-in does not put Google's back.
    const none = choosePhoto(chosen.state, "max-sub", null, next()).state;
    expect(max(none).photo).toBeNull();
    expect(setPhoto(none, "max-sub", first, next())).toBeNull();
    expect(memberView(none, "max-sub").me).not.toHaveProperty("photo");
    // A Google address kept by an earlier release counts as no picture yet, and is told to nobody.
    const old = structuredClone(state);
    max(old).photo = "https://lh3.googleusercontent.com/a/ACg8ocInvented=s96-c";
    expect(JSON.stringify(memberView(old, "ana-sub"))).not.toContain("googleusercontent");
    expect(memberView(old, "max-sub").me).not.toHaveProperty("photo");
    expect(setPhoto(old, "max-sub", first, next())).not.toBeNull();
    // Nobody chooses a picture for someone else, and a suspended person's is not theirs to change.
    expect(() => choosePhoto(state, "nobody-sub", first, next())).toThrow();
    const suspended = structuredClone(state);
    max(suspended).status = "suspended";
    expect(() => choosePhoto(suspended, "max-sub", first, next())).toThrow(/suspended/);
  });

  it("never puts an email address or account ID in what it says about apps", () => {
    const { state, ids } = organization();
    const s = act(
      state,
      settings({
        managers: [ids.max, ids.ivy],
        people: [
          { memberId: ids.ana, powers: [] },
          { memberId: ids.ivy, powers: ["admin"] },
        ],
      }),
    );
    for (const name of ["owner", "ana", "max", "pat"]) {
      const told = JSON.stringify(memberView(s, `${name}-sub`).apps);
      expect(told).not.toContain("@");
      expect(told).not.toContain("-sub");
    }
    // An invited manager has no name to show yet.
    expect(example(s, "ana").managers).toEqual(["max Example"]);
    expect(example(s, "ana").owners.map((owner) => owner.id)).toEqual([ids.max]);
  });

  it("tells nobody about a built-in app that is not served here", () => {
    const { state } = organization();
    const before = memberView(state, "owner-sub").apps.map((app) => app.id);
    expect(before).toContain("example");
    // Moved to a member app, or switched off: either way it is in this set.
    const unserved = new Set(["example"]);
    const after = memberView(state, "owner-sub", { unserved }).apps.map((app) => app.id);
    expect(after).not.toContain("example");
    // Nothing else is hidden, and with nothing in the set the view is as it was.
    expect(after).toEqual(before.filter((id) => id !== "example"));
    expect(
      memberView(state, "owner-sub", { unserved: new Set() }).apps.map((app) => app.id),
    ).toEqual(before);
  });

  it("offers organization permissions only to the level and member editors", () => {
    const { state } = organization();
    expect(memberView(state, "owner-sub").catalog.map((p) => p.id)).toEqual([
      "members.read",
      "members.manage",
      "levels.manage",
      "audit.read",
      "projects.manage",
    ]);
  });
});

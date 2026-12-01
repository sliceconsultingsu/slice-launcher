// A skill in the membership record (docs/skills.md): a member app of its own kind, counted apart
// from apps, and added to a person's AI by that person alone.
import { describe, expect, it } from "vitest";
import { appsOnly, isSkill, memberSkills } from "../member-apps/registry";
import { applyCommand, emptyState, enroll, memberView } from "./domain";
import type { State } from "./contracts";

const admin = { subject: "owner-sub", email: "owner@example.test", emailManaged: true };
const maker = { subject: "maker-sub", email: "maker@example.test", emailManaged: true };
const reader = { subject: "reader-sub", email: "reader@example.test", emailManaged: true };
const meta = { id: "event-1", now: "2026-11-30T12:00:00Z" };

const run = (state: State, command: unknown, actor = maker.subject) =>
  applyCommand(state, actor, command, { ...meta, id: crypto.randomUUID() }).state;
const createApp = (id: string) => ({
  type: "memberapp.create",
  id,
  name: `App ${id}`,
  description: "An app.",
});
const createSkill = (id: string) => ({ ...createApp(id), name: `Skill ${id}`, kind: "skill" });
const publish = (id: string) => ({
  type: "memberapp.publish",
  id,
  name: "Slice slides",
  description: "Build a deck the Slice way.",
  powers: [],
});
const idOf = (state: State, who: { subject: string }) =>
  state.members.find((member) => member.subject === who.subject)!.id;
const skillsOf = (state: State, who: { subject: string }) =>
  state.members.find((member) => member.subject === who.subject)!.skills ?? [];

/** An admin and two active members. */
function setup(): State {
  let state = enroll(emptyState(admin.email), admin, meta).state;
  for (const who of [maker, reader]) {
    state = run(
      state,
      { type: "member.add", email: who.email, name: who.subject, levelId: "member" },
      admin.subject,
    );
    state = enroll(state, who, { ...meta, id: crypto.randomUUID() }).state;
  }
  return state;
}

/** The maker's live skill, shared with the reader as a viewer. */
function shared(): State {
  let state = run(run(setup(), createSkill("slice-slides")), publish("slice-slides"));
  state = run(state, {
    type: "app.update",
    id: "slice-slides",
    visibility: "private",
    managers: [idOf(state, maker)],
    editors: [],
    people: [{ memberId: idOf(state, reader), powers: [] }],
  });
  return state;
}

describe("a skill in the record", () => {
  it("is created private, owned by its maker, with nothing live", () => {
    const state = run(setup(), createSkill("slice-slides"));
    expect(state.memberApps.at(-1)).toMatchObject({
      id: "slice-slides",
      kind: "skill",
      live: null,
      latest: 0,
    });
    expect(state.apps.at(-1)).toMatchObject({
      id: "slice-slides",
      visibility: "private",
      managers: [idOf(state, maker)],
    });
  });

  it("leaves an app without a kind", () => {
    const state = run(setup(), createApp("notes"));
    expect("kind" in state.memberApps.at(-1)!).toBe(false);
  });

  it("is told apart from an app", () => {
    const state = run(run(setup(), createApp("notes")), createSkill("slice-slides"));
    expect(state.memberApps.map(isSkill)).toEqual([false, true]);
    expect(appsOnly(state).map((app) => app.id)).toEqual(["notes"]);
    expect(memberSkills(state).map((app) => app.id)).toEqual(["slice-slides"]);
  });

  it("is counted apart from apps", () => {
    let state = setup();
    for (const n of [1, 2, 3, 4, 5]) state = run(state, createApp(`app-${n}`));
    expect(() => run(state, createApp("app-six"))).toThrow(/You already have 5 apps/);
    for (const n of [1, 2, 3, 4, 5]) state = run(state, createSkill(`skill-${n}`));
    expect(() => run(state, createSkill("skill-six"))).toThrow(
      "You already have 5 skills. Delete one first, or ask a Slice admin.",
    );
  });

  it("does not limit a Slice admin", () => {
    let state = setup();
    for (const n of [1, 2, 3, 4, 5, 6])
      state = run(state, createSkill(`skill-${n}`), admin.subject);
    expect(memberSkills(state)).toHaveLength(6);
  });

  it("takes its ID from the same pool as apps", () => {
    const state = run(setup(), createApp("notes"));
    expect(() => run(state, createSkill("notes"))).toThrow(/already in use/);
  });

  it("is published, previewed and deleted by the rules an app has", () => {
    let state = run(run(setup(), createSkill("slice-slides")), publish("slice-slides"));
    expect(state.memberApps[0]).toMatchObject({ name: "Slice slides", live: 1, latest: 1 });
    state = run(state, { type: "memberapp.delete", id: "slice-slides" });
    expect(memberSkills(state)).toEqual([]);
  });
});

describe("adding a skill to your AI", () => {
  it("adds and removes it for the person asking", () => {
    let state = run(shared(), { type: "skill.add", id: "slice-slides", add: true }, reader.subject);
    expect(skillsOf(state, reader)).toEqual(["slice-slides"]);
    expect(skillsOf(state, maker)).toEqual([]);
    state = run(state, { type: "skill.add", id: "slice-slides", add: true }, reader.subject);
    expect(skillsOf(state, reader)).toEqual(["slice-slides"]);
    state = run(state, { type: "skill.add", id: "slice-slides", add: false }, reader.subject);
    expect(skillsOf(state, reader)).toEqual([]);
  });

  it("records what changed", () => {
    const { audit } = applyCommand(
      shared(),
      reader.subject,
      { type: "skill.add", id: "slice-slides", add: true },
      meta,
    );
    expect(audit).toMatchObject({
      action: "skill.add",
      targetId: "slice-slides",
      before: [],
      after: ["slice-slides"],
    });
  });

  it("refuses a skill the person cannot open, and anything that is not a skill", () => {
    let state = run(shared(), createSkill("private-skill"));
    state = run(run(state, publish("private-skill")), createApp("notes"));
    const add = (id: string) => () =>
      run(state, { type: "skill.add", id, add: true }, reader.subject);
    expect(add("private-skill")).toThrow("There is no skill with that ID.");
    expect(add("notes")).toThrow("There is no skill with that ID.");
    expect(add("no-such-thing")).toThrow("There is no skill with that ID.");
  });

  it("refuses a skill with nothing live, and still lets it be removed", () => {
    let state = run(shared(), { type: "skill.add", id: "slice-slides", add: true }, reader.subject);
    state = run(state, { type: "memberapp.live", id: "slice-slides", version: null });
    expect(
      skillsOf(
        run(state, { type: "skill.add", id: "slice-slides", add: false }, reader.subject),
        reader,
      ),
    ).toEqual([]);
    const offline = run(
      state,
      { type: "skill.add", id: "slice-slides", add: false },
      reader.subject,
    );
    expect(() =>
      run(offline, { type: "skill.add", id: "slice-slides", add: true }, reader.subject),
    ).toThrow(/is offline/);
  });
});

describe("what the view says about skills", () => {
  const on = { appHost: "sliceos.test" };

  it("marks a skill and says whether this person added it", () => {
    let state = shared();
    const told = () =>
      memberView(state, reader.subject, on).apps.find((app) => app.id === "slice-slides")!;
    expect(told().member).toMatchObject({ kind: "skill", added: false, live: true });
    state = run(state, { type: "skill.add", id: "slice-slides", add: true }, reader.subject);
    expect(told().member).toMatchObject({ kind: "skill", added: true });
  });

  it("says nothing of the kind for an app", () => {
    const state = run(setup(), createApp("notes"));
    const told = memberView(state, maker.subject, on).apps.find((app) => app.id === "notes")!;
    expect(told.member).not.toHaveProperty("kind");
    expect(told.member).not.toHaveProperty("added");
  });

  it("counts apps and skills made apart", () => {
    const state = run(run(setup(), createApp("notes")), createSkill("slice-slides"));
    const { making } = memberView(state, maker.subject, on);
    expect(making).toMatchObject({ used: 1, most: 5, skills: { used: 1, most: 5 } });
    expect(memberView(state, admin.subject, on).making!.skills).toEqual({ used: 0, most: null });
  });
});

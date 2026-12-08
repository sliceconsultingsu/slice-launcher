import { describe, expect, it } from "vitest";
import type { AppSettings, AppView, View } from "../membership/contracts";
import {
  aboutState,
  addPerson,
  candidates,
  displayName,
  extraPowers,
  named,
  needsPublicConfirmation,
  publicConfirmation,
  removePerson,
  ROLES,
  setPower,
  setRole,
  setUse,
  startingDraft,
  toCommand,
  yourAccess,
  type Draft,
} from "./app-manage-model";

const saved: Draft = {
  id: "example",
  visibility: "private",
  managers: ["max"],
  editors: [],
  people: [{ memberId: "ana", powers: ["admin"] }],
};
const members = [
  { id: "ana", name: "Ana Example", title: "Analyst", levelName: "Member" },
  { id: "max", name: "Max Example", title: "", levelName: "Member" },
  { id: "sam", name: "", title: "", levelName: "Member" },
];
function view(overrides: Partial<View> = {}): View {
  return {
    revision: 4,
    appHost: null,
    files: false,
    organization: "Slice Consulting",
    firm: { semester: "Fall 2026", positions: [], projects: [] },
    me: {
      id: "max",
      email: "max@example.test",
      name: "Max Example",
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
    members,
    levels: [],
    catalog: [],
    apps: [
      {
        id: "example",
        canOpen: true,
        canManage: true,
        canEdit: true,
        role: "owner",
        visibility: "private",
        managers: ["Max Example"],
        owners: [{ id: "max", name: "Max Example", title: "" }],
        settings: saved,
      },
    ],
    counts: { active: 3, invited: 108 },
    ...overrides,
  };
}

describe("editing an app's settings", () => {
  it("adds a person with no extra powers, once", () => {
    const draft = addPerson(addPerson(saved, "sam"), "sam");
    expect(draft.people).toEqual([
      { memberId: "ana", powers: ["admin"] },
      { memberId: "sam", powers: [] },
    ]);
    expect(saved.people).toHaveLength(1);
  });

  it("ticks and unticks one person's extra power", () => {
    const on = setPower(saved, "ana", "refresh.run", true);
    expect(on.people[0].powers).toEqual(["admin", "refresh.run"]);
    expect(setPower(on, "ana", "admin", false).people[0].powers).toEqual(["refresh.run"]);
    expect(setPower(saved, "ana", "admin", true)).toEqual(saved);
  });

  it("does not add someone who is already an owner or an editor", () => {
    expect(addPerson(saved, "max")).toBe(saved);
    const edited = { ...saved, editors: ["sam"] };
    expect(addPerson(edited, "sam")).toBe(edited);
  });

  it("lists everyone named once, with their role", () => {
    expect(named({ ...saved, editors: ["sam"] })).toEqual([
      { memberId: "max", role: "owner", powers: [] },
      { memberId: "sam", role: "editor", powers: [] },
      { memberId: "ana", role: "viewer", powers: ["admin"] },
    ]);
    expect(ROLES.map((role) => role.label)).toEqual(["Viewer", "Editor", "Owner"]);
  });

  it("moves a person to another role, out of the one they had", () => {
    const editor = setRole(saved, "ana", "editor");
    expect(editor).toMatchObject({ managers: ["max"], editors: ["ana"], people: [] });
    const owner = setRole(editor, "ana", "owner");
    expect(owner).toMatchObject({ managers: ["max", "ana"], editors: [], people: [] });
    // Back to a viewer: with no extra powers, since an owner's were never a list.
    expect(setRole(owner, "ana", "viewer").people).toEqual([{ memberId: "ana", powers: [] }]);
    expect(setRole(owner, "max", "viewer")).toMatchObject({
      managers: ["ana"],
      people: [{ memberId: "max", powers: [] }],
    });
    // The role they already have, or someone not named: nothing changes.
    expect(setRole(saved, "ana", "viewer")).toBe(saved);
    expect(setRole(saved, "sam", "owner")).toBe(saved);
    expect(saved.editors).toEqual([]);
  });

  it("removes a person whatever their role", () => {
    expect(removePerson(saved, "ana").people).toEqual([]);
    expect(removePerson(saved, "max").managers).toEqual([]);
    expect(removePerson({ ...saved, editors: ["sam"] }, "sam").editors).toEqual([]);
  });

  it("tags an app with up to three use cases, kept in the list's order", () => {
    expect(setUse(saved, "training", true).uses).toEqual(["training"]);
    const two = setUse(setUse(saved, "training", true), "recruiting", true);
    expect(two.uses).toEqual(["recruiting", "training"]);
    // Ticking one it already has changes nothing, and neither does a fourth.
    expect(setUse(two, "training", true)).toBe(two);
    const three = setUse(two, "alumni", true);
    expect(three.uses).toEqual(["recruiting", "alumni", "training"]);
    expect(setUse(three, "marketing", true)).toBe(three);
    expect(setUse(three, "alumni", false).uses).toEqual(["recruiting", "training"]);
    // The save carries them, and an app nobody tagged says nothing about them.
    expect(toCommand(three)).toMatchObject({ uses: ["recruiting", "alumni", "training"] });
    expect(toCommand(saved)).not.toHaveProperty("uses");
    expect(toCommand(setUse(two, "training", false))).toMatchObject({ uses: ["recruiting"] });
    expect(saved).not.toHaveProperty("uses");
  });

  it("sends the whole settings as one command", () => {
    expect(toCommand({ ...saved, visibility: "public" })).toEqual({
      type: "app.update",
      id: "example",
      visibility: "public",
      managers: ["max"],
      editors: [],
      people: [{ memberId: "ana", powers: ["admin"] }],
    });
  });

  it("says which folder a skill is in on every save, none included, and nothing for an app", () => {
    expect(toCommand({ ...saved, folder: "strategy" }, true)).toMatchObject({ folder: "strategy" });
    expect(toCommand(saved, true)).toMatchObject({ folder: null });
    expect(toCommand({ ...saved, folder: "strategy" })).not.toHaveProperty("folder");
  });

  it("asks before opening a private app to everyone, and only then", () => {
    expect(needsPublicConfirmation(saved, { ...saved, visibility: "public" })).toBe(true);
    expect(needsPublicConfirmation(saved, saved)).toBe(false);
    const open = { ...saved, visibility: "public" as const };
    expect(needsPublicConfirmation(open, open)).toBe(false);
    expect(needsPublicConfirmation(open, saved)).toBe(false);
  });

  it("says how many people making an app public reaches", () => {
    expect(publicConfirmation("Example app", { active: 3, invited: 108 })).toBe(
      "This opens Example app to all 3 active members, and to 108 invited people as they sign in.",
    );
    expect(publicConfirmation("Notes", { active: 1, invited: 1 })).toBe(
      "This opens Notes to 1 active member, and to 1 invited person as they sign in.",
    );
    expect(publicConfirmation("Notes", { active: 2, invited: 0 })).toBe(
      "This opens Notes to all 2 active members.",
    );
    // An app's owner who is not shown the member count is told it plainly.
    expect(publicConfirmation("Notes", null)).toBe(
      "This opens Notes to every active member of Slice.",
    );
  });
});

describe("settings that name a power the app no longer has", () => {
  const app = {
    id: "example",
    name: "Example app",
    description: "",
    icon: "",
    permissions: [
      { id: "records.read", label: "Browse", withAccess: true },
      { id: "admin", label: "Manage example data" },
    ],
  };
  it("starts the form without it, so the next save is not refused", () => {
    const stale: AppSettings = {
      ...saved,
      people: [{ memberId: "ana", powers: ["admin", "retired", "records.read"] }],
    };
    expect(startingDraft(stale, app).people).toEqual([{ memberId: "ana", powers: ["admin"] }]);
    expect(stale.people[0].powers).toHaveLength(3);
  });

  it("leaves current settings exactly as saved", () => {
    expect(startingDraft(saved, app)).toEqual(saved);
  });

  it("starts settings saved before editors existed with none", () => {
    const old: AppSettings = { ...saved };
    delete old.editors;
    expect(startingDraft(old, app)).toEqual(saved);
  });

  it("keeps someone listed more than once in the highest of their roles", () => {
    const twice: AppSettings = {
      ...saved,
      managers: ["max"],
      editors: ["max", "sam"],
      people: [
        { memberId: "max", powers: [] },
        { memberId: "sam", powers: ["admin"] },
        { memberId: "ana", powers: ["admin"] },
      ],
    };
    expect(startingDraft(twice, app)).toMatchObject({
      managers: ["max"],
      editors: ["sam"],
      people: [{ memberId: "ana", powers: ["admin"] }],
    });
  });
});

describe("who an owner can see and pick", () => {
  it("names people from the member list they can already see", () => {
    expect(displayName(view(), "ana")).toBe("Ana Example");
    expect(displayName(view(), "sam")).toBe("Member");
  });

  it("shows someone it cannot see as an invited member, never by ID or address", () => {
    expect(displayName(view(), "ivy-hidden")).toBe("Invited member");
  });

  it("offers members who are not already listed, with an address only if already visible", () => {
    expect(candidates(view(), ["ana", "max"])).toEqual([{ id: "sam", label: "Member" }]);
    const full = view({
      members: [
        {
          ...view().me,
          id: "ivy",
          name: "Member",
          email: "ivy@example.test",
          status: "invited",
          signedIn: false,
        },
      ],
    });
    expect(candidates(full, [])).toEqual([{ id: "ivy", label: "Member (ivy@example.test)" }]);
  });

  it("lists an app's extra powers and leaves out what comes with access", () => {
    expect(
      extraPowers({
        id: "example",
        name: "Example app",
        description: "",
        icon: "",
        permissions: [
          { id: "records.read", label: "Browse", withAccess: true },
          { id: "admin", label: "Manage example data" },
        ],
      }),
    ).toEqual([{ id: "admin", label: "Manage example data" }]);
  });
});

describe("what the app page shows", () => {
  const app = (overrides = {}) => view({ apps: [{ ...view().apps[0], ...overrides }] });

  it("opens for someone who can open or work on the app", () => {
    expect(aboutState(view(), "example")).toEqual({ kind: "open", app: view().apps[0] });
    expect(aboutState(app({ canOpen: false }), "example").kind).toBe("open");
  });

  it("says in a sentence what this person is on the app", () => {
    const told = (overrides: Partial<AppView>) => yourAccess({ ...view().apps[0], ...overrides });
    expect(told({})).toBe("You are an owner.");
    expect(told({ role: "editor", canManage: false })).toBe("You are an editor.");
    expect(told({ role: "viewer", canManage: false, canEdit: false })).toBe("You are a viewer.");
    // Not named: a Slice admin, or anyone on a Public app.
    expect(told({ role: null })).toBe("You manage it as a Slice admin.");
    expect(told({ role: null, canManage: false, canEdit: false })).toBe("Open to every member.");
    expect(told({ role: null, canManage: false, canEdit: false, canOpen: false })).toBe("");
  });

  it("tells an active member without access that the app is private, and who to ask", () => {
    const closed = app({ canOpen: false, canManage: false, canEdit: false, settings: undefined });
    expect(aboutState(closed, "example")).toEqual({ kind: "private", managers: ["Max Example"] });
  });

  it("sends someone with no profile, or not yet active, to their account", () => {
    expect(aboutState({ needsEnrollment: true }, "example")).toEqual({ kind: "inactive" });
    const pending = view({
      me: { ...view().me, status: "pending" },
      apps: [{ ...view().apps[0], canOpen: false, canManage: false, managers: [] }],
    });
    expect(aboutState(pending, "example")).toEqual({ kind: "inactive" });
  });

  it("treats an app the view does not mention as private", () => {
    expect(aboutState(view({ apps: [] }), "example")).toEqual({ kind: "private", managers: [] });
  });
});

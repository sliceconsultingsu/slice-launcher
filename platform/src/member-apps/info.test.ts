import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { memoryFiles } from "../../tests/member-apps/memory-files";
import { applyCommand, enroll } from "../membership/domain";
import { Repository } from "../membership/repository";
import { appInfo } from "./info";
import { MemberApps } from "./service";

let fixture: Awaited<ReturnType<typeof database>>;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});
const who = (name: string) => ({ subject: `${name}-sub`, email: `${name}@example.test` });
const bundle = (guide: string) => ({
  name: "Notes",
  description: "Shared notes.",
  guide,
  files: [{ path: "index.html", text: "<p>notes</p>" }],
});
/** What every viewer is told while no Slice admin has opened the app to people outside Slice. */
const CLOSED = { allowed: false, on: false };
/** Ana runs "notes" with two published versions; Max is on it; Sam is not; Pia is pending. */
async function setup() {
  const repository = new Repository(fixture.db);
  const save = async (subject: string, command: unknown) => {
    const state = await repository.load();
    await repository.commit(
      state,
      applyCommand(state, subject, command, {
        id: crypto.randomUUID(),
        now: "2026-11-19T10:00:00Z",
      }),
    );
  };
  for (const name of ["owner", "ana", "max", "sam", "pia"]) {
    const state = await repository.load();
    const joined = enroll(
      state,
      { ...who(name), emailManaged: true },
      { id: `${name}-member`, now: "2026-11-19T09:00:00Z" },
    );
    if (joined.audit) await repository.commit(state, { ...joined, audit: joined.audit });
    if (["ana", "max", "sam"].includes(name))
      await save("owner-sub", {
        type: "member.update",
        id: `${name}-member`,
        status: "active",
        levelId: "member",
        allow: [],
        deny: [],
        owner: false,
      });
  }
  await save("ana-sub", { type: "profile.update", name: "Ana", title: "" });
  const apps = new MemberApps({
    repository,
    files: memoryFiles(),
    origin: "https://slice.example",
  });
  await apps.create(who("ana"), { id: "notes", name: "Notes", description: "Shared notes." });
  await apps.publish(who("ana"), "notes", bundle("# First guide"));
  await apps.publish(who("ana"), "notes", bundle("# Second guide"));
  await save("ana-sub", {
    type: "app.update",
    id: "notes",
    visibility: "private",
    managers: ["ana-member"],
    people: [{ memberId: "max-member", powers: [] }],
  });
  return { repository, save, apps };
}
async function status(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    return (error as { status?: number }).status;
  }
  return undefined;
}

describe("what the app's page in the launcher shows", () => {
  it("tells the people who run the app how it is used, by name, and nobody else", async () => {
    const { repository, save } = await setup();
    await save("ana-sub", {
      type: "app.update",
      id: "notes",
      visibility: "private",
      // Someone named twice is listed once, as the most they are.
      managers: ["ana-member"],
      editors: ["sam-member"],
      people: [
        { memberId: "max-member", powers: [] },
        { memberId: "sam-member", powers: [] },
      ],
    });
    const asked: string[] = [];
    const usage = async (appId: string) => {
      asked.push(appId);
      return {
        days: 30,
        from: "2026-12-08",
        people: [
          { memberId: "max-member", opens: 3, seconds: 240, lastDay: "2026-12-10" },
          { memberId: "gone-member", opens: 1, seconds: 0, lastDay: "2026-12-09" },
        ],
        byDay: [{ day: "2026-12-10", people: 2, opens: 4, seconds: 240 }],
        screens: [
          { name: "home", times: 9, people: 2 },
          { name: "team-tasks", times: 2, people: 1 },
        ],
        events: [{ name: "task_closed", times: 3, people: 1 }],
      };
    };
    for (const runner of ["ana", "sam", "owner"]) {
      const told = await appInfo(who(runner), repository, "notes", { usage });
      expect(told.use, runner).toEqual({
        days: 30,
        from: "2026-12-08",
        people: [
          {
            id: "max-member",
            name: "A member with no name yet",
            opens: 3,
            seconds: 240,
            lastDay: "2026-12-10",
          },
          {
            id: "gone-member",
            name: "A former member",
            opens: 1,
            seconds: 0,
            lastDay: "2026-12-09",
          },
        ],
        byDay: [{ day: "2026-12-10", people: 2, opens: 4, seconds: 240 }],
        // Totals inside the app, each with what to call it. A screen is called by its name; a
        // count the version being shown does not list is called by the name it was counted under.
        screens: [
          { name: "home", label: "Home", times: 9, people: 2 },
          { name: "team-tasks", label: "Team tasks", times: 2, people: 1 },
        ],
        events: [{ name: "task_closed", label: "task_closed", times: 3, people: 1 }],
      });
      // The app keeps nothing on Slice OS: it was published with screens only.
      expect(told.server, runner).toBe(false);
      expect(
        told.sharing!.people.map((person) => person.id),
        runner,
      ).toEqual(["ana-member", "sam-member", "max-member"]);
    }
    // Someone who only opens the app is told neither, and its use is never read for them.
    asked.length = 0;
    const max = await appInfo(who("max"), repository, "notes", { usage });
    expect(max).toEqual({ guide: "# Second guide", open: CLOSED });
    expect(asked).toEqual([]);
    // Where use is not being read, the rest is still told.
    expect(await appInfo(who("ana"), repository, "notes")).not.toHaveProperty("use");
  });

  it("calls a screen what the app's bar calls it, and a count what the app's app.json calls it", async () => {
    const { repository, apps } = await setup();
    // Ana publishes the app again in the shape: a bar of two sections, a screen that is not in
    // the bar, and one thing it counts for itself.
    const screen = 'import { Page } from "@slice/kit";\nexport default () => <Page title="x" />;\n';
    await apps.publish(who("ana"), "notes", {
      files: [
        {
          path: "app.json",
          text: JSON.stringify({
            shape: 1,
            name: "Notes",
            description: "Shared notes.",
            sections: [
              { screen: "home", label: "This week" },
              { screen: "archive", label: "Older notes" },
            ],
            events: [{ name: "note_saved", label: "Notes saved" }],
          }),
        },
        { path: "guide.md", text: "# Third guide" },
        { path: "screens/home.tsx", text: screen },
        { path: "screens/archive.tsx", text: screen },
        { path: "screens/one-note.tsx", text: screen },
      ],
    });
    const usage = async () => ({
      days: 30,
      from: "2026-12-08",
      people: [],
      byDay: [],
      screens: [
        { name: "home", times: 5, people: 2 },
        { name: "one-note", times: 3, people: 1 },
        { name: "archive", times: 1, people: 1 },
      ],
      events: [
        { name: "note_saved", times: 4, people: 2 },
        // Counted by an earlier version, under a name this one no longer lists.
        { name: "note_pinned", times: 1, people: 1 },
      ],
    });
    const told = await appInfo(who("ana"), repository, "notes", { usage });
    expect(told.use!.screens.map((row) => row.label)).toEqual([
      "This week",
      "One note",
      "Older notes",
    ]);
    expect(told.use!.events.map((row) => row.label)).toEqual(["Notes saved", "note_pinned"]);
  });

  it("gives the people who run the app its guide and its versions, newest first", async () => {
    const { repository } = await setup();
    expect(await appInfo(who("ana"), repository, "notes")).toEqual({
      guide: "# Second guide",
      // What the app is told about people in Slice's history: nothing, until a Slice admin says.
      history: { details: null },
      // Whether it may ask the outside model: not until a Slice admin says.
      model: { allowed: false },
      // Whether people outside Slice can open it: not until a Slice admin says.
      open: CLOSED,
      // Whether it keeps data on Slice OS.
      server: false,
      // Who it is shared with, as the people who run it are shown it.
      sharing: {
        visibility: "private",
        people: [
          { id: "ana-member", name: "Ana", role: "owner" },
          { id: "max-member", name: "A member with no name yet", role: "viewer" },
        ],
      },
      versions: [
        { version: 2, at: expect.any(String), by: "Ana", byHand: false },
        { version: 1, at: expect.any(String), by: "Ana", byHand: false },
      ],
    });
    expect(await appInfo(who("owner"), repository, "notes")).toHaveProperty("versions");
  });

  it("gives an editor the versions too, and the preview's guide", async () => {
    const { repository, save } = await setup();
    await save("ana-sub", {
      type: "app.update",
      id: "notes",
      visibility: "private",
      managers: ["ana-member"],
      editors: ["sam-member"],
      people: [{ memberId: "max-member", powers: [] }],
    });
    const apps = new MemberApps({
      repository,
      files: memoryFiles(),
      origin: "https://slice.example",
    });
    await apps.publish(who("sam"), "notes", bundle("# Preview guide"), { preview: true });
    const told = await appInfo(who("sam"), repository, "notes");
    expect(told.guide).toBe("# Preview guide");
    expect(told.versions!.map((item) => item.version)).toEqual([3, 2, 1]);
    // An editor is shown who the app is shared with, and as what.
    expect(told.sharing!.people.map((person) => [person.id, person.role])).toEqual([
      ["ana-member", "owner"],
      ["sam-member", "editor"],
      ["max-member", "viewer"],
    ]);
    expect(await appInfo(who("max"), repository, "notes")).toEqual({
      guide: "# Second guide",
      open: CLOSED,
    });
  });

  it("gives someone on the app the live version's guide, whether outsiders can open it, and nothing else", async () => {
    const { repository, save } = await setup();
    const open = { allowed: false, on: false };
    expect(await appInfo(who("max"), repository, "notes")).toEqual({
      guide: "# Second guide",
      open,
    });
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: 1 });
    expect(await appInfo(who("max"), repository, "notes")).toEqual({
      guide: "# First guide",
      open,
    });
  });

  it("tells everyone who sees the page whether people outside Slice can open the app", async () => {
    const { repository, save } = await setup();
    // Not opened by a Slice admin, and open pages switched off for all of Slice OS.
    for (const name of ["max", "ana"])
      expect((await appInfo(who(name), repository, "notes")).open).toEqual({
        allowed: false,
        on: false,
      });
    await save("owner-sub", { type: "memberapp.open", id: "notes", allow: true });
    // Opened, and still switched off for all of Slice OS: the page can say why nothing happens.
    expect((await appInfo(who("max"), repository, "notes")).open).toEqual({
      allowed: true,
      on: false,
    });
    for (const name of ["max", "ana"])
      expect((await appInfo(who(name), repository, "notes", { openPages: true })).open).toEqual({
        allowed: true,
        on: true,
      });
  });

  it("tells everyone on an app which files it opens and which of those a Slice admin agreed to", async () => {
    const { repository, save } = await setup();
    // An app that opens nothing says nothing about files (see the whole answers above).
    expect(await appInfo(who("max"), repository, "notes")).not.toHaveProperty("files");
    await save("ana-sub", {
      type: "memberapp.publish",
      id: "notes",
      name: "Notes",
      description: "Shared notes.",
      powers: [],
      opens: ["csv", "xlsx"],
    });
    for (const name of ["max", "ana"])
      expect((await appInfo(who(name), repository, "notes")).files).toEqual({
        opens: ["csv", "xlsx"],
        allowed: [],
      });
    await save("owner-sub", { type: "memberapp.files", id: "notes", opens: ["csv", "xlsx"] });
    expect((await appInfo(who("max"), repository, "notes")).files).toEqual({
      opens: ["csv", "xlsx"],
      allowed: ["csv", "xlsx"],
    });
  });

  it("says nothing about open pages for a skill, which has no pages", async () => {
    const { repository, save } = await setup();
    await save("ana-sub", {
      type: "memberapp.create",
      id: "playbook",
      name: "Playbook",
      description: "How we work.",
      kind: "skill",
    });
    expect(
      await appInfo(who("ana"), repository, "playbook", { openPages: true }),
    ).not.toHaveProperty("open");
  });

  it("shows no guide to people on an offline app, and the latest to those who run it", async () => {
    const { repository, save } = await setup();
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: null });
    expect(await appInfo(who("max"), repository, "notes")).toEqual({ guide: "", open: CLOSED });
    expect(await appInfo(who("ana"), repository, "notes")).toMatchObject({
      guide: "# Second guide",
    });
  });

  it("shows the people who run the app the preview's guide, and everyone else the live one", async () => {
    const { repository } = await setup();
    const apps = new MemberApps({
      repository,
      files: memoryFiles(),
      origin: "https://slice.example",
    });
    await apps.publish(who("ana"), "notes", bundle("# Preview guide"), { preview: true });
    expect(await appInfo(who("ana"), repository, "notes")).toMatchObject({
      guide: "# Preview guide",
    });
    expect(await appInfo(who("max"), repository, "notes")).toEqual({
      guide: "# Second guide",
      open: CLOSED,
    });
  });

  it("lists the live version's tools: in full for the people who run the app, and for everyone on it", async () => {
    const { repository, save } = await setup();
    const apps = new MemberApps({
      repository,
      files: memoryFiles(),
      origin: "https://slice.example",
      cloud: { ensureDatabase: async () => "db-notes", uploadServer: async () => {} },
    });
    const input = {
      type: "object",
      properties: { title: { type: "string" } },
      required: ["title"],
    };
    await apps.publish(who("ana"), "notes", {
      ...bundle("# With tools"),
      powers: [{ id: "edit", label: "Edit notes" }],
      files: [
        { path: "index.html", text: "<p>notes</p>" },
        { path: "worker.js", text: "export default {}" },
      ],
      tools: [
        { name: "list_notes", description: "List the notes.", readOnly: true },
        { name: "add_note", description: "Add a note.", readOnly: false, power: "edit", input },
      ],
    });
    const digest = (await repository.load()).memberApps[0].tools!.digest;
    const forAna = await appInfo(who("ana"), repository, "notes");
    expect(forAna.tools).toEqual({
      approved: true,
      digest,
      list: [
        {
          name: "notes__add_note",
          description: "Add a note.",
          readOnly: false,
          // The power's label, as the app's page names it.
          power: "Edit notes",
          input: { ...input, additionalProperties: false },
        },
        {
          name: "notes__list_notes",
          description: "List the notes.",
          readOnly: true,
          power: null,
          input: { type: "object", properties: {}, additionalProperties: false },
        },
      ],
    });
    // A Slice admin reads the same.
    expect((await appInfo(who("owner"), repository, "notes")).tools).toEqual(forAna.tools);
    // Someone on the app is told of them at once: nobody has to agree first.
    expect((await appInfo(who("max"), repository, "notes")).tools).toEqual({
      approved: true,
      list: [
        {
          name: "notes__add_note",
          description: "Add a note.",
          readOnly: false,
          power: "Edit notes",
        },
        { name: "notes__list_notes", description: "List the notes.", readOnly: true, power: null },
      ],
    });
    expect((await appInfo(who("ana"), repository, "notes")).tools).toMatchObject({
      approved: true,
    });
    // Offline: nothing is offered, so nothing is listed.
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: null });
    expect(await appInfo(who("ana"), repository, "notes")).not.toHaveProperty("tools");
  });

  it("answers the same for an app someone is not on as for one that does not exist", async () => {
    const { repository, save } = await setup();
    expect(await status(() => appInfo(who("sam"), repository, "notes"))).toBe(404);
    expect(await status(() => appInfo(who("sam"), repository, "nowhere"))).toBe(404);
    expect(await status(() => appInfo(who("ana"), repository, "example"))).toBe(404);
    await save("ana-sub", { type: "memberapp.delete", id: "notes" });
    expect(await status(() => appInfo(who("ana"), repository, "notes"))).toBe(404);
  });

  it("refuses someone who is not an active member", async () => {
    const { repository } = await setup();
    expect(await status(() => appInfo(who("pia"), repository, "notes"))).toBe(403);
    expect(await status(() => appInfo(who("stranger"), repository, "notes"))).toBe(403);
  });
});

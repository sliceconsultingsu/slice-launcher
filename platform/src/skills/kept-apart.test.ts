// A skill is recorded like a member app but is not one: it has no address, and nothing built for
// apps may treat it as an app (docs/skills.md).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { memoryFiles } from "../../tests/member-apps/memory-files";
import { people, startSkill, who } from "../../tests/skills/harness";
import { workspaceApp } from "../build/model";
import { blankApp, startCommand } from "../build/new-app";
import { memberTiles, openAddress, skillUrl } from "../lib/member-app-model";
import { MemberApps } from "../member-apps/service";
import { memberView } from "../membership/domain";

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

const page = { name: "Notes", description: "Shared notes.", guide: "# Notes" };

/** Ana owns the skill "slice-slides", which has one live version, and the live app "notes". */
async function setup() {
  const { repository, save } = await people(fixture.db);
  const apps = new MemberApps({
    repository,
    files: memoryFiles(),
    origin: "https://slice.example",
  });
  await save("ana-sub", startSkill("slice-slides"));
  await save("ana-sub", {
    type: "memberapp.publish",
    id: "slice-slides",
    name: "Slice slides",
    description: "Build a deck the Slice way.",
    powers: [],
  });
  await apps.create(who("ana"), { id: "notes", name: page.name, description: page.description });
  await apps.publish(who("ana"), "notes", { ...page, files: [{ path: "index.html", text: "x" }] });
  const view = async (name = "ana") =>
    memberView(await repository.load(), `${name}-sub`, { appHost: "slice.example" });
  return { apps, save, view };
}

describe("the tools and pages built for apps", () => {
  it("answer a skill's ID as no app at all", async () => {
    const { apps } = await setup();
    const ana = who("ana");
    const bundle = { ...page, files: [{ path: "index.html", text: "x" }] };
    for (const call of [
      () => apps.publish(ana, "slice-slides", bundle),
      () => apps.status(ana, "slice-slides"),
      () => apps.files(ana, "slice-slides"),
      () => apps.upload(ana, "slice-slides"),
      () => apps.setLive(ana, "slice-slides", null),
      () => apps.edit(ana, "slice-slides", { base: 1, changes: [{ path: "a.md", text: "x" }] }),
    ])
      await expect(call()).rejects.toThrow("There is no app with that ID.");
  });

  it("leave skills out of a member's apps and out of how many more they can make", async () => {
    const { apps } = await setup();
    const listed = await apps.list(who("ana"));
    expect(listed.apps.map((app) => app.id)).toEqual(["notes"]);
    expect(listed.canCreate).toBe(4);
  });

  it("show no app tile for a skill", async () => {
    const { view } = await setup();
    const tiles = memberTiles((await view()).apps, "slice.example");
    expect(tiles.map((tile) => tile.app.id)).toEqual(["notes"]);
  });

  it("do not open a skill in an app's workspace", async () => {
    const { view } = await setup();
    expect(workspaceApp(await view(), "notes")).not.toBeNull();
    expect(workspaceApp(await view(), "slice-slides")).toBeNull();
  });

  it("do not count a skill as an empty app, or its name as an app's", async () => {
    const { save, view } = await setup();
    await save("ana-sub", startSkill("s-empty", "Untitled Project 1"));
    expect(blankApp(await view())).toBeNull();
    expect(startCommand(await view(), "p-new")).toMatchObject({ name: "Untitled Project 1" });
  });

  it("open a skill at its page on Slice OS, and an app under its bar", async () => {
    const { view } = await setup();
    const told = (id: string) => view().then((all) => all.apps.find((app) => app.id === id)!);
    expect(skillUrl("slice-slides")).toBe("/skills/slice-slides");
    expect(openAddress(await told("slice-slides"), "slice.example")).toBe("/skills/slice-slides");
    expect(openAddress(await told("notes"), "slice.example")).toBe("/build/notes");
    // With member apps off there is nowhere to open one.
    expect(openAddress(await told("notes"), null)).toBeNull();
    expect(openAddress(await told("notes"), null)).toBeNull();
  });
});

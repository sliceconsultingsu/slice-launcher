import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { memoryFiles } from "../../tests/member-apps/memory-files";
import { applyCommand, enroll } from "../membership/domain";
import { Repository } from "../membership/repository";
import { filesRequest, MAX_EDIT_REQUEST_BYTES, type FilesDeps } from "./files-route";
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
const launcher = "https://slice.example";

/** Ana runs the live app "notes"; Max is an active member who does not. */
async function setup() {
  const repository = new Repository(fixture.db);
  for (const name of ["owner", "ana", "max"]) {
    const state = await repository.load();
    const joined = enroll(
      state,
      { ...who(name), emailManaged: true },
      { id: `${name}-member`, now: "2026-11-19T09:00:00Z" },
    );
    if (joined.audit) await repository.commit(state, { ...joined, audit: joined.audit });
    if (name === "owner") continue;
    const before = await repository.load();
    await repository.commit(
      before,
      applyCommand(
        before,
        "owner-sub",
        {
          type: "member.update",
          id: `${name}-member`,
          status: "active",
          levelId: "member",
          allow: [],
          deny: [],
          owner: false,
        },
        { id: crypto.randomUUID(), now: "2026-11-19T10:00:00Z" },
      ),
    );
  }
  const service = new MemberApps({ repository, files: memoryFiles(), origin: launcher });
  await service.create(who("ana"), { id: "notes", name: "Notes", description: "Shared notes." });
  await service.publish(who("ana"), "notes", {
    name: "Notes",
    description: "Shared notes.",
    guide: "# Notes",
    files: [
      { path: "index.html", text: "<p>notes</p>" },
      { path: "app.js", text: "1" },
    ],
  });
  const address = `${launcher}/api/member-apps/notes/files`;
  const get = (name: string, query = "", deps: FilesDeps = { service }) =>
    filesRequest(new Request(address + query), who(name), "notes", deps);
  const post = (
    name: string,
    body: unknown,
    sent: { headers?: Record<string, string>; method?: string; deps?: FilesDeps } = {},
  ) =>
    filesRequest(
      new Request(address, {
        method: sent.method ?? "POST",
        headers: { Origin: launcher, "Content-Type": "application/json", ...sent.headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      who(name),
      "notes",
      sent.deps ?? { service },
    );
  return { repository, service, get, post };
}
const change = { base: 1, changes: [{ path: "app.js", text: "2" }] };
const error = async (response: Response) => ((await response.json()) as { error: string }).error;

describe("reading an app's files from the Build page", () => {
  it("lists the files, and returns the text of the one asked for", async () => {
    const { get } = await setup();
    const listed = await get("ana");
    expect(listed.status).toBe(200);
    expect(listed.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await listed.json()).toMatchObject({
      version: 1,
      files: [
        { path: "index.html", text: true },
        { path: "app.js", text: true },
      ],
      contents: [],
    });
    expect(await (await get("ana", "?path=app.js")).json()).toMatchObject({
      contents: [{ path: "app.js", text: "1" }],
    });
    expect((await get("ana", "?path=nothing.js")).status).toBe(404);
  });

  it("answers only the people who run the app, and nobody while member apps are off", async () => {
    const { get } = await setup();
    expect((await get("max")).status).toBe(403);
    expect((await get("ana", "", {})).status).toBe(404);
  });
});

describe("saving a change from the Build page", () => {
  it("saves it as a preview and says which version it became", async () => {
    const { post, repository } = await setup();
    const saved = await post("ana", change);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ version: 2, preview: true, live: false });
    expect((await repository.load()).memberApps[0]).toMatchObject({ live: 1, preview: 2 });
  });

  it("says so when the app has moved on since the page was opened", async () => {
    const { post } = await setup();
    await post("ana", change);
    const late = await post("ana", { base: 1, changes: [{ path: "app.js", text: "3" }] });
    expect(late.status).toBe(409);
    expect(await error(late)).toContain("it now shows version 2");
  });

  it("accepts a change only from the launcher's own pages, as JSON", async () => {
    const { post, repository } = await setup();
    for (const headers of [
      { Origin: "https://notes.slice.example" },
      { Origin: "https://evil.example" },
      { Origin: "null" },
    ])
      expect((await post("ana", change, { headers })).status).toBe(403);
    expect((await post("ana", change, { headers: { "Content-Type": "text/plain" } })).status).toBe(
      415,
    );
    expect((await post("ana", "{not json")).status).toBe(400);
    expect((await post("ana", change, { method: "PUT" })).status).toBe(405);
    expect((await post("max", change)).status).toBe(403);
    expect((await repository.load()).memberApps[0].latest).toBe(1);
  });

  it("refuses more than it will read, and a person changing things too fast", async () => {
    const { post, service, repository } = await setup();
    const huge = {
      base: 1,
      changes: [{ path: "app.js", text: "x".repeat(MAX_EDIT_REQUEST_BYTES) }],
    };
    expect((await post("ana", huge)).status).toBe(413);
    const asked: string[] = [];
    const limited = await post("ana", change, {
      deps: {
        service,
        allowWrite: async (subject) => {
          asked.push(subject);
          return false;
        },
      },
    });
    expect(limited.status).toBe(429);
    expect(asked).toEqual(["ana-sub"]);
    const allowed = await post("ana", change, { deps: { service, allowWrite: async () => true } });
    expect(allowed.status).toBe(200);
    expect((await repository.load()).memberApps[0].latest).toBe(2);
  });
});

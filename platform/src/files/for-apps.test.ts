import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import type { Member, MemberApp, State } from "../membership/contracts";
import { applyCommand, emptyState, enroll } from "../membership/domain";
import { memoryBytes } from "./bytes";
import { appFilesRequest, FILES_PATH } from "./for-apps";
import { OpenRecords } from "./open-records";
import { FileOpens } from "./opens";
import { FileRecords } from "./records";
import { Files } from "./service";

let fixture: Awaited<ReturnType<typeof database>>;
let records: FileRecords;
let files: Files;
let opens: FileOpens;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
  records = new FileRecords(fixture.db);
  files = new Files({ records, bytes: memoryBytes() });
  opens = new FileOpens({ files, records: new OpenRecords(fixture.db) });
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});
let noted: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  noted = vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => {
  noted.mockRestore();
});

// Made-up people. Cy is the Slice admin. Ana owns the files and Ben is who she shares with. Dee
// made the app "Sheets example", which opens csv files; Cy has agreed, and Ana and Ben are on it.
const APP = "sheets-example";
const ADDRESS = `https://${APP}.slice.example`;
const meta = () => ({ id: crypto.randomUUID(), now: "2026-12-01T09:00:00.000Z" });
const act = (state: State, command: unknown, actor = "cy") =>
  applyCommand(state, `${actor}-sub`, command, meta()).state;
function slice(): State {
  const identity = (name: string) => ({
    subject: `${name}-sub`,
    email: `${name}@example.test`,
    emailManaged: true,
  });
  let state = enroll(emptyState("cy@example.test"), identity("cy"), meta()).state;
  const ids: Record<string, string> = {};
  for (const name of ["ana", "ben", "dee"]) {
    state = enroll(state, identity(name), meta()).state;
    ids[name] = state.members.find((member) => member.subject === `${name}-sub`)!.id;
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
  const about = { id: APP, name: "Sheets example", description: "Opens tables." };
  state = act(state, { type: "memberapp.create", ...about }, "dee");
  state = act(state, { type: "memberapp.publish", ...about, powers: [], opens: ["csv"] }, "dee");
  state = act(
    state,
    {
      type: "app.update",
      id: APP,
      visibility: "private",
      managers: [ids.dee],
      people: [
        { memberId: ids.ana, powers: [] },
        { memberId: ids.ben, powers: [] },
      ],
    },
    "dee",
  );
  return act(state, { type: "memberapp.files", id: APP, opens: ["csv"] });
}
const who = (state: State, name: string): Member =>
  state.members.find((member) => member.subject === `${name}-sub`)!;
const app = (state: State): MemberApp => state.memberApps.find((item) => item.id === APP)!;

type Sent = { method?: string; body?: BodyInit; headers?: Record<string, string> };
/** One request from the app's own page, as the front door passes it on for this person. */
function ask(
  state: State,
  name: string,
  path: string,
  sent: Sent = {},
  deps: { allow?: (subject: string) => Promise<boolean>; opens?: FileOpens } = {},
) {
  const request = new Request(`${ADDRESS}${FILES_PATH}${path}`, {
    method: sent.method ?? "GET",
    headers: { Origin: ADDRESS, ...sent.headers },
    body: sent.body,
  });
  return appFilesRequest(
    request,
    new URL(request.url).pathname.slice(FILES_PATH.length).split("/").filter(Boolean),
    { me: who(state, name), state, app: app(state), opens: app(state).opens ?? [] },
    { opens: deps.opens ?? opens, allow: deps.allow },
  );
}
const text = (words: string) => new TextEncoder().encode(words);
/** Uploads a whole file through Files itself, as the Files page does. */
async function put(
  state: State,
  name: string,
  file: string,
  words = "a,b\n1,2\n",
  replaces?: { id: string; version: number },
) {
  const me = who(state, name);
  const body = text(words);
  const started = await files.start(me, { name: file, bytes: body.byteLength, replaces });
  await files.piece(me, started.upload, 1, body.buffer as ArrayBuffer);
  return files.done(me, state, started.upload);
}
/** Ana's made-up budget, handed to the app. */
async function handedBudget(state: State, name = "ana") {
  const budget = await put(state, "ana", "budget.csv");
  await opens.hand(who(state, name), state, budget.id, APP);
  return budget;
}
const json = (value: unknown): Sent => ({
  method: "POST",
  body: JSON.stringify(value),
  headers: { "Content-Type": "application/json" },
});

describe("what an app's page asks about a file it was handed", () => {
  it("is told a little about it, and nothing about who else has it", async () => {
    const state = slice();
    const budget = await handedBudget(state);
    const answer = await ask(state, "ana", `/${budget.id}`);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toBe("private, no-store");
    expect(await answer.json()).toEqual({
      file: {
        id: budget.id,
        name: "budget.csv",
        kind: "sheet",
        bytes: 8,
        version: 1,
        role: "owner",
      },
    });
  });

  it("reads its bytes as a download with Files' own headers, whole or in part", async () => {
    const state = slice();
    const budget = await handedBudget(state);
    const whole = await ask(state, "ana", `/${budget.id}/content`);
    expect(whole.status).toBe(200);
    expect(await whole.text()).toBe("a,b\n1,2\n");
    expect(whole.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(whole.headers.get("content-security-policy")).toMatch(/^sandbox; default-src 'none'/);
    expect(whole.headers.get("x-content-type-options")).toBe("nosniff");
    const part = await ask(state, "ana", `/${budget.id}/content`, {
      headers: { Range: "bytes=2-4" },
    });
    expect(part.status).toBe(206);
    expect(await part.text()).toBe("b\n1");
    const past = await ask(state, "ana", `/${budget.id}/content`, {
      headers: { Range: "bytes=99-" },
    });
    expect(past.status).toBe(416);
    // An earlier version is not the app's to ask for.
    await put(state, "ana", "budget.csv", "newer\n", { id: budget.id, version: 1 });
    const asked = await ask(state, "ana", `/${budget.id}/content?version=1`);
    expect(await asked.text()).toBe("newer\n");
  });

  it("answers a file it was not handed as Files answers no file at all", async () => {
    const state = slice();
    const budget = await put(state, "ana", "budget.csv");
    for (const path of [`/${budget.id}`, `/${budget.id}/content`, "/no-such-file"]) {
      const answer = await ask(state, "ana", path);
      expect(answer.status).toBe(404);
      expect(await answer.json()).toEqual({
        error: "This app was not given that file. Open it from Files.",
      });
    }
  });
});

describe("saving from an app's page, over HTTP", () => {
  it("saves a 9 MB file in two pieces as the next version, with the same bytes back", async () => {
    const state = slice();
    const budget = await handedBudget(state);
    const size = 9 * 1024 * 1024;
    const body = new Uint8Array(size);
    for (let index = 0; index < size; index += 4099) body[index] = index % 251;
    const started = await ask(
      state,
      "ana",
      "/uploads",
      json({ name: "budget.csv", bytes: size, replaces: { id: budget.id, version: 1 } }),
    );
    expect(started.status).toBe(201);
    const { upload, pieces, pieceBytes } = (await started.json()) as {
      upload: string;
      pieces: number;
      pieceBytes: number;
    };
    expect({ pieces, pieceBytes }).toEqual({ pieces: 2, pieceBytes: 8 * 1024 * 1024 });
    for (const [index, from] of [
      [1, 0],
      [2, pieceBytes],
    ]) {
      const sent = await ask(state, "ana", `/uploads/${upload}/${index}`, {
        method: "PUT",
        body: body.slice(from, from + pieceBytes),
      });
      expect(sent.status).toBe(200);
    }
    const done = await ask(state, "ana", `/uploads/${upload}/done`, { method: "POST" });
    expect(done.status).toBe(201);
    expect(await done.json()).toEqual({
      file: {
        id: budget.id,
        name: "budget.csv",
        kind: "sheet",
        bytes: size,
        version: 2,
        role: "owner",
      },
    });
    const back = new Uint8Array(
      await (await ask(state, "ana", `/${budget.id}/content`)).arrayBuffer(),
    );
    expect(back.byteLength).toBe(size);
    expect(Buffer.compare(Buffer.from(back), Buffer.from(body))).toBe(0);
  }, 30_000);

  it("makes a new file that comes back handed to the app and made by it", async () => {
    const state = slice();
    const started = await ask(state, "ana", "/uploads", json({ name: "Plan.csv", bytes: 4 }));
    const { upload } = (await started.json()) as { upload: string };
    await ask(state, "ana", `/uploads/${upload}/1`, { method: "PUT", body: text("a,b\n") });
    const done = await ask(state, "ana", `/uploads/${upload}/done`, json({}));
    expect(done.status).toBe(201);
    const { file } = (await done.json()) as { file: { id: string; name: string; role: string } };
    expect(file).toMatchObject({ name: "Plan.csv", role: "owner", version: 1 });
    expect(await records.file(file.id)).toMatchObject({ madeBy: APP });
    expect((await ask(state, "ana", `/${file.id}`)).status).toBe(200);
  });

  it("answers a save from a stale version 409, and keeps the work as a copy when asked", async () => {
    const state = slice();
    const budget = await handedBudget(state);
    const started = await ask(
      state,
      "ana",
      "/uploads",
      json({ name: "budget.csv", bytes: 6, replaces: { id: budget.id, version: 1 } }),
    );
    const { upload } = (await started.json()) as { upload: string };
    await ask(state, "ana", `/uploads/${upload}/1`, { method: "PUT", body: text("mine\n\n") });
    await put(state, "ana", "budget.csv", "first\n", { id: budget.id, version: 1 });
    const refused = await ask(state, "ana", `/uploads/${upload}/done`, json({}));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({
      error: expect.stringMatching(/newer version/i),
      current: 2,
      upload,
    });
    const copy = await ask(state, "ana", `/uploads/${upload}/done`, json({ copy: true }));
    expect(copy.status).toBe(201);
    expect(await copy.json()).toMatchObject({
      file: { name: "budget (copy).csv", version: 1, role: "owner" },
    });
  });

  it("gives an upload up", async () => {
    const state = slice();
    const started = await ask(state, "ana", "/uploads", json({ name: "Plan.csv", bytes: 4 }));
    const { upload } = (await started.json()) as { upload: string };
    const gone = await ask(state, "ana", `/uploads/${upload}`, { method: "DELETE" });
    expect(gone.status).toBe(204);
    const again = await ask(state, "ana", `/uploads/${upload}`, { method: "DELETE" });
    expect(again.status).toBe(404);
    expect(await again.json()).toEqual({ error: "There is no upload here." });
  });

  it("refuses a piece over 8 MB, and details that are not JSON", async () => {
    const state = slice();
    const started = await ask(state, "ana", "/uploads", json({ name: "Plan.csv", bytes: 4 }));
    const { upload } = (await started.json()) as { upload: string };
    const large = await ask(state, "ana", `/uploads/${upload}/1`, {
      method: "PUT",
      body: new Uint8Array(8 * 1024 * 1024 + 1),
    });
    expect(large.status).toBe(413);
    expect(await large.json()).toEqual({ error: "A piece of an upload can be up to 8 MB." });
    const words = await ask(state, "ana", "/uploads", { method: "POST", body: "name=Plan.csv" });
    expect(words.status).toBe(400);
    expect(await words.json()).toEqual({ error: "Send the details as JSON." });
  });
});

describe("everything else an app's page might send", () => {
  it("answers an unknown address 404 and a wrong method 405, saying which are allowed", async () => {
    const state = slice();
    const budget = await handedBudget(state);
    for (const path of [
      "",
      `/${budget.id}/thumb`,
      `/${budget.id}/shares`,
      `/${budget.id}/apps`,
      `/${budget.id}/content/more`,
      "/uploads/u/1/more",
      "/uploads/u/first",
    ]) {
      const answer = await ask(state, "ana", path);
      expect([path, answer.status]).toEqual([path, 404]);
      expect(await answer.json()).toEqual({ error: "There is nothing at this address." });
    }
    for (const [path, method, allow] of [
      [`/${budget.id}`, "DELETE", "GET"],
      [`/${budget.id}`, "PATCH", "GET"],
      [`/${budget.id}/content`, "PUT", "GET"],
      ["/uploads", "GET", "POST"],
      ["/uploads/u", "POST", "DELETE"],
      ["/uploads/u/done", "PUT", "POST"],
      ["/uploads/u/1", "POST", "PUT"],
    ]) {
      const answer = await ask(state, "ana", path, { method });
      expect([path, answer.status]).toEqual([path, 405]);
      expect(answer.headers.get("allow")).toBe(allow);
      expect(await answer.json()).toEqual({ error: "Method not allowed." });
    }
    // Nothing was changed by any of it.
    expect(await records.file(budget.id)).toMatchObject({ version: 1, deletedAt: null });
  });

  it("answers a refusal with the status the rule gave", async () => {
    const state = slice();
    const budget = await put(state, "ana", "budget.csv");
    await records.share({
      fileId: budget.id,
      member: who(state, "ben").id,
      role: "viewer",
      by: who(state, "ana").id,
      at: "2026-12-08T12:00:00.000Z",
    });
    await opens.hand(who(state, "ben"), state, budget.id, APP);
    const viewer = await ask(
      state,
      "ben",
      "/uploads",
      json({ name: "budget.csv", bytes: 4, replaces: { id: budget.id, version: 1 } }),
    );
    expect(viewer.status).toBe(403);
    expect(await viewer.json()).toEqual({ error: "You can open this file, but not change it." });
    // A Slice admin takes the say back: the page is refused everything.
    const without = act(state, { type: "memberapp.files", id: APP, opens: null });
    const stopped = await ask(without, "ben", `/${budget.id}`);
    expect(stopped.status).toBe(403);
    expect(await stopped.json()).toEqual({
      error: "A Slice admin has not said this app may open files.",
    });
  });

  it("counts each change against the person's pace, and no reading", async () => {
    const state = slice();
    const budget = await handedBudget(state);
    const asked: string[] = [];
    let left = 2;
    const allow = async (subject: string) => {
      asked.push(subject);
      return left-- > 0;
    };
    expect((await ask(state, "ana", `/${budget.id}`, {}, { allow })).status).toBe(200);
    expect((await ask(state, "ana", `/${budget.id}/content`, {}, { allow })).status).toBe(200);
    expect(asked).toEqual([]);
    const start = () =>
      ask(state, "ana", "/uploads", json({ name: "Plan.csv", bytes: 4 }), { allow });
    expect((await start()).status).toBe(201);
    expect((await start()).status).toBe(201);
    const third = await start();
    expect(third.status).toBe(429);
    expect(await third.json()).toEqual({
      error: "Too many changes at once. Wait a minute, then try again.",
    });
    expect(asked).toEqual(["ana-sub", "ana-sub", "ana-sub"]);
    // An address that is not there is never counted.
    await ask(state, "ana", "/uploads/u/1/more", { method: "PUT" }, { allow });
    expect(asked).toHaveLength(3);
  });

  it("says only that Files could not be reached when something fails, and notes what did", async () => {
    const state = slice();
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = (message: string) =>
      ({
        forApp: () => ({
          about: async () => {
            throw new Error(message);
          },
        }),
      }) as unknown as FileOpens;
    const answer = await ask(state, "ana", "/x", {}, { opens: broken("the bucket said no") });
    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ error: "Files could not be reached. Please try again." });
    expect(JSON.parse(String(failed.mock.calls[0][0]))).toMatchObject({
      event: "files_request_failed",
    });
    expect(String(failed.mock.calls[0][0])).not.toContain("the bucket said no");
    // The switch is on and its tables are not there yet.
    const unready = await ask(
      state,
      "ana",
      "/x",
      {},
      { opens: broken("D1_ERROR: no such table: file_opens: SQLITE_ERROR") },
    );
    expect(unready.status).toBe(503);
    expect(await unready.json()).toEqual({ error: "Files are switched off." });
    failed.mockRestore();
  });
});

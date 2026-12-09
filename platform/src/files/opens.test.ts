import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import type { Member, MemberApp, State } from "../membership/contracts";
import { applyCommand, emptyState, enroll } from "../membership/domain";
import { memoryBytes } from "./bytes";
import { OpenRecords } from "./open-records";
import { FileOpens } from "./opens";
import { FileRecords } from "./records";
import { Files, SavedOver } from "./service";

let fixture: Awaited<ReturnType<typeof database>>;
let records: FileRecords;
let handed: OpenRecords;
let clock: Date;
let files: Files;
let opens: FileOpens;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
  records = new FileRecords(fixture.db);
  handed = new OpenRecords(fixture.db);
  clock = new Date("2026-12-08T12:00:00.000Z");
  files = new Files({ records, bytes: memoryBytes(), now: () => clock });
  opens = new FileOpens({ files, records: handed, now: () => clock });
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});
// What is noted when a file is handed over. Read by the test that checks it.
let noted: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  noted = vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => {
  noted.mockRestore();
});

// Made-up people. Cy is the Slice admin. Ana owns the files. Ben is who she shares with. Dee made
// the app "Sheets example", which opens csv files and is shared with Ana and Ben. Eve is a member
// the app is not shared with.
const meta = () => ({ id: crypto.randomUUID(), now: "2026-12-01T09:00:00.000Z" });
const act = (state: State, command: unknown, actor = "cy") =>
  applyCommand(state, `${actor}-sub`, command, meta()).state;
const APP = "sheets-example";
function slice() {
  const identity = (name: string) => ({
    subject: `${name}-sub`,
    email: `${name}@example.test`,
    emailManaged: true,
  });
  let state = enroll(emptyState("cy@example.test"), identity("cy"), meta()).state;
  const ids: Record<string, string> = {};
  for (const name of ["ana", "ben", "dee", "eve"]) {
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
  state = act(
    state,
    { type: "memberapp.create", id: APP, name: "Sheets example", description: "Opens tables." },
    "dee",
  );
  state = publish(state, ["csv"]);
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
  return state;
}
const publish = (state: State, endings: string[], id = APP) =>
  act(
    state,
    {
      type: "memberapp.publish",
      id,
      name: "Sheets example",
      description: "Opens tables.",
      powers: [],
      opens: endings,
    },
    "dee",
  );
/** A Slice admin agrees to the list the app has just now. */
const agree = (state: State) =>
  act(state, {
    type: "memberapp.files",
    id: APP,
    opens: state.memberApps.find((app) => app.id === APP)!.opens,
  });
const who = (state: State, name: string): Member =>
  state.members.find((member) => member.subject === `${name}-sub`)!;
const app = (state: State, id = APP): MemberApp => state.memberApps.find((item) => item.id === id)!;
/** What the app's page may do for this person, as the front door would ask for it. */
const page = (state: State, name: string, id = APP) =>
  opens.forApp({
    me: who(state, name),
    state,
    app: app(state, id),
    opens: app(state, id).opens ?? [],
  });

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
const share = (id: string, member: Member, role: "viewer" | "editor") =>
  records.share({ fileId: id, member: member.id, role, by: "ana", at: clock.toISOString() });
const days = (count: number) => {
  clock = new Date(clock.getTime() + count * 86_400_000);
};
/** What a refusal said, and with which status. */
async function refusal(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return { status: (error as { status?: number }).status, message: (error as Error).message };
  }
  return "answered";
}
const NOT_HANDED = {
  status: 404,
  message: "This app was not given that file. Open it from Files.",
};
const NO_SAY = { status: 403, message: "A Slice admin has not said this app may open files." };
const NO_FILE = { status: 404, message: "There is no file here." };
const NO_APP = { status: 404, message: "There is no app here." };
const NO_UPLOAD = { status: 404, message: "There is no upload here." };
const read = async (answer: { body: ReadableStream<Uint8Array> | null }) =>
  new TextDecoder().decode(await new Response(answer.body).arrayBuffer());
/** Sends a whole body through an app's page: start, one piece, done. */
async function save(
  asked: ReturnType<typeof page>,
  name: string,
  words: string,
  replaces?: { id: string; version: number },
) {
  const body = text(words);
  const started = await asked.start({ name, bytes: body.byteLength, replaces });
  await asked.piece(started.upload, 1, body.buffer as ArrayBuffer);
  return { upload: started.upload, done: (copy = false) => asked.done(started.upload, { copy }) };
}

describe("which endings a person has an app for", () => {
  it("is the people who run the app alone, until a Slice admin agrees", () => {
    const state = slice();
    expect(opens.endings(who(state, "dee"), state)).toEqual(["csv"]);
    // A Slice admin can do what an owner of any app does, so is offered it too.
    expect(opens.endings(who(state, "cy"), state)).toEqual(["csv"]);
    expect(opens.endings(who(state, "ana"), state)).toEqual([]);
    const agreed = agree(state);
    expect(opens.endings(who(agreed, "ana"), agreed)).toEqual(["csv"]);
    // Someone the app is not shared with is offered nothing, agreed or not.
    expect(opens.endings(who(agreed, "eve"), agreed)).toEqual([]);
  });

  it("leaves out an ending the app added after the admin agreed", () => {
    const state = publish(agree(slice()), ["csv", "xlsx"]);
    expect(opens.endings(who(state, "ana"), state)).toEqual(["csv"]);
    expect(opens.endings(who(state, "dee"), state)).toEqual(["csv", "xlsx"]);
    expect(opens.endings(who(agree(state), "ana"), agree(state))).toEqual(["csv", "xlsx"]);
  });

  it("is nothing for an app that is offline, a skill, or an app that opens nothing", () => {
    const state = agree(slice());
    const off = act(state, { type: "memberapp.live", id: APP, version: null }, "dee");
    expect(opens.endings(who(off, "ana"), off)).toEqual([]);
    expect(opens.endings(who(off, "dee"), off)).toEqual([]);
    const none = publish(state, []);
    expect(opens.endings(who(none, "dee"), none)).toEqual([]);
    const skilled = act(
      state,
      {
        type: "memberapp.create",
        id: "playbook",
        name: "Playbook",
        description: "How.",
        kind: "skill",
      },
      "dee",
    );
    expect(opens.endings(who(skilled, "dee"), skilled)).toEqual(["csv"]);
  });

  it("lists each ending once, in order, whatever number of apps open it", () => {
    let state = agree(slice());
    state = act(
      state,
      { type: "memberapp.create", id: "tables-example", name: "Tables", description: "More." },
      "dee",
    );
    state = publish(state, ["tsv", "csv"], "tables-example");
    expect(opens.endings(who(state, "dee"), state)).toEqual(["csv", "tsv"]);
  });
});

describe("handing a file to an app", () => {
  it("offers the apps that open its kind, and says where to go once one is chosen", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const budget = await put(state, "ana", "Budget.CSV");
    expect(await opens.offered(ana, state, budget.id)).toEqual([
      { id: APP, name: "Sheets example", until: null, canOpen: true },
    ]);
    expect(await opens.hand(ana, state, budget.id, APP)).toEqual({
      open: `/build/${APP}?file=${budget.id}`,
    });
    // It is held for 30 days from its last use.
    expect(await opens.offered(ana, state, budget.id)).toEqual([
      { id: APP, name: "Sheets example", until: "2027-01-07T12:00:00.000Z", canOpen: true },
    ]);
    // Noted with IDs only: no name of a person, an app or a file.
    expect(noted.mock.calls.map((call: unknown[]) => JSON.parse(String(call[0])))).toEqual([
      { event: "files.app_handed", app: APP, member: ana.id, file: budget.id },
    ]);
  });

  it("lists the apps that open a kind by name", async () => {
    let state = slice();
    // Made second and named to come first.
    state = act(
      state,
      { type: "memberapp.create", id: "grid-example", name: "Grid", description: "More." },
      "dee",
    );
    state = act(
      state,
      {
        type: "memberapp.publish",
        id: "grid-example",
        name: "Grid example",
        description: "More.",
        powers: [],
        opens: ["csv"],
      },
      "dee",
    );
    const mine = await put(state, "dee", "mine.csv");
    expect(
      (await opens.offered(who(state, "dee"), state, mine.id)).map((item) => item.name),
    ).toEqual(["Grid example", "Sheets example"]);
  });

  it("offers nothing for a kind no app opens, and refuses to hand it over", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const notes = await put(state, "ana", "notes.txt");
    expect(await opens.offered(ana, state, notes.id)).toEqual([]);
    expect(await refusal(() => opens.hand(ana, state, notes.id, APP))).toEqual({
      status: 400,
      message: "Sheets example does not open this kind of file.",
    });
    expect(await handed.heldBy(notes.id, ana.id, "")).toEqual([]);
  });

  it("is for the people who run the app alone until a Slice admin agrees", async () => {
    const state = slice();
    const budget = await put(state, "ana", "budget.csv");
    expect(await opens.offered(who(state, "ana"), state, budget.id)).toEqual([]);
    expect(await refusal(() => opens.hand(who(state, "ana"), state, budget.id, APP))).toEqual(
      NO_SAY,
    );
    const own = await put(state, "dee", "own.csv");
    expect((await opens.hand(who(state, "dee"), state, own.id, APP)).open).toContain(own.id);
  });

  it("answers someone who cannot open the app as if there were no such app", async () => {
    const state = agree(slice());
    const eve = who(state, "eve");
    const hers = await put(state, "eve", "hers.csv");
    expect(await opens.offered(eve, state, hers.id)).toEqual([]);
    expect(await refusal(() => opens.hand(eve, state, hers.id, APP))).toEqual(NO_APP);
    expect(await refusal(() => opens.hand(eve, state, hers.id, "nowhere"))).toEqual(NO_APP);
    // An app that went offline is no app to anyone.
    const off = act(state, { type: "memberapp.live", id: APP, version: null }, "dee");
    const budget = await put(off, "ana", "budget.csv");
    expect(await refusal(() => opens.hand(who(off, "ana"), off, budget.id, APP))).toEqual(NO_APP);
  });

  it("lets a viewer hand over a file they can only read", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv");
    await share(budget.id, who(state, "ben"), "viewer");
    await opens.hand(who(state, "ben"), state, budget.id, APP);
    expect(await page(state, "ben").about(budget.id)).toMatchObject({ role: "viewer" });
  });

  it("answers a file that is not the person's, or is deleted, as if there were none", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv");
    const ben = who(state, "ben");
    expect(await refusal(() => opens.offered(ben, state, budget.id))).toEqual(NO_FILE);
    expect(await refusal(() => opens.hand(ben, state, budget.id, APP))).toEqual(NO_FILE);
    expect(await refusal(() => opens.hand(ben, state, "nothing-here", APP))).toEqual(NO_FILE);
    await files.remove(who(state, "ana"), budget.id);
    expect(await refusal(() => opens.hand(who(state, "ana"), state, budget.id, APP))).toEqual(
      NO_FILE,
    );
  });

  it("never lets a Slice admin hand over a file they can open only as an admin", async () => {
    const state = agree(slice());
    const cy = who(state, "cy");
    const budget = await put(state, "ana", "budget.csv");
    // The admin can open it in Files, where that is noted.
    expect((await files.about(cy, state, budget.id)).role).toBe("viewer");
    expect(await refusal(() => opens.offered(cy, state, budget.id))).toEqual(NO_FILE);
    expect(await refusal(() => opens.hand(cy, state, budget.id, APP))).toEqual(NO_FILE);
    // Even with a row that should not be there, the app is told nothing.
    await handed.hand({
      fileId: budget.id,
      app: APP,
      member: cy.id,
      at: clock.toISOString(),
      usedAt: clock.toISOString(),
    });
    expect(await refusal(() => page(state, "cy").about(budget.id))).toEqual(NOT_HANDED);
    expect(await refusal(() => page(state, "cy").content(budget.id, null))).toEqual(NOT_HANDED);
    // Once it is shared with them, they are like anyone it was shared with.
    await share(budget.id, cy, "viewer");
    expect(await page(state, "cy").about(budget.id)).toMatchObject({ role: "viewer" });
  });

  it("still lists an app that holds a file it is no longer offered for, so it can be taken away", async () => {
    let state = agree(slice());
    const ana = who(state, "ana");
    const budget = await put(state, "ana", "budget.csv");
    const notes = await put(state, "ana", "notes.txt", "words");
    await opens.hand(ana, state, budget.id, APP);
    expect(await opens.heldFiles(ana, state)).toEqual([budget.id]);
    // The app stops opening csv files. It still has the budget, and the list still says so.
    state = publish(state, ["txt"]);
    expect(opens.endings(ana, state)).toEqual([]);
    expect(await page(state, "ana").about(budget.id)).toMatchObject({ id: budget.id });
    expect(await opens.offered(ana, state, budget.id)).toEqual([
      { id: APP, name: "Sheets example", until: "2027-01-07T12:00:00.000Z", canOpen: false },
    ]);
    expect(await opens.heldFiles(ana, state)).toEqual([budget.id]);
    // It cannot be handed the file again, and a file it never had lists nothing.
    expect(await refusal(() => opens.hand(ana, state, budget.id, APP))).toEqual({
      status: 400,
      message: "Sheets example does not open this kind of file.",
    });
    expect(await opens.offered(ana, state, notes.id)).toEqual([]);
    // Taken away, it is gone from both.
    await opens.take(ana, budget.id, APP);
    expect(await opens.offered(ana, state, budget.id)).toEqual([]);
    expect(await opens.heldFiles(ana, state)).toEqual([]);
    expect(await refusal(() => page(state, "ana").about(budget.id))).toEqual(NOT_HANDED);
  });

  it("lists a file an app made, of a kind it does not open, as one the app has", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const made = await (await save(page(state, "ana"), "Plan.docx", "words")).done();
    expect(await opens.heldFiles(ana, state)).toEqual([made.id]);
    expect(await opens.offered(ana, state, made.id)).toEqual([
      { id: APP, name: "Sheets example", until: "2027-01-07T12:00:00.000Z", canOpen: false },
    ]);
  });

  it("lists nothing as held by an app the person can no longer open, or by other people", async () => {
    let state = agree(slice());
    const ana = who(state, "ana");
    const budget = await put(state, "ana", "budget.csv");
    await share(budget.id, who(state, "ben"), "viewer");
    await opens.hand(ana, state, budget.id, APP);
    // Ben was shared the file and never handed it to anything.
    expect(await opens.heldFiles(who(state, "ben"), state)).toEqual([]);
    expect((await opens.offered(who(state, "ben"), state, budget.id))[0].until).toBeNull();
    // Ana is taken off the app: its address no longer answers her, so there is nothing to show.
    state = act(
      state,
      {
        type: "app.update",
        id: APP,
        visibility: "private",
        managers: [who(state, "dee").id],
        people: [{ memberId: who(state, "ben").id, powers: [] }],
      },
      "dee",
    );
    expect(await opens.heldFiles(ana, state)).toEqual([]);
    expect(await opens.offered(ana, state, budget.id)).toEqual([]);
  });

  it("is taken away by the person who handed it over, and only theirs", async () => {
    const state = agree(slice());
    const [ana, ben] = [who(state, "ana"), who(state, "ben")];
    const budget = await put(state, "ana", "budget.csv");
    await share(budget.id, ben, "editor");
    await opens.hand(ana, state, budget.id, APP);
    await opens.hand(ben, state, budget.id, APP);
    await opens.take(ana, budget.id, APP);
    expect(await refusal(() => page(state, "ana").about(budget.id))).toEqual(NOT_HANDED);
    expect(await page(state, "ben").about(budget.id)).toMatchObject({ role: "editor" });
  });
});

describe("what an app's page may do with a file", () => {
  it("is told a little about a file it was handed, and reads its bytes as a download", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv", "a,b\n1,2\n");
    await opens.hand(who(state, "ana"), state, budget.id, APP);
    // Not who owns it, who it is shared with, or its earlier versions.
    expect(await page(state, "ana").about(budget.id)).toEqual({
      id: budget.id,
      name: "budget.csv",
      kind: "sheet",
      bytes: 8,
      version: 1,
      role: "owner",
    });
    const answer = await page(state, "ana").content(budget.id, null);
    expect(await read(answer)).toBe("a,b\n1,2\n");
    // The same headers Files gives every answer that carries bytes: it cannot act as a page.
    expect(answer.headers["Content-Security-Policy"]).toMatch(/^sandbox; default-src 'none'/);
    expect(answer.headers["Content-Disposition"]).toMatch(/^attachment/);
    // Part of it, when part is asked for.
    const part = await page(state, "ana").content(budget.id, "bytes=0-2");
    expect(part.status).toBe(206);
    expect(await read(part)).toBe("a,b");
  });

  it("is refused everything while no Slice admin has agreed, unless the person runs the app", async () => {
    const state = slice();
    const budget = await put(state, "ana", "budget.csv");
    const asked = page(state, "ana");
    expect(await refusal(() => asked.about(budget.id))).toEqual(NO_SAY);
    expect(await refusal(() => asked.content(budget.id, null))).toEqual(NO_SAY);
    expect(await refusal(() => asked.start({ name: "new.csv", bytes: 4 }))).toEqual(NO_SAY);
    expect(await refusal(() => asked.piece("x", 1, new ArrayBuffer(1)))).toEqual(NO_SAY);
    expect(await refusal(() => asked.done("x", {}))).toEqual(NO_SAY);
    expect(await refusal(() => asked.cancel("x"))).toEqual(NO_SAY);
    // The people who run the app can try it before anyone agrees.
    const own = await put(state, "dee", "own.csv");
    await opens.hand(who(state, "dee"), state, own.id, APP);
    expect(await page(state, "dee").about(own.id)).toMatchObject({ name: "own.csv" });
  });

  it("is refused everything by a version that says it opens nothing", async () => {
    const state = agree(slice());
    const me = who(state, "dee");
    const nothing = opens.forApp({ me, state, app: app(state), opens: [] });
    expect(await refusal(() => nothing.start({ name: "new.csv", bytes: 4 }))).toEqual(NO_SAY);
  });

  it("is refused again the day a Slice admin takes the say back", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv");
    await opens.hand(who(state, "ana"), state, budget.id, APP);
    days(1);
    const back = act(state, { type: "memberapp.files", id: APP, opens: null });
    expect(await refusal(() => page(back, "ana").about(budget.id))).toEqual(NO_SAY);
    expect(await refusal(() => page(back, "ana").content(budget.id, null))).toEqual(NO_SAY);
  });

  describe("a file it was never handed", () => {
    /** Every way a page could reach a file: its details, its bytes, and a save over it. */
    const every = async (asked: ReturnType<typeof page>, id: string) => [
      await refusal(() => asked.about(id)),
      await refusal(() => asked.content(id, null)),
      await refusal(() => asked.start({ name: "x.csv", bytes: 4, replaces: { id, version: 1 } })),
    ];
    const refusedThrice = [NOT_HANDED, NOT_HANDED, NOT_HANDED];

    it("is another file the same person owns", async () => {
      const state = agree(slice());
      const budget = await put(state, "ana", "budget.csv");
      const other = await put(state, "ana", "other.csv");
      await opens.hand(who(state, "ana"), state, budget.id, APP);
      expect(await every(page(state, "ana"), other.id)).toEqual(refusedThrice);
      expect(await every(page(state, "ana"), "nothing-here")).toEqual(refusedThrice);
    });

    it("was handed to a different app", async () => {
      let state = agree(slice());
      state = act(
        state,
        { type: "memberapp.create", id: "tables-example", name: "Tables", description: "More." },
        "dee",
      );
      state = publish(state, ["csv"], "tables-example");
      const budget = await put(state, "dee", "budget.csv");
      await opens.hand(who(state, "dee"), state, budget.id, "tables-example");
      expect(await every(page(state, "dee"), budget.id)).toEqual(refusedThrice);
      expect(await page(state, "dee", "tables-example").about(budget.id)).toMatchObject({
        id: budget.id,
      });
    });

    it("was handed to this app by a different person", async () => {
      const state = agree(slice());
      const budget = await put(state, "ana", "budget.csv");
      await share(budget.id, who(state, "ben"), "editor");
      await opens.hand(who(state, "ben"), state, budget.id, APP);
      // Its owner did not hand it over, so in the owner's session the app has nothing.
      expect(await every(page(state, "ana"), budget.id)).toEqual(refusedThrice);
    });

    it("was handed over 31 days ago and not used since", async () => {
      const state = agree(slice());
      const budget = await put(state, "ana", "budget.csv");
      await opens.hand(who(state, "ana"), state, budget.id, APP);
      days(29);
      // A use on day 29 starts its 30 days again.
      expect(await page(state, "ana").about(budget.id)).toMatchObject({ id: budget.id });
      days(30);
      expect(await page(state, "ana").about(budget.id)).toMatchObject({ id: budget.id });
      days(31);
      expect(await every(page(state, "ana"), budget.id)).toEqual(refusedThrice);
    });

    it("was taken away a moment ago", async () => {
      const state = agree(slice());
      const budget = await put(state, "ana", "budget.csv");
      await opens.hand(who(state, "ana"), state, budget.id, APP);
      await opens.take(who(state, "ana"), budget.id, APP);
      expect(await every(page(state, "ana"), budget.id)).toEqual(refusedThrice);
    });

    it("is no longer shared with the person who handed it over", async () => {
      const state = agree(slice());
      const budget = await put(state, "ana", "budget.csv");
      await share(budget.id, who(state, "ben"), "editor");
      await opens.hand(who(state, "ben"), state, budget.id, APP);
      await records.unshare(budget.id, who(state, "ben").id);
      expect(await every(page(state, "ben"), budget.id)).toEqual(refusedThrice);
    });

    it("is deleted, even for its owner", async () => {
      const state = agree(slice());
      const budget = await put(state, "ana", "budget.csv");
      await opens.hand(who(state, "ana"), state, budget.id, APP);
      await files.remove(who(state, "ana"), budget.id);
      expect(await every(page(state, "ana"), budget.id)).toEqual(refusedThrice);
    });
  });
});

describe("saving from an app's page", () => {
  it("puts a newer version in the file's place for someone who may change it", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv");
    await share(budget.id, who(state, "ben"), "editor");
    await opens.hand(who(state, "ben"), state, budget.id, APP);
    const saving = await save(page(state, "ben"), "budget.csv", "a,b\n3,4\n", {
      id: budget.id,
      version: 1,
    });
    expect(await saving.done()).toEqual({
      id: budget.id,
      name: "budget.csv",
      kind: "sheet",
      bytes: 8,
      version: 2,
      role: "editor",
    });
    expect(await read(await page(state, "ben").content(budget.id, null))).toBe("a,b\n3,4\n");
    // It is still an upload's file, not one the app made, and still its owner's.
    const kept = (await records.file(budget.id))!;
    expect(kept).toMatchObject({ madeBy: null, owner: who(state, "ana").id });
  });

  it("refuses a viewer, in the words Files uses", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv");
    await share(budget.id, who(state, "ben"), "viewer");
    await opens.hand(who(state, "ben"), state, budget.id, APP);
    expect(
      await refusal(() =>
        page(state, "ben").start({
          name: "budget.csv",
          bytes: 4,
          replaces: { id: budget.id, version: 1 },
        }),
      ),
    ).toEqual({ status: 403, message: "You can open this file, but not change it." });
    expect(
      await refusal(() =>
        page(state, "ben").start({ name: "budget.csv", bytes: 4, replaces: "budget" }),
      ),
    ).toEqual({ status: 400, message: "Say which file this replaces, and from which version." });
  });

  it("never saves over a newer version: the work is kept as a copy that is the person's own", async () => {
    const state = agree(slice());
    const [ana, ben] = [who(state, "ana"), who(state, "ben")];
    const budget = await put(state, "ana", "budget.csv");
    await share(budget.id, ben, "editor");
    await opens.hand(ben, state, budget.id, APP);
    const saving = await save(page(state, "ben"), "budget.csv", "ben's\n", {
      id: budget.id,
      version: 1,
    });
    // Ana saves first, from the Files page.
    await put(state, "ana", "budget.csv", "ana's\n", { id: budget.id, version: 1 });
    const refused = await saving.done().catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(SavedOver);
    expect(refused).toMatchObject({ status: 409, current: 2, upload: saving.upload });
    expect(await read(await files.content(ana, budget.id, { range: null, download: false }))).toBe(
      "ana's\n",
    );
    // Asked again as a copy: Ben's own file, made by the app, and handed to it.
    const copy = await saving.done(true);
    expect(copy).toMatchObject({ name: "budget (copy).csv", version: 1, role: "owner" });
    expect(copy.id).not.toBe(budget.id);
    expect(await records.file(copy.id)).toMatchObject({ owner: ben.id, madeBy: APP });
    expect(await read(await page(state, "ben").content(copy.id, null))).toBe("ben's\n");
  });

  it("does not save over a file the person took back while the save was under way", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const budget = await put(state, "ana", "budget.csv");
    await opens.hand(ana, state, budget.id, APP);
    const saving = await save(page(state, "ana"), "budget.csv", "later\n", {
      id: budget.id,
      version: 1,
    });
    await opens.take(ana, budget.id, APP);
    expect(await refusal(() => saving.done())).toEqual(NOT_HANDED);
    // Nothing was saved, and the app was not handed the file again by its own save.
    expect(await records.file(budget.id)).toMatchObject({ version: 1 });
    expect(await refusal(() => page(state, "ana").about(budget.id))).toEqual(NOT_HANDED);
    // The work is not lost: handed the file again, the same save goes through.
    await opens.hand(ana, state, budget.id, APP);
    expect(await saving.done()).toMatchObject({ id: budget.id, version: 2 });
  });

  it("keeps the work as a copy of the person's own, even after the file was taken back", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const budget = await put(state, "ana", "budget.csv");
    await opens.hand(ana, state, budget.id, APP);
    const saving = await save(page(state, "ana"), "budget.csv", "later\n", {
      id: budget.id,
      version: 1,
    });
    await opens.take(ana, budget.id, APP);
    const copy = await saving.done(true);
    expect(copy).toMatchObject({ name: "budget (copy).csv", version: 1, role: "owner" });
    // The copy is the app's work and handed to it; the file taken back stays taken back.
    expect(await page(state, "ana").about(copy.id)).toMatchObject({ id: copy.id });
    expect(await refusal(() => page(state, "ana").about(budget.id))).toEqual(NOT_HANDED);
    expect(await records.file(budget.id)).toMatchObject({ version: 1 });
  });

  it("makes a new file that is the person's own, made by the app and handed to it", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const saving = await save(page(state, "ana"), "Plan.docx", "words");
    const made = await saving.done();
    expect(made).toMatchObject({ name: "Plan.docx", kind: "document", version: 1, role: "owner" });
    expect(await records.file(made.id)).toMatchObject({ owner: ana.id, madeBy: APP });
    // It is in her Files like any other, and the app can open it again.
    expect((await files.list(ana, state, {})).files.map((file) => file.id)).toEqual([made.id]);
    expect(await page(state, "ana").about(made.id)).toMatchObject({ id: made.id });
    // The note of the upload is gone once it ends.
    expect(await handed.started(saving.upload, APP, ana.id)).toBe(false);
  });

  it("touches only uploads this app started for this person", async () => {
    let state = agree(slice());
    state = act(
      state,
      { type: "memberapp.create", id: "tables-example", name: "Tables", description: "More." },
      "dee",
    );
    state = publish(state, ["csv"], "tables-example");
    const ana = who(state, "ana");
    // One Ana started from the Files page, whole and waiting to be finished.
    const body = text("hers\n");
    const hers = await files.start(ana, { name: "hers.csv", bytes: body.byteLength });
    await files.piece(ana, hers.upload, 1, body.buffer as ArrayBuffer);
    const asked = page(state, "ana");
    expect(await refusal(() => asked.piece(hers.upload, 1, body.buffer as ArrayBuffer))).toEqual(
      NO_UPLOAD,
    );
    expect(await refusal(() => asked.done(hers.upload, {}))).toEqual(NO_UPLOAD);
    expect(await refusal(() => asked.cancel(hers.upload))).toEqual(NO_UPLOAD);
    expect((await files.done(ana, state, hers.upload)).name).toBe("hers.csv");
    // One this app started for Dee is not another app's, and not Ana's.
    const saving = await save(page(state, "dee"), "dee.csv", "dee's\n");
    expect(
      await refusal(() => page(state, "dee", "tables-example").done(saving.upload, {})),
    ).toEqual(NO_UPLOAD);
    expect(await refusal(() => asked.done(saving.upload, {}))).toEqual(NO_UPLOAD);
    expect((await saving.done()).name).toBe("dee.csv");
  });

  it("gives an upload up, and forgets it", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const saving = await save(page(state, "ana"), "new.csv", "x\n");
    await page(state, "ana").cancel(saving.upload);
    expect(await handed.started(saving.upload, APP, ana.id)).toBe(false);
    expect(await refusal(() => saving.done())).toEqual(NO_UPLOAD);
    expect((await files.list(ana, state, {})).files).toEqual([]);
  });
});

describe("when the database refuses partway", () => {
  const refuses = () => Promise.reject(new Error("D1_ERROR: made up for this test"));

  it("gives an upload up when it cannot be noted as the app's, so it holds no room", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    vi.spyOn(handed, "startedBy").mockImplementationOnce(refuses);
    const asked = page(state, "ana");
    await expect(asked.start({ name: "new.csv", bytes: 4 })).rejects.toThrow("D1_ERROR");
    // Nothing is left under way to count against her, and the next save starts as usual.
    expect((await files.list(ana, state, {})).used).toBe(0);
    expect((await (await save(asked, "new.csv", "x,y\n")).done()).name).toBe("new.csv");
  });

  it("still hands a file over when clearing up after others fails", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv");
    vi.spyOn(handed, "sweep").mockImplementationOnce(refuses);
    expect(await opens.hand(who(state, "ana"), state, budget.id, APP)).toEqual({
      open: `/build/${APP}?file=${budget.id}`,
    });
    expect(await page(state, "ana").about(budget.id)).toMatchObject({ id: budget.id });
  });

  it("still answers about a file when its use that day cannot be noted", async () => {
    const state = agree(slice());
    const budget = await put(state, "ana", "budget.csv");
    await opens.hand(who(state, "ana"), state, budget.id, APP);
    days(2);
    vi.spyOn(handed, "touch").mockImplementationOnce(refuses);
    expect(await page(state, "ana").about(budget.id)).toMatchObject({ name: "budget.csv" });
  });

  it("keeps a file it made when handing it to the app fails: the person hands it over", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const saving = await save(page(state, "ana"), "new.csv", "x,y\n");
    vi.spyOn(handed, "hand").mockImplementationOnce(refuses);
    const made = await saving.done();
    expect(await records.file(made.id)).toMatchObject({ owner: ana.id, madeBy: APP });
    expect(await refusal(() => page(state, "ana").about(made.id))).toEqual(NOT_HANDED);
    await opens.hand(ana, state, made.id, APP);
    expect(await page(state, "ana").about(made.id)).toMatchObject({ id: made.id });
  });

  it("finishes a save, and gives one up, when the note of the upload cannot be removed", async () => {
    const state = agree(slice());
    const ana = who(state, "ana");
    const first = await save(page(state, "ana"), "one.csv", "1\n");
    vi.spyOn(handed, "ended").mockImplementationOnce(refuses);
    expect((await first.done()).name).toBe("one.csv");
    const second = await save(page(state, "ana"), "two.csv", "2\n");
    vi.spyOn(handed, "ended").mockImplementationOnce(refuses);
    await page(state, "ana").cancel(second.upload);
    expect((await files.list(ana, state, {})).files.map((file) => file.name)).toEqual(["one.csv"]);
  });
});

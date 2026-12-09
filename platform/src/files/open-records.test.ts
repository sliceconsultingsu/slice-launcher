import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { OpenRecords, type OpenRow } from "./open-records";

let fixture: Awaited<ReturnType<typeof database>>;
let opens: OpenRecords;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
  opens = new OpenRecords(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});

const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 8, 12);
/** A moment `days` after the tests' own start. */
const on = (days: number, seconds = 0) =>
  new Date(start + days * DAY + seconds * 1000).toISOString();
const row = (over: Partial<OpenRow> = {}): OpenRow => ({
  fileId: "budget",
  app: "sheets-example",
  member: "ana",
  at: on(0),
  usedAt: on(0),
  ...over,
});
/** A file's record, with only what these tests read: that it is there. */
const keep = (id: string) =>
  fixture.db
    .prepare(
      `INSERT INTO files (id, owner, name, kind, version, bytes, store, created_at, changed_at, changed_by)
       VALUES (?, 'ana', 'budget.csv', 'sheet', 1, 10, ?, ?, ?, 'ana')`,
    )
    .bind(id, `files/${id}/v1`, on(0), on(0))
    .run();
const count = async (table: string) =>
  (await fixture.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe("what a person handed to an app", () => {
  it("is kept once: handing it again renews it and keeps when it was first handed", async () => {
    await opens.hand(row());
    await opens.hand(row({ at: on(3), usedAt: on(3) }));
    expect(await count("file_opens")).toBe(1);
    expect(await opens.held("budget", "sheets-example", "ana", on(0))).toEqual(
      row({ usedAt: on(3) }),
    );
  });

  it("is held for 30 days from its last use, and not a second longer", async () => {
    await opens.hand(row());
    // Asked 30 days on, to the second: anything used on or after day 0 is still held.
    expect(await opens.held("budget", "sheets-example", "ana", on(0))).not.toBeNull();
    // Asked a second later, the oldest use that still counts is a second after it was used.
    expect(await opens.held("budget", "sheets-example", "ana", on(0, 1))).toBeNull();
  });

  it("is held only for that file, that app and that person", async () => {
    await opens.hand(row());
    expect(await opens.held("other", "sheets-example", "ana", on(0))).toBeNull();
    expect(await opens.held("budget", "slides-example", "ana", on(0))).toBeNull();
    expect(await opens.held("budget", "sheets-example", "ben", on(0))).toBeNull();
  });

  it("lists the apps one person handed one file to, leaving out the lapsed and other people's", async () => {
    await opens.hand(row());
    await opens.hand(row({ app: "slides-example", usedAt: on(2) }));
    await opens.hand(row({ app: "old-example", usedAt: on(-40), at: on(-40) }));
    await opens.hand(row({ member: "ben", app: "bens-example" }));
    await opens.hand(row({ fileId: "other", app: "docs-example" }));
    expect((await opens.heldBy("budget", "ana", on(-30))).map((held) => held.app)).toEqual([
      "sheets-example",
      "slides-example",
    ]);
  });

  it("lists every file one person handed to any app, with the app, leaving out the lapsed", async () => {
    await opens.hand(row());
    await opens.hand(row({ fileId: "plan", app: "notes-example" }));
    await opens.hand(row({ fileId: "old", usedAt: on(-31) }));
    await opens.hand(row({ member: "ben", fileId: "bens" }));
    expect(await opens.heldFor("ana", on(-30), 10)).toEqual([
      { fileId: "budget", app: "sheets-example" },
      { fileId: "plan", app: "notes-example" },
    ]);
    // No more than it was asked for.
    expect(await opens.heldFor("ana", on(-30), 1)).toHaveLength(1);
  });

  it("notes a use at most once a day, so a busy editor writes little", async () => {
    await opens.hand(row());
    // Within a day of the last note: nothing changes.
    await opens.touch("budget", "sheets-example", "ana", on(0, 3600), on(-1, 3600));
    expect((await opens.held("budget", "sheets-example", "ana", on(0)))!.usedAt).toBe(on(0));
    // A day and more after it: the use is noted.
    await opens.touch("budget", "sheets-example", "ana", on(1, 60), on(0, 60));
    expect((await opens.held("budget", "sheets-example", "ana", on(0)))!.usedAt).toBe(on(1, 60));
    // Noting a use never hands anything over.
    await opens.touch("other", "sheets-example", "ana", on(1), on(0));
    expect(await count("file_opens")).toBe(1);
  });

  it("is taken away one at a time", async () => {
    await opens.hand(row());
    await opens.hand(row({ app: "slides-example" }));
    await opens.hand(row({ member: "ben" }));
    await opens.take("budget", "sheets-example", "ana");
    expect(await opens.held("budget", "sheets-example", "ana", on(0))).toBeNull();
    expect(await opens.held("budget", "slides-example", "ana", on(0))).not.toBeNull();
    expect(await opens.held("budget", "sheets-example", "ben", on(0))).not.toBeNull();
  });
});

describe("the uploads an app's page started", () => {
  it("belong to that app and that person alone", async () => {
    await opens.startedBy("up1", "sheets-example", "ana", on(0));
    expect(await opens.started("up1", "sheets-example", "ana")).toBe(true);
    expect(await opens.started("up1", "slides-example", "ana")).toBe(false);
    expect(await opens.started("up1", "sheets-example", "ben")).toBe(false);
    expect(await opens.started("up2", "sheets-example", "ana")).toBe(false);
  });

  it("are forgotten once they end", async () => {
    await opens.startedBy("up1", "sheets-example", "ana", on(0));
    await opens.ended("up1");
    expect(await opens.started("up1", "sheets-example", "ana")).toBe(false);
    // Ending one that was never noted is nothing.
    await opens.ended("never");
  });
});

describe("clearing up", () => {
  it("removes what lapsed, what belongs to a file that is gone, and notes of old uploads", async () => {
    await keep("budget");
    await opens.hand(row());
    await opens.hand(row({ app: "old-example", at: on(-40), usedAt: on(-40) }));
    await opens.hand(row({ fileId: "gone", app: "docs-example" }));
    await opens.startedBy("fresh", "sheets-example", "ana", on(0));
    await opens.startedBy("stale", "sheets-example", "ana", on(-2));
    await opens.sweep(on(-30), on(-1), 20);
    expect((await opens.heldBy("budget", "ana", on(-400))).map((held) => held.app)).toEqual([
      "sheets-example",
    ]);
    expect(await opens.heldBy("gone", "ana", on(-400))).toEqual([]);
    expect(await opens.started("fresh", "sheets-example", "ana")).toBe(true);
    expect(await opens.started("stale", "sheets-example", "ana")).toBe(false);
  });

  it("removes no more than it was told to of each, and finishes on a later pass", async () => {
    await keep("budget");
    for (const app of ["a", "b", "c"]) await opens.hand(row({ app, at: on(-40), usedAt: on(-40) }));
    for (const fileId of ["g1", "g2", "g3"]) await opens.hand(row({ fileId }));
    for (const upload of ["u1", "u2", "u3"])
      await opens.startedBy(upload, "sheets-example", "ana", on(-2));
    await opens.sweep(on(-30), on(-1), 2);
    // Two lapsed and two of files that are gone went; one of each is left for next time.
    expect(await count("file_opens")).toBe(2);
    expect(await count("file_app_uploads")).toBe(1);
    await opens.sweep(on(-30), on(-1), 2);
    expect(await count("file_opens")).toBe(0);
    expect(await count("file_app_uploads")).toBe(0);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import {
  APP_ANALYTICS_FROM,
  appUsage,
  forgetUsage,
  ownUsage,
  recordOpen,
  recordSeen,
  seenScript,
} from "./usage";

let fixture: Awaited<ReturnType<typeof database>>;
let bare: Awaited<ReturnType<typeof database>>;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
  // A database from before the table exists: code is released before its migration.
  bare = await database();
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
});
afterAll(async () => {
  await fixture?.runtime.dispose();
  await bare?.runtime.dispose();
});

const at = (time: string) => new Date(`2026-12-01T${time}Z`);
const rows = async () =>
  (
    await fixture.db
      .prepare("SELECT member_id, app_id, day, opens, seconds FROM app_usage ORDER BY day, app_id")
      .all()
  ).results;

describe("counting a person's use of an app", () => {
  it("counts an opening, then the time between signs of life", async () => {
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    await recordSeen(fixture.db, "ana", "notes", at("10:00:30"));
    await recordSeen(fixture.db, "ana", "notes", at("10:01:00"));
    expect(await rows()).toEqual([
      { member_id: "ana", app_id: "notes", day: "2026-12-01", opens: 1, seconds: 60 },
    ]);
  });

  it("counts moving between an app's pages as one use, and coming back later as another", async () => {
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    // Another page of the same app a moment later: the same use, and the time in between.
    await recordOpen(fixture.db, "ana", "notes", at("10:00:40"));
    // Back after lunch: a new use, and the hours away are not time in the app.
    await recordOpen(fixture.db, "ana", "notes", at("13:00:00"));
    expect(await rows()).toMatchObject([{ opens: 2, seconds: 40 }]);
  });

  it("does not count a gap too long to be continuous use, and starts the clock again", async () => {
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    await recordSeen(fixture.db, "ana", "notes", at("10:10:00"));
    await recordSeen(fixture.db, "ana", "notes", at("10:10:30"));
    expect(await rows()).toMatchObject([{ opens: 1, seconds: 30 }]);
  });

  it("never adds more time than has passed, however often a page reports", async () => {
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    for (let second = 1; second <= 45; second += 1)
      await recordSeen(fixture.db, "ana", "notes", at(`10:00:${String(second).padStart(2, "0")}`));
    const [row] = (await rows()) as { seconds: number }[];
    expect(row.seconds).toBeGreaterThanOrEqual(40);
    expect(row.seconds).toBeLessThanOrEqual(45);
  });

  it("keeps people, apps and days apart, and a report with no opening counts no use", async () => {
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    await recordOpen(fixture.db, "max", "notes", at("10:00:00"));
    await recordOpen(fixture.db, "ana", "ledger", at("10:00:00"));
    await recordOpen(fixture.db, "ana", "notes", new Date("2026-12-02T10:00:00Z"));
    await recordSeen(fixture.db, "sam", "notes", at("10:00:00"));
    expect(await rows()).toEqual([
      { member_id: "ana", app_id: "ledger", day: "2026-12-01", opens: 1, seconds: 0 },
      { member_id: "ana", app_id: "notes", day: "2026-12-01", opens: 1, seconds: 0 },
      { member_id: "max", app_id: "notes", day: "2026-12-01", opens: 1, seconds: 0 },
      { member_id: "sam", app_id: "notes", day: "2026-12-01", opens: 0, seconds: 0 },
      { member_id: "ana", app_id: "notes", day: "2026-12-02", opens: 1, seconds: 0 },
    ]);
  });
});

describe("reading a person's own use", () => {
  it("adds up the last 30 days per app, most used first, and nobody else's", async () => {
    await recordOpen(fixture.db, "ana", "notes", new Date("2026-11-20T10:00:00Z"));
    await recordSeen(fixture.db, "ana", "notes", new Date("2026-11-20T10:00:30Z"));
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    await recordSeen(fixture.db, "ana", "notes", at("10:01:00"));
    await recordOpen(fixture.db, "ana", "ledger", at("11:00:00"));
    await recordOpen(fixture.db, "max", "ledger", at("11:00:00"));
    // Too long ago to be in the last 30 days.
    await recordOpen(fixture.db, "ana", "old", new Date("2026-10-30T10:00:00Z"));
    expect(await ownUsage(fixture.db, "ana", 30, at("12:00:00"))).toEqual([
      { appId: "notes", opens: 2, seconds: 90, lastDay: "2026-12-01" },
      { appId: "ledger", opens: 1, seconds: 0, lastDay: "2026-12-01" },
    ]);
    expect(await ownUsage(fixture.db, "nobody", 30, at("12:00:00"))).toEqual([]);
  });

  it("forgets everything about a person who is removed", async () => {
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    await recordOpen(fixture.db, "max", "notes", at("10:00:00"));
    await forgetUsage(fixture.db, "ana");
    expect(await rows()).toMatchObject([{ member_id: "max" }]);
  });
});

describe("reading one app's use by everyone, for the people who run it", () => {
  const on = (day: string, time: string) => new Date(`2026-12-${day}T${time}Z`);

  it("adds up each person and each day, and no other app", async () => {
    await recordOpen(fixture.db, "ana", "notes", on("09", "10:00:00"));
    await recordSeen(fixture.db, "ana", "notes", on("09", "10:01:00"));
    await recordOpen(fixture.db, "max", "notes", on("09", "11:00:00"));
    await recordSeen(fixture.db, "max", "notes", on("09", "11:00:30"));
    await recordOpen(fixture.db, "max", "notes", on("10", "09:00:00"));
    await recordSeen(fixture.db, "max", "notes", on("10", "09:01:15"));
    await recordOpen(fixture.db, "ana", "ledger", on("10", "09:00:00"));
    expect(await appUsage(fixture.db, "notes", 30, on("10", "12:00:00"))).toEqual({
      days: 30,
      from: APP_ANALYTICS_FROM,
      // Most time first.
      people: [
        { memberId: "max", opens: 2, seconds: 105, lastDay: "2026-12-10" },
        { memberId: "ana", opens: 1, seconds: 60, lastDay: "2026-12-09" },
      ],
      // Oldest day first.
      byDay: [
        { day: "2026-12-09", people: 2, opens: 2, seconds: 90 },
        { day: "2026-12-10", people: 1, opens: 1, seconds: 75 },
      ],
    });
    expect(await appUsage(fixture.db, "nothing", 30, on("10", "12:00:00"))).toMatchObject({
      people: [],
      byDay: [],
    });
  });

  it("leaves out what was counted while a person was told only they could see it", async () => {
    // The day before analytics began, and the day it did.
    await recordOpen(fixture.db, "ana", "notes", new Date("2026-12-07T10:00:00Z"));
    await recordOpen(fixture.db, "max", "notes", new Date(`${APP_ANALYTICS_FROM}T10:00:00Z`));
    const told = await appUsage(fixture.db, "notes", 30, on("10", "12:00:00"));
    expect(told.people.map((person) => person.memberId)).toEqual(["max"]);
    expect(told.byDay.map((day) => day.day)).toEqual([APP_ANALYTICS_FROM]);
    // The person still sees all of their own.
    expect(await ownUsage(fixture.db, "ana", 30, on("10", "12:00:00"))).toHaveLength(1);
  });

  it("reaches back only as far as it is asked to, once that is later than the start", async () => {
    await recordOpen(fixture.db, "ana", "notes", new Date("2027-01-01T10:00:00Z"));
    await recordOpen(fixture.db, "ana", "notes", new Date("2027-02-20T10:00:00Z"));
    const told = await appUsage(fixture.db, "notes", 30, new Date("2027-02-20T12:00:00Z"));
    expect(told.from).toBe("2027-01-22");
    expect(told.byDay.map((day) => day.day)).toEqual(["2027-02-20"]);
  });

  it("is empty, without failing, where there is no table or the read fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await appUsage(bare.db, "notes")).toMatchObject({ people: [], byDay: [] });
    expect(logged).not.toHaveBeenCalled();
    const broken = {
      prepare: () => {
        throw new TypeError("D1_ERROR: ana@example.test could not be read");
      },
    };
    expect(await appUsage(broken as never, "notes")).toMatchObject({ people: [], byDay: [] });
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("example.test");
    logged.mockRestore();
  });
});

describe("when use cannot be recorded", () => {
  it("records and shows nothing, without failing, until the table exists", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await recordOpen(bare.db, "ana", "notes");
    await recordSeen(bare.db, "ana", "notes");
    await forgetUsage(bare.db, "ana");
    expect(await ownUsage(bare.db, "ana")).toEqual([]);
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it("never fails the page it was called from, and says only what kind of failure it was", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = {
      prepare: () => {
        throw new TypeError("D1_ERROR: ana@example.test could not be written");
      },
    };
    await recordOpen(broken as never, "ana", "notes");
    await recordSeen(broken as never, "ana", "notes");
    expect(await ownUsage(broken as never, "ana")).toEqual([]);
    expect(logged).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("example.test");
    logged.mockRestore();
  });
});

describe("the script a member app's page reports with", () => {
  it("posts to the address it is given, and nothing else", () => {
    const script = seenScript("/__slice/seen");
    expect(script).toContain('fetch("/__slice/seen",{method:"POST"');
    expect(script).toContain("30000");
    expect(script).toContain('document.visibilityState==="visible"');
    // It reads nothing from the page and sends no body.
    expect(script).not.toContain("body:");
    expect(script).not.toContain("innerHTML");
    expect(() => new Function(script)).not.toThrow();
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import {
  APP_ANALYTICS_FROM,
  MOST_A_DAY,
  MOST_TRENDS,
  appTrends,
  appUsage,
  forgetUsage,
  ownUsage,
  ownUsageByDay,
  recordCount,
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

  it("does not rewind the clock when a delayed opening arrives after a heartbeat", async () => {
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    await recordSeen(fixture.db, "ana", "notes", at("10:00:30"));
    await recordOpen(fixture.db, "ana", "notes", at("10:00:20"));
    await recordSeen(fixture.db, "ana", "notes", at("10:01:00"));
    expect(
      await fixture.db.prepare("SELECT opens, seconds, last_seen FROM app_usage").first(),
    ).toEqual({ opens: 1, seconds: 60, last_seen: at("10:01:00").toISOString() });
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

  it("adds up each day they used an app, oldest first, all their apps together", async () => {
    await recordOpen(fixture.db, "ana", "notes", new Date("2026-11-20T10:00:00Z"));
    await recordSeen(fixture.db, "ana", "notes", new Date("2026-11-20T10:00:30Z"));
    await recordOpen(fixture.db, "ana", "notes", at("10:00:00"));
    await recordSeen(fixture.db, "ana", "notes", at("10:01:00"));
    await recordOpen(fixture.db, "ana", "ledger", at("11:00:00"));
    await recordSeen(fixture.db, "ana", "ledger", at("11:00:20"));
    await recordOpen(fixture.db, "max", "ledger", at("11:00:00"));
    await recordOpen(fixture.db, "ana", "old", new Date("2026-10-30T10:00:00Z"));
    // A day with no use is not listed, and nobody else's use is counted in.
    expect(await ownUsageByDay(fixture.db, "ana", 30, at("12:00:00"))).toEqual([
      { day: "2026-11-20", opens: 1, seconds: 30 },
      { day: "2026-12-01", opens: 2, seconds: 80 },
    ]);
    expect(await ownUsageByDay(fixture.db, "nobody", 30, at("12:00:00"))).toEqual([]);
    // No table yet, or a read that fails, is no use on record.
    expect(await ownUsageByDay(bare.db, "ana")).toEqual([]);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = {
      prepare: () => {
        throw new TypeError("D1_ERROR: ana@example.test could not be read");
      },
    };
    expect(await ownUsageByDay(broken as never, "ana")).toEqual([]);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("example.test");
    logged.mockRestore();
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
      screens: [],
      events: [],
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
    expect(await appUsage(broken as never, "notes")).toMatchObject({
      people: [],
      byDay: [],
      screens: [],
      events: [],
    });
    // Once for its use and once for what was counted inside it, which are read apart.
    expect(logged).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("example.test");
    logged.mockRestore();
  });
});

describe("reading how many people used several apps", () => {
  const on = (day: string, time: string) => new Date(`2026-12-${day}T${time}Z`);

  it("counts different people in all and on each day, for the apps asked about only", async () => {
    await recordOpen(fixture.db, "ana", "notes", on("09", "10:00:00"));
    await recordOpen(fixture.db, "max", "notes", on("09", "11:00:00"));
    await recordOpen(fixture.db, "max", "notes", on("10", "09:00:00"));
    await recordOpen(fixture.db, "ana", "ledger", on("10", "09:00:00"));
    await recordOpen(fixture.db, "ana", "other", on("10", "09:00:00"));
    expect(
      await appTrends(fixture.db, ["notes", "ledger", "unused"], 30, on("10", "12:00:00")),
    ).toEqual({
      from: APP_ANALYTICS_FROM,
      // An app nobody used is not listed. Someone who came back is one person.
      apps: [
        { appId: "ledger", people: 1, opens: 1, byDay: [{ day: "2026-12-10", people: 1 }] },
        {
          appId: "notes",
          people: 2,
          opens: 3,
          byDay: [
            { day: "2026-12-09", people: 2 },
            { day: "2026-12-10", people: 1 },
          ],
        },
      ],
    });
    // Who they were is in none of it.
    expect(
      JSON.stringify(await appTrends(fixture.db, ["notes"], 30, on("10", "12:00:00"))),
    ).not.toMatch(/ana|max/);
  });

  it("leaves out what was counted before owners were shown an app's use", async () => {
    await recordOpen(fixture.db, "ana", "notes", new Date("2026-12-07T10:00:00Z"));
    expect(await appTrends(fixture.db, ["notes"], 30, on("10", "12:00:00"))).toEqual({
      from: APP_ANALYTICS_FROM,
      apps: [],
    });
    // Later it reaches back only as far as it is asked to.
    expect(
      (await appTrends(fixture.db, ["notes"], 30, new Date("2027-02-20T12:00:00Z"))).from,
    ).toBe("2027-01-22");
  });

  it("asks nothing for no apps, never about too many, and is empty where it cannot read", async () => {
    const asked = { prepare: vi.fn() };
    expect(await appTrends(asked as never, [], 30, on("10", "12:00:00"))).toEqual({
      from: APP_ANALYTICS_FROM,
      apps: [],
    });
    expect(asked.prepare).not.toHaveBeenCalled();
    const many = Array.from({ length: MOST_TRENDS + 20 }, (_, at) => `app-${at}`);
    await recordOpen(fixture.db, "ana", "app-0", on("09", "10:00:00"));
    await recordOpen(fixture.db, "ana", `app-${MOST_TRENDS}`, on("09", "10:00:00"));
    expect(
      (await appTrends(fixture.db, many, 30, on("10", "12:00:00"))).apps.map((app) => app.appId),
    ).toEqual(["app-0"]);
    expect(await appTrends(bare.db, ["notes"])).toMatchObject({ apps: [] });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = {
      prepare: () => {
        throw new TypeError("D1_ERROR: ana@example.test could not be read");
      },
    };
    expect(await appTrends(broken as never, ["notes"])).toMatchObject({ apps: [] });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("example.test");
    logged.mockRestore();
  });
});

describe("counting what happens inside an app", () => {
  const on = (day: string, time: string) => new Date(`2026-12-${day}T${time}Z`);

  it("adds up each screen and each thing the app counts, with how many people and never who", async () => {
    await recordCount(fixture.db, "ana", "notes", "screen", "home", on("09", "10:00:00"));
    await recordCount(fixture.db, "ana", "notes", "screen", "home", on("09", "10:05:00"));
    await recordCount(fixture.db, "max", "notes", "screen", "home", on("10", "09:00:00"));
    await recordCount(fixture.db, "max", "notes", "screen", "tasks", on("10", "09:01:00"));
    await recordCount(fixture.db, "max", "notes", "event", "task_closed", on("10", "09:02:00"));
    // A screen and a count of the same name are two things, and another app's are not this one's.
    await recordCount(fixture.db, "max", "notes", "event", "home", on("10", "09:03:00"));
    await recordCount(fixture.db, "ana", "ledger", "screen", "home", on("10", "09:00:00"));
    const told = await appUsage(fixture.db, "notes", 30, on("10", "12:00:00"));
    // Most often first, then by name.
    expect(told.screens).toEqual([
      { name: "home", times: 3, people: 2 },
      { name: "tasks", times: 1, people: 1 },
    ]);
    expect(told.events).toEqual([
      { name: "home", times: 1, people: 1 },
      { name: "task_closed", times: 1, people: 1 },
    ]);
    expect(JSON.stringify([told.screens, told.events])).not.toMatch(/ana|max/);
  });

  it("leaves out what was counted before the people who run an app were shown its use", async () => {
    await recordCount(
      fixture.db,
      "ana",
      "notes",
      "screen",
      "home",
      new Date("2026-12-07T10:00:00Z"),
    );
    await recordCount(
      fixture.db,
      "max",
      "notes",
      "screen",
      "tasks",
      new Date(`${APP_ANALYTICS_FROM}T10:00:00Z`),
    );
    const told = await appUsage(fixture.db, "notes", 30, on("10", "12:00:00"));
    expect(told.screens.map((screen) => screen.name)).toEqual(["tasks"]);
  });

  it("stops adding to one person's count for a day once it could mean nothing", async () => {
    await fixture.db
      .prepare(
        "INSERT INTO app_counts(member_id, app_id, day, kind, name, times) VALUES ('ana', 'notes', '2026-12-10', 'event', 'task_closed', ?)",
      )
      .bind(MOST_A_DAY - 1)
      .run();
    for (let again = 0; again < 3; again += 1)
      await recordCount(fixture.db, "ana", "notes", "event", "task_closed", on("10", "09:00:00"));
    const told = await appUsage(fixture.db, "notes", 30, on("10", "12:00:00"));
    expect(told.events).toEqual([{ name: "task_closed", times: MOST_A_DAY, people: 1 }]);
    // The next day starts again.
    await recordCount(fixture.db, "ana", "notes", "event", "task_closed", on("11", "09:00:00"));
    expect((await appUsage(fixture.db, "notes", 30, on("11", "12:00:00"))).events[0].times).toBe(
      MOST_A_DAY + 1,
    );
  });

  it("is forgotten with the rest of a person's use when they are removed", async () => {
    await recordOpen(fixture.db, "ana", "notes", on("09", "10:00:00"));
    await recordCount(fixture.db, "ana", "notes", "screen", "home", on("09", "10:00:00"));
    await recordCount(fixture.db, "max", "notes", "screen", "home", on("09", "10:00:00"));
    await forgetUsage(fixture.db, "ana");
    const told = await appUsage(fixture.db, "notes", 30, on("10", "12:00:00"));
    expect(told.people).toEqual([]);
    expect(told.screens).toEqual([{ name: "home", times: 1, people: 1 }]);
  });

  it("shows the rest of an app's use, and forgets it, while its own table is not there yet", async () => {
    // The code is released before its migration: app_usage exists and app_counts does not.
    const before = await database();
    try {
      await migrate(before.db);
      await before.db.prepare("DROP TABLE app_counts").run();
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      await recordOpen(before.db, "ana", "notes", on("09", "10:00:00"));
      await recordCount(before.db, "ana", "notes", "screen", "home", on("09", "10:00:00"));
      const told = await appUsage(before.db, "notes", 30, on("10", "12:00:00"));
      expect(told.people).toHaveLength(1);
      expect(told.screens).toEqual([]);
      await forgetUsage(before.db, "ana");
      expect((await appUsage(before.db, "notes", 30, on("10", "12:00:00"))).people).toEqual([]);
      expect(logged).not.toHaveBeenCalled();
      logged.mockRestore();
    } finally {
      await before.runtime.dispose();
    }
  }, 30_000);
});

describe("when use cannot be recorded", () => {
  it("records and shows nothing, without failing, until the table exists", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await recordOpen(bare.db, "ana", "notes");
    await recordSeen(bare.db, "ana", "notes");
    await recordCount(bare.db, "ana", "notes", "screen", "home");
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
    await recordCount(broken as never, "ana", "notes", "event", "task_closed");
    expect(await ownUsage(broken as never, "ana")).toEqual([]);
    expect(logged).toHaveBeenCalledTimes(4);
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

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { OPEN_LIMITS, openKind, recordOpenChange } from "./open";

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

const day = new Date("2026-12-07T15:00:00Z");
const times = async (appId: string, on = "2026-12-07") =>
  (
    await fixture.db
      .prepare("SELECT times FROM open_changes WHERE app_id = ? AND day = ?")
      .bind(appId, on)
      .first<{ times: number }>()
  )?.times ?? null;

describe("counting an app's changes from people outside Slice", () => {
  it("allows 5,000 changes a day to one app", () => {
    expect(OPEN_LIMITS.changesADay).toBe(5000);
  });

  it("counts the first change of a day", async () => {
    expect(await recordOpenChange(fixture.db, "forms", day)).toBe("counted");
    expect(await times("forms")).toBe(1);
    expect(await recordOpenChange(fixture.db, "forms", day)).toBe("counted");
    expect(await times("forms")).toBe(2);
  });

  it("takes the change that reaches the daily limit and refuses the next, counting no further", async () => {
    await fixture.db
      .prepare("INSERT INTO open_changes(app_id, day, times) VALUES ('forms', '2026-12-07', 4999)")
      .run();
    expect(await recordOpenChange(fixture.db, "forms", day)).toBe("counted");
    expect(await times("forms")).toBe(5000);
    expect(await recordOpenChange(fixture.db, "forms", day)).toBe("full");
    expect(await recordOpenChange(fixture.db, "forms", day)).toBe("full");
    expect(await times("forms")).toBe(5000);
  });

  it("starts again on the next day, by the UTC date", async () => {
    await fixture.db
      .prepare("INSERT INTO open_changes(app_id, day, times) VALUES ('forms', '2026-12-07', 5000)")
      .run();
    // One second before midnight UTC is still the day that is full.
    expect(await recordOpenChange(fixture.db, "forms", new Date("2026-12-07T23:59:59Z"))).toBe(
      "full",
    );
    expect(await recordOpenChange(fixture.db, "forms", new Date("2026-12-08T00:00:00Z"))).toBe(
      "counted",
    );
    expect(await times("forms", "2026-12-08")).toBe(1);
  });

  it("keeps each app's count apart", async () => {
    await fixture.db
      .prepare("INSERT INTO open_changes(app_id, day, times) VALUES ('forms', '2026-12-07', 5000)")
      .run();
    expect(await recordOpenChange(fixture.db, "sign-ups", day)).toBe("counted");
    expect(await times("sign-ups")).toBe(1);
  });

  it("says it failed, and does not throw, when the count cannot be kept", async () => {
    const broken = {
      prepare() {
        throw new Error("no such table: open_changes");
      },
    } as unknown as Parameters<typeof recordOpenChange>[0];
    expect(await recordOpenChange(broken, "forms", day)).toBe("failed");
    // The same when the statement is made and then fails, as with a table that is not there.
    await fixture.db.prepare("ALTER TABLE open_changes RENAME TO open_changes_away").run();
    try {
      expect(await recordOpenChange(fixture.db, "forms", day)).toBe("failed");
    } finally {
      await fixture.db.prepare("ALTER TABLE open_changes_away RENAME TO open_changes").run();
    }
  });
});

describe("which addresses of an app are open ones", () => {
  it("knows a page, a call to the app's code and a file of the kit", () => {
    for (const path of ["/open", "/open/", "/open/form", "/open/img/a.png"])
      expect(openKind(path), path).toBe("page");
    expect(openKind("/api/open/x")).toBe("api");
    expect(openKind("/api/open/")).toBe("api");
    expect(openKind("/__slice/kit/1/kit.js")).toBe("kit");
  });

  it("takes nothing else for one, however close its name", () => {
    for (const path of [
      "/",
      "/openx",
      "/open-house",
      "/opening/form",
      "/Open/form",
      "/api/open",
      "/api/openx/a",
      "/API/open/a",
      "/api/items",
      "/__slice/me",
      "/__slice/kit/2/kit.js",
      "/__slice/kit/1",
      "/docs/open/form",
    ])
      expect(openKind(path), path).toBeNull();
  });
});

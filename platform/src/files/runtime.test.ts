import { describe, expect, it } from "vitest";
import { appFilesDeps, filesDeps, filesEnabled, openWithEnabled } from "./runtime";

describe("the switch for Files", () => {
  const bucket = {};

  it("is on only for the exact setting and a bound bucket", () => {
    expect(filesEnabled({ FILES_ENABLED: "true", FILES: bucket })).toBe(true);
  });

  it("stays off for anything else", () => {
    expect(filesEnabled({ FILES_ENABLED: "TRUE", FILES: bucket })).toBe(false);
    expect(filesEnabled({ FILES_ENABLED: "1", FILES: bucket })).toBe(false);
    expect(filesEnabled({ FILES_ENABLED: "true" })).toBe(false);
    expect(filesEnabled({ FILES: bucket })).toBe(false);
    expect(filesEnabled({})).toBe(false);
  });
});

describe("the switch for Open with", () => {
  const on = { FILES_OPEN_WITH: "true", FILES_ENABLED: "true", FILES: {} };

  it("is on only for the exact setting, while Files itself is on", () => {
    expect(openWithEnabled(on)).toBe(true);
  });

  it("stays off for anything else", () => {
    expect(openWithEnabled({ ...on, FILES_OPEN_WITH: "TRUE" })).toBe(false);
    expect(openWithEnabled({ ...on, FILES_ENABLED: "false" })).toBe(false);
    expect(openWithEnabled({ FILES_OPEN_WITH: "true", FILES_ENABLED: "true" })).toBe(false);
    expect(openWithEnabled({ FILES_ENABLED: "true", FILES: {} })).toBe(false);
  });
});

describe("what the Files addresses are given in production", () => {
  // Stand-ins for the bindings. Nothing here is asked for anything but the limiter.
  const bound = { MEMBERSHIP_DB: {} as D1Database, FILES: {} as R2Bucket };

  it("gives them no Files at all while it is switched off", () => {
    expect(filesDeps({ ...bound, FILES_ENABLED: "false" }).files).toBeUndefined();
    expect(
      filesDeps({ MEMBERSHIP_DB: bound.MEMBERSHIP_DB, FILES_ENABLED: "true" }).files,
    ).toBeUndefined();
  });

  it("gives them Files once it is switched on and the bucket is bound", () => {
    expect(filesDeps({ ...bound, FILES_ENABLED: "true" }).files).toBeDefined();
  });

  it("gives them Open with only while its own switch is on too", () => {
    expect(filesDeps({ ...bound, FILES_ENABLED: "true" }).opens).toBeUndefined();
    expect(
      filesDeps({ ...bound, FILES_ENABLED: "true", FILES_OPEN_WITH: "false" }).opens,
    ).toBeUndefined();
    expect(
      filesDeps({ ...bound, FILES_ENABLED: "false", FILES_OPEN_WITH: "true" }).opens,
    ).toBeUndefined();
    expect(
      filesDeps({ ...bound, FILES_ENABLED: "true", FILES_OPEN_WITH: "true" }).opens,
    ).toBeDefined();
  });

  it("gives an app's address nothing while Open with is off, and the person's own pace while it is on", async () => {
    expect(appFilesDeps({ ...bound, FILES_ENABLED: "true" })).toBeNull();
    expect(appFilesDeps({ ...bound, FILES_ENABLED: "false", FILES_OPEN_WITH: "true" })).toBeNull();
    const asked: string[] = [];
    const on = appFilesDeps({
      ...bound,
      FILES_ENABLED: "true",
      FILES_OPEN_WITH: "true",
      FILE_LIMITER: {
        limit: async ({ key }) => {
          asked.push(key);
          return { success: false };
        },
      },
    })!;
    expect(on.opens).toBeDefined();
    expect(await on.allow!("ana-sub")).toBe(false);
    expect(asked).toEqual(["files:ana-sub"]);
  });

  it("paces each person on their own, and does not pace where no limit is bound", async () => {
    const keys: string[] = [];
    const limiter = {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        return { success: key !== "files:busy-sub" };
      },
    };
    const deps = filesDeps({ ...bound, FILES_ENABLED: "true", FILE_LIMITER: limiter });
    expect(await deps.allow?.("ana-sub")).toBe(true);
    expect(await deps.allow?.("busy-sub")).toBe(false);
    expect(keys).toEqual(["files:ana-sub", "files:busy-sub"]);
    expect(filesDeps({ ...bound, FILES_ENABLED: "true" }).allow).toBeUndefined();
  });
});

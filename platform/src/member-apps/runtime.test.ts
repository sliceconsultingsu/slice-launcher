import { describe, expect, it, vi } from "vitest";
import {
  appFiles,
  launcherOrigin,
  memberAppRequest,
  memberAppsEnabled,
  memberAppsService,
  openLimits,
  openPagesEnabled,
  handedFiles,
} from "./runtime";

const kv = { put: async () => {}, getWithMetadata: async () => ({ value: null, metadata: null }) };
const base = {
  MEMBER_APPS_ENABLED: "true",
  LAUNCHER_ORIGIN: "https://slice.example",
  APP_FILES: kv as unknown as KVNamespace,
  MEMBERSHIP_DB: {} as D1Database,
};
const request = new Request("https://elsewhere.example/api/membership");
const dispatcher = {
  get: () => ({ fetch: async () => new Response("hi") }),
} as unknown as DispatchNamespace;

describe("whether member apps are switched on", () => {
  it("is on only when the setting is exactly true and the file store is bound", () => {
    expect(memberAppsEnabled(base)).toBe(true);
    expect(memberAppsEnabled({ ...base, MEMBER_APPS_ENABLED: "false" })).toBe(false);
    expect(memberAppsEnabled({ ...base, MEMBER_APPS_ENABLED: "TRUE" })).toBe(false);
    expect(memberAppsEnabled({ ...base, MEMBER_APPS_ENABLED: undefined })).toBe(false);
    expect(memberAppsEnabled({ ...base, APP_FILES: undefined })).toBe(false);
  });

  it("offers no file store, no tools and no app addresses while off", () => {
    const off = { ...base, MEMBER_APPS_ENABLED: "false" };
    expect(appFiles(off)).toBeNull();
    expect(memberAppsService(request, off)).toBeUndefined();
    expect(memberAppRequest(new Request("https://notes.slice.example/"), off, "notes")).toBeNull();
    expect(memberAppsService(request, base)).toBeDefined();
  });

  it("uses the configured launcher address, or the request's when it is missing or wrong", () => {
    expect(launcherOrigin(request, base)).toBe("https://slice.example");
    for (const value of [
      undefined,
      "",
      "slice.example",
      "http://slice.example",
      "https://slice.example/x",
    ])
      expect(launcherOrigin(request, { ...base, LAUNCHER_ORIGIN: value })).toBe(
        "https://elsewhere.example",
      );
  });
});

describe("whether an app can have server code", () => {
  const on = { ...base, APPS: dispatcher, APPS_ACCOUNT_ID: "acct", APPS_API_TOKEN: "token" };

  it("needs the dispatch namespace, the account and the token, all three", () => {
    expect(memberAppsService(request, on)!.serverEnabled).toBe(true);
    expect(memberAppsService(request, base)!.serverEnabled).toBe(false);
    expect(memberAppsService(request, { ...on, APPS: undefined })!.serverEnabled).toBe(false);
    expect(memberAppsService(request, { ...on, APPS_ACCOUNT_ID: "" })!.serverEnabled).toBe(false);
    expect(memberAppsService(request, { ...on, APPS_API_TOKEN: undefined })!.serverEnabled).toBe(
      false,
    );
  });
});

describe("whether pages can be open to people outside Slice", () => {
  const on = { ...base, OPEN_PAGES_ENABLED: "true" };
  /** A stand-in for one of Cloudflare's rate limits: it writes down what it was asked. */
  const limiter = (name: string, asked: string[], success: boolean) =>
    ({
      limit: async ({ key }: { key: string }) => {
        asked.push(`${name} ${key}`);
        return { success };
      },
    }) as unknown as RateLimit;

  it("is on only when member apps are on and the setting is exactly true", () => {
    expect(openPagesEnabled(on)).toBe(true);
    expect(openLimits(on).enabled).toBe(true);
    expect(openPagesEnabled(base)).toBe(false);
    expect(openPagesEnabled({ ...on, OPEN_PAGES_ENABLED: "false" })).toBe(false);
    expect(openPagesEnabled({ ...on, OPEN_PAGES_ENABLED: "TRUE" })).toBe(false);
    expect(openPagesEnabled({ ...on, MEMBER_APPS_ENABLED: "false" })).toBe(false);
    expect(openPagesEnabled({ ...on, APP_FILES: undefined })).toBe(false);
    expect(openLimits(base).enabled).toBe(false);
  });

  it("asks one limit for an app's changes and another for its reads, by app", async () => {
    const asked: string[] = [];
    const limits = openLimits({
      ...on,
      OPEN_CHANGE_LIMITER: limiter("changes", asked, false),
      OPEN_READ_LIMITER: limiter("reads", asked, true),
    });
    expect(await limits.pace("notes", "change")).toBe(false);
    expect(await limits.pace("notes", "read")).toBe(true);
    expect(await limits.pace("ledger", "read")).toBe(true);
    expect(asked).toEqual(["changes open:notes", "reads open:notes", "reads open:ledger"]);
  });

  it("sets no pace where a limit is not bound, and refuses when one cannot be asked", async () => {
    expect(await openLimits(on).pace("notes", "change")).toBe(true);
    expect(await openLimits(on).pace("notes", "read")).toBe(true);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = {
      limit: async () => {
        throw new TypeError("made-up fault");
      },
    } as unknown as RateLimit;
    expect(await openLimits({ ...on, OPEN_CHANGE_LIMITER: broken }).pace("notes", "change")).toBe(
      false,
    );
    expect(logged).toHaveBeenCalledWith(
      JSON.stringify({ event: "open_pace_not_asked", error: "TypeError" }),
    );
    logged.mockRestore();
  });

  it("takes no change when the day's count cannot be kept", async () => {
    // A database that cannot answer, as before migration 0017 has been applied.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await openLimits(on).today("notes")).toBe("failed");
    logged.mockRestore();
  });
});

describe("whether an app's page can ask about a file it was handed", () => {
  const bound = { MEMBERSHIP_DB: {} as D1Database, FILES: {} };

  it("has nowhere to ask while Open with or Files is switched off", () => {
    expect(handedFiles({ ...bound })).toEqual({});
    expect(handedFiles({ ...bound, FILES_ENABLED: "true" })).toEqual({});
    expect(handedFiles({ ...bound, FILES_ENABLED: "true", FILES_OPEN_WITH: "false" })).toEqual({});
    expect(handedFiles({ ...bound, FILES_ENABLED: "false", FILES_OPEN_WITH: "true" })).toEqual({});
  });

  it("tells the builder's guide whether an app can open files", () => {
    const service = (extra: Record<string, unknown>) =>
      memberAppsService(request, { ...base, FILES: {}, ...extra })?.openWithEnabled;
    expect(service({})).toBe(false);
    expect(service({ FILES_ENABLED: "true" })).toBe(false);
    expect(service({ FILES_ENABLED: "true", FILES_OPEN_WITH: "true" })).toBe(true);
  });

  it("is answered by Files' own addresses for apps while both are on", () => {
    const { handed } = handedFiles({ ...bound, FILES_ENABLED: "true", FILES_OPEN_WITH: "true" });
    expect(handed).toBeTypeOf("function");
  });
});

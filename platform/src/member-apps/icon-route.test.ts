import { describe, expect, it } from "vitest";
import { MembershipError } from "../membership/contracts";
import { ICON_POLICY, iconRequest } from "./icon-route";
import type { MemberApps } from "./service";

const identity = { subject: "ana-sub", email: "ana@example.test" };
const picture = new TextEncoder().encode("<svg/>");
const asked: [string, number][] = [];
const service = {
  icon: async (_who: unknown, id: string, version: number) => {
    asked.push([id, version]);
    if (id !== "notes" || version !== 3) throw new MembershipError(404, "There is no such icon.");
    return { type: "image/svg+xml", body: picture.buffer };
  },
} as unknown as MemberApps;
const get = (path: string, method = "GET", deps: { service?: MemberApps } = { service }) =>
  iconRequest(new Request(`https://slice.example${path}`, { method }), identity, "notes", deps);

describe("an app's icon, as Slice OS serves it", () => {
  it("is a picture that may run nothing and reach nothing, kept by the browser as long as it likes", async () => {
    const response = await get("/api/member-apps/notes/icon?v=3");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(response.headers.get("Content-Security-Policy")).toBe(ICON_POLICY);
    expect(ICON_POLICY).toContain("sandbox");
    expect(ICON_POLICY).toContain("default-src 'none'");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(response.headers.get("Cache-Control")).toContain("private");
    expect(await response.text()).toBe("<svg/>");
    const head = await get("/api/member-apps/notes/icon?v=3", "HEAD");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });

  it("answers 404 for a version that is not the icon's, is not a number, or is missing", async () => {
    asked.length = 0;
    expect((await get("/api/member-apps/notes/icon?v=2")).status).toBe(404);
    for (const query of ["", "?v=", "?v=0", "?v=-1", "?v=1.5", "?v=abc"])
      expect((await get(`/api/member-apps/notes/icon${query}`)).status).toBe(404);
    // Only a whole version number is ever passed on.
    expect(asked).toEqual([["notes", 2]]);
  });

  it("is read only, and is not there while member apps are switched off", async () => {
    const posted = await get("/api/member-apps/notes/icon?v=3", "POST");
    expect(posted.status).toBe(405);
    expect((await get("/api/member-apps/notes/icon?v=3", "GET", {})).status).toBe(404);
  });
});

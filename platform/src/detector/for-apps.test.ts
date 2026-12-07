import { afterEach, describe, expect, it, vi } from "vitest";

import { applyCommand, emptyState, enroll } from "../membership/domain";
import type { State } from "../membership/contracts";
import { allowedApps, DETECTOR_PATH, detectorForServer, LIMITS } from "./for-apps";

// An owner and two active members. Ana makes an app and shares it with nobody; Max cannot open it.
const meta = () => ({ id: crypto.randomUUID(), now: "2026-12-07T12:00:00Z" });
const identity = (name: string) => ({
  subject: `${name}-sub`,
  email: `${name}@example.test`,
  emailManaged: true,
});
const act = (state: State, command: unknown, actor = "owner") =>
  applyCommand(state, `${actor}-sub`, command, meta()).state;
function organization() {
  let state = enroll(emptyState("owner@example.test"), identity("owner"), meta()).state;
  const ids: Record<string, string> = {};
  for (const name of ["ana", "max"]) {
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
  const about = { id: "notes", name: "Team notes", description: "Notes the team shares." };
  state = act(state, { type: "memberapp.create", ...about }, "ana");
  state = act(state, { type: "memberapp.publish", ...about, powers: [] }, "ana");
  return { state, ids };
}

const TEXT = "SECRETWORD is in a text that a member pasted to be checked.";
const scored = { ok: true, summary: { ai_likelihood_percent: 12 }, passages: [] };
/** A stand-in for the detector service: records what it was sent and answers as told. */
const service = (answer: () => Response | Promise<Response> = () => Response.json(scored)) => {
  const sent: { url: string; method: string; body: unknown }[] = [];
  return {
    sent,
    fetch: vi.fn(async (request: Request) => {
      sent.push({ url: request.url, method: request.method, body: await request.json() });
      return answer();
    }),
  };
};
type Deps = Parameters<typeof detectorForServer>[0];
const ask = (
  state: State,
  member: string,
  extra: Partial<Deps> = {},
  body: unknown = { text: TEXT },
  said: unknown = { app: "notes", member },
) =>
  detectorForServer(
    { loadState: async () => state, allowed: "notes", service: service(), ...extra },
    said,
    body,
  );

afterEach(() => vi.restoreAllMocks());

describe("a member app's text for the detector", () => {
  it("is asked at /detector", () => {
    expect(DETECTOR_PATH).toBe("/detector");
  });

  it("reads the list of allowed apps from a setting, with commas between", () => {
    expect(allowedApps(" ai-text-check, notes ,, ")).toEqual(["ai-text-check", "notes"]);
    expect(allowedApps(undefined)).toEqual([]);
    expect(allowedApps("")).toEqual([]);
  });

  it("refuses an app that is not on the list, without calling the service", async () => {
    const { state, ids } = organization();
    for (const allowed of ["other-app", "", undefined, "notesx"]) {
      const made = service();
      const answer = await ask(state, ids.ana, { allowed, service: made });
      expect(answer).toEqual({
        status: 403,
        body: { error: "This app has not been allowed to use the detector." },
      });
      expect(made.fetch).not.toHaveBeenCalled();
    }
  });

  it("refuses a member who cannot open the app, in the same words", async () => {
    const { state, ids } = organization();
    const made = service();
    const answer = await ask(state, ids.max, { service: made });
    expect(answer).toEqual({
      status: 403,
      body: { error: "This app has not been allowed to use the detector." },
    });
    expect(made.fetch).not.toHaveBeenCalled();
  });

  it("refuses what did not come from Slice OS", async () => {
    const { state, ids } = organization();
    for (const said of [null, {}, { app: "notes" }, { member: ids.ana }, "notes"]) {
      const made = service();
      expect((await ask(state, ids.ana, { service: made }, { text: TEXT }, said)).status).toBe(403);
      expect(made.fetch).not.toHaveBeenCalled();
    }
  });

  it("refuses a request from an open page, where nobody is identified", async () => {
    // What Slice OS says for a request under /api/open/ (src/member-apps/front-door.ts).
    const { state, ids } = organization();
    const made = service();
    const answer = await ask(
      state,
      ids.ana,
      { service: made },
      { text: TEXT },
      { app: "notes", member: "" },
    );
    expect(answer).toEqual({
      status: 403,
      body: { error: "This app has not been allowed to use the detector." },
    });
    expect(made.fetch).not.toHaveBeenCalled();
  });

  it("refuses for a member who is no longer active, and for an app that was deleted", async () => {
    const { state, ids } = organization();
    const left = act(state, {
      type: "member.update",
      id: ids.ana,
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    expect((await ask(left, ids.ana)).status).toBe(403);
    const gone = act(state, { type: "memberapp.delete", id: "notes" }, "ana");
    expect((await ask(gone, ids.ana)).status).toBe(403);
  });

  it("says it is not connected when the service is not bound", async () => {
    const { state, ids } = organization();
    expect(await ask(state, ids.ana, { service: undefined })).toEqual({
      status: 503,
      body: { error: "Slice OS is not connected to the detector yet." },
    });
  });

  it("refuses a question that is not a text, without calling the service", async () => {
    const { state, ids } = organization();
    const bad = [
      {},
      null,
      "text",
      { text: 5 },
      { text: "" },
      { text: "x", other: 1 },
      { text: "a".repeat(LIMITS.text + 1) },
      { text: "x", marks: "yes" },
      { text: "x", passagesAtMost: 0 },
      { text: "x", passagesAtMost: LIMITS.passages + 1 },
      { text: "x", passagesAtMost: 1.5 },
    ];
    for (const body of bad) {
      const made = service();
      const answer = await ask(state, ids.ana, { service: made }, body);
      expect(answer.status, JSON.stringify(body).slice(0, 40)).toBe(400);
      expect(made.fetch).not.toHaveBeenCalled();
    }
    expect((await ask(state, ids.ana, {}, { text: "a".repeat(LIMITS.text) })).status).toBe(200);
  });

  it("passes the text and options on and gives back the service's answer", async () => {
    const { state, ids } = organization();
    const made = service();
    const answer = await ask(
      state,
      ids.ana,
      { service: made },
      { text: TEXT, marks: true, passagesAtMost: 2 },
    );
    expect(answer).toEqual({ status: 200, body: scored });
    expect(made.sent).toEqual([
      {
        url: "https://detector/score",
        method: "POST",
        body: { text: TEXT, marks: true, passages_at_most: 2 },
      },
    ]);
  });

  it("defaults to no marks and every passage", async () => {
    const { state, ids } = organization();
    const made = service();
    await ask(state, ids.ana, { service: made });
    expect(made.sent[0]!.body).toEqual({ text: TEXT, marks: false, passages_at_most: 12 });
  });

  it("passes on the service's own refusal of a text that is too short", async () => {
    const { state, ids } = organization();
    const short = { ok: false, error: "Need at least 63 words to give any result." };
    const answer = await ask(state, ids.ana, { service: service(() => Response.json(short)) });
    expect(answer).toEqual({ status: 200, body: short });
  });

  it("says the detector is starting, so the app can wait", async () => {
    const { state, ids } = organization();
    const waking = service(() =>
      Response.json({ ok: false, starting: true, error: "internal words" }, { status: 503 }),
    );
    expect(await ask(state, ids.ana, { service: waking })).toEqual({
      status: 503,
      body: { error: "The detector is starting. Try again in a few seconds.", starting: true },
    });
  });

  it("never passes on the service's own words about a failure", async () => {
    const { state, ids } = organization();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const failing of [
      () => Response.json({ ok: false, error: "Traceback SECRET" }, { status: 500 }),
      () => Response.json({ ok: false, error: "SECRET" }, { status: 503 }),
      () => new Response("SECRET upstream page", { status: 502 }),
    ]) {
      const answer = await ask(state, ids.ana, { service: service(failing) });
      expect(answer).toEqual({
        status: 502,
        body: { error: "The detector could not answer just now." },
      });
    }
    expect(JSON.stringify(logged.mock.calls)).not.toContain("SECRET");
    expect(logged).toHaveBeenCalledWith("The detector answered 500 for app notes.");
  });

  it("says a text is too long when the service says so", async () => {
    const { state, ids } = organization();
    const full = service(() => Response.json({ ok: false, error: "too long" }, { status: 413 }));
    expect(await ask(state, ids.ana, { service: full })).toEqual({
      status: 400,
      body: { error: "That text is too long for the detector." },
    });
  });

  it("says so when the service cannot be reached, or its answer cannot be read", async () => {
    const { state, ids } = organization();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = service(() => {
      throw new Error("connect failed: SECRET");
    });
    expect(await ask(state, ids.ana, { service: down })).toEqual({
      status: 502,
      body: { error: "The detector could not be reached just now." },
    });
    const garbled = service(() => new Response("not json", { status: 200 }));
    expect(await ask(state, ids.ana, { service: garbled })).toEqual({
      status: 502,
      body: { error: "The detector's answer could not be read." },
    });
  });

  it("limits how often one app may ask", async () => {
    const { state, ids } = organization();
    const made = service();
    const limit = vi.fn(async () => ({ success: false }));
    expect(await ask(state, ids.ana, { service: made, limiter: { limit } })).toEqual({
      status: 429,
      body: { error: "This app is asking the detector too often. Try again in a minute." },
    });
    expect(limit).toHaveBeenCalledWith({ key: "detector:notes" });
    expect(made.fetch).not.toHaveBeenCalled();
    const pass = { limit: vi.fn(async () => ({ success: true })) };
    expect((await ask(state, ids.ana, { limiter: pass })).status).toBe(200);
  });

  it("logs nothing of the text, whatever happens", async () => {
    const { state, ids } = organization();
    const spies = (["error", "warn", "log", "info"] as const).map((kind) =>
      vi.spyOn(console, kind).mockImplementation(() => {}),
    );
    await ask(state, ids.ana);
    await ask(state, ids.max);
    await ask(state, ids.ana, { allowed: "" });
    await ask(state, ids.ana, { service: undefined });
    await ask(state, ids.ana, {}, { text: TEXT, other: TEXT });
    await ask(state, ids.ana, { service: service(() => new Response(TEXT, { status: 500 })) });
    await ask(state, ids.ana, {
      service: service(() => {
        throw new Error(TEXT);
      }),
    });
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain("SECRETWORD");
  });
});

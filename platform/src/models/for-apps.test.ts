import { describe, expect, it, vi } from "vitest";

import { applyCommand, emptyState, enroll } from "../membership/domain";
import type { State } from "../membership/contracts";
import { DEFAULT_MODEL, LIMITS, modelForServer } from "./for-apps";

// An owner and two active members. Ana makes an app and shares it with nobody; Max cannot open it.
const meta = () => ({ id: crypto.randomUUID(), now: "2026-12-02T12:00:00Z" });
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
const allowed = (state: State) => act(state, { type: "memberapp.model", id: "notes", allow: true });
const question = {
  instructions: "Say how well the two people fit.",
  input: "Person one studies finance. Person two works in banking.",
  schema: {
    type: "object",
    properties: { percent: { type: "integer" } },
    required: ["percent"],
    additionalProperties: false,
  },
};
/** What the provider sends back for an answer of `text`. */
const provider = (text: string, status = 200) =>
  vi.fn(async () =>
    Response.json(
      {
        output: [
          { type: "reasoning" },
          { type: "message", content: [{ type: "output_text", text }] },
        ],
      },
      { status },
    ),
  );
const ask = (
  state: State,
  member: string,
  fetch = provider('{"percent":80}'),
  extra: Partial<Parameters<typeof modelForServer>[0]> = {},
  body: unknown = question,
) =>
  modelForServer(
    { loadState: async () => state, key: "test-key", fetch, ...extra },
    { app: "notes", member },
    body,
  );

describe("a member app's question for the outside model", () => {
  it("is refused, and nothing leaves Slice, until a Slice admin allows that app", async () => {
    const { state, ids } = organization();
    const fetch = provider("{}");
    expect((await ask(state, ids.ana, fetch)).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
    expect((await ask(allowed(state), ids.ana)).status).toBe(200);
  });

  it("is asked only for a member who may open the app, as Slice OS named them", async () => {
    const { state, ids } = organization();
    const open = allowed(state);
    const fetch = provider("{}");
    expect((await ask(open, ids.max, fetch)).status).toBe(403);
    expect((await ask(open, "nobody", fetch)).status).toBe(403);
    expect(
      (await modelForServer({ loadState: async () => open, key: "k", fetch }, null, question))
        .status,
    ).toBe(403);
    expect(
      (
        await modelForServer(
          { loadState: async () => open, key: "k", fetch },
          { app: "elsewhere", member: ids.ana },
          question,
        )
      ).status,
    ).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says so when Slice OS holds no key, and never asks without one", async () => {
    const { state, ids } = organization();
    const fetch = provider("{}");
    const answer = await ask(allowed(state), ids.ana, fetch, { key: undefined });
    expect(answer).toEqual({
      status: 503,
      body: { error: "Slice OS is not connected to a model yet." },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends the question with Slice OS's key and model, in the shape asked for, kept by nobody", async () => {
    const { state, ids } = organization();
    const fetch = provider('{"percent":80}');
    const answer = await ask(allowed(state), ids.ana, fetch, { model: " a-small-model " });
    expect(answer).toEqual({ status: 200, body: { output: { percent: 80 } } });
    const [address, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(address).toBe("https://api.openai.com/v1/responses");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const sent = JSON.parse(String(init.body));
    expect(sent).toMatchObject({
      model: "a-small-model",
      store: false,
      max_output_tokens: LIMITS.outputTokens,
      input: [
        { role: "system", content: question.instructions },
        { role: "user", content: question.input },
      ],
      text: { format: { type: "json_schema", strict: true, schema: question.schema } },
    });
    // With no model named in the settings, the default answers.
    const plain = provider("{}");
    await ask(allowed(state), ids.ana, plain);
    const [, second] = plain.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(second.body)).model).toBe(DEFAULT_MODEL);
  });

  it("refuses a question that is not instructions, input and a schema for an object, or is too long", async () => {
    const { state, ids } = organization();
    const open = allowed(state);
    const fetch = provider("{}");
    for (const body of [
      null,
      {},
      { ...question, schema: { type: "string" } },
      { ...question, input: "" },
      { ...question, input: "x".repeat(LIMITS.input + 1) },
      { ...question, model: "another-model" },
    ])
      expect((await ask(open, ids.ana, fetch, {}, body)).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stops an app that asks too often", async () => {
    const { state, ids } = organization();
    const fetch = provider("{}");
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    expect((await ask(allowed(state), ids.ana, fetch, { limiter })).status).toBe(429);
    expect(limiter.limit).toHaveBeenCalledWith({ key: "model:notes" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never shows an app the provider's own words when the model fails", async () => {
    const { state, ids } = organization();
    const open = allowed(state);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failed = await ask(open, ids.ana, provider("Your key sk-secret is wrong", 401));
    expect(failed).toEqual({
      status: 502,
      body: { error: "The model could not answer just now." },
    });
    const unread = await ask(open, ids.ana, provider("not json"));
    expect(unread.status).toBe(502);
    const down = await ask(
      open,
      ids.ana,
      vi.fn(async () => {
        throw new Error("network");
      }),
    );
    expect(down.status).toBe(502);
    expect(JSON.stringify([failed, unread, down])).not.toContain("sk-secret");
    quiet.mockRestore();
  });
});

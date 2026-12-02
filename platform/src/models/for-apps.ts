// The outside model, as a member app's server code may ask it (docs/models.md).
//
// An app's code cannot reach any other service: every call it makes goes to the outbound Worker
// (platform/outbound/index.js), which refuses. This is the second thing that Worker passes on,
// after Slice's history: a question for the one model Slice OS is connected to. The provider's
// key is Slice OS's own secret and never reaches an app. Three things must all hold before a
// question leaves Slice: a Slice admin has allowed this app, the member whose request the code
// is answering may open the app, and the key is set.
//
// What the code sends goes to the model's provider. That is why the say is a Slice admin's, app
// by app, and why an app is asked to send no more than the question needs.
import { z } from "zod";

import { asking } from "../history/for-apps";
import { editsApp } from "../membership/app-access";
import type { State } from "../membership/contracts";
import { effectivePermissions } from "../membership/domain";
import { appsOnly, memberAppDescriptor } from "../member-apps/registry";

/** The address an app's server code asks at. No real site: see the outbound Worker. */
export const MODEL_PATH = "/model";
/** Which model answers when Slice OS's settings name none. */
export const DEFAULT_MODEL = "gpt-6.2-astra";
/** The most one question may hold, in characters, and the most the answer may run to, in tokens. */
export const LIMITS = { instructions: 6_000, input: 60_000, schema: 8_000, outputTokens: 4_000 };
const PROVIDER = "https://api.openai.com/v1/responses";
const WAIT_MS = 60_000;

export interface ModelAnswer {
  status: number;
  body: unknown;
}

const question = z.strictObject({
  /** What the model is asked to do, in the app's own words. */
  instructions: z.string().min(1).max(LIMITS.instructions),
  /** What it is asked about. */
  input: z.string().min(1).max(LIMITS.input),
  /** The shape the answer must take, as a JSON schema for an object. */
  schema: z
    .record(z.string(), z.unknown())
    .refine((schema) => schema.type === "object", "The schema must describe an object.")
    .refine((schema) => JSON.stringify(schema).length <= LIMITS.schema, "The schema is too long."),
});

const told = (status: number, error: string): ModelAnswer => ({ status, body: { error } });

/** The words of the model's answer, from what the provider sent back, or null when it sent none. */
function answerText(sent: unknown): string | null {
  const output = (sent as { output?: unknown } | null)?.output;
  if (!Array.isArray(output)) return null;
  for (const item of output) {
    const content = (item as { type?: string; content?: unknown }).content;
    if ((item as { type?: string }).type !== "message" || !Array.isArray(content)) continue;
    for (const part of content) {
      const { type, text } = part as { type?: string; text?: unknown };
      if (type === "output_text" && typeof text === "string") return text;
    }
  }
  return null;
}

/**
 * Answers an app's server code. `said` names the app and the member whose request the code is
 * answering; it comes from Slice OS itself, never from the app. Everything is worked out again
 * here. The answer is `{ output }`, the object the model gave in the shape that was asked for.
 */
export async function modelForServer(
  deps: {
    loadState: () => Promise<State>;
    key: string | undefined;
    model?: string;
    limiter?: { limit(options: { key: string }): Promise<{ success: boolean }> };
    fetch: (input: string, init: RequestInit) => Promise<Response>;
  },
  said: unknown,
  body: unknown,
): Promise<ModelAnswer> {
  const refused = told(403, "This app has not been allowed to ask a model.");
  const who = asking(said);
  if (!who) return refused;
  const state = await deps.loadState();
  const app = appsOnly(state).find((item) => item.id === who.app && !item.deletedAt);
  const member = state.members.find((item) => item.id === who.member && item.status === "active");
  if (!app || !member || !app.modelAccess) return refused;
  const opens =
    editsApp(state, member, app.id) ||
    effectivePermissions(state, member, [memberAppDescriptor(app)]).includes(`app.${app.id}.open`);
  if (!opens) return refused;
  if (!deps.key) return told(503, "Slice OS is not connected to a model yet.");
  const asked = question.safeParse(body);
  if (!asked.success) return told(400, "Send instructions, input and a schema for an object.");
  if (deps.limiter && !(await deps.limiter.limit({ key: `model:${app.id}` })).success)
    return told(429, "This app is asking the model too often. Try again in a minute.");

  let sent: Response;
  try {
    sent = await deps.fetch(PROVIDER, {
      method: "POST",
      headers: { Authorization: `Bearer ${deps.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: deps.model?.trim() || DEFAULT_MODEL,
        // Nothing an app sends is kept by the provider for later.
        store: false,
        max_output_tokens: LIMITS.outputTokens,
        input: [
          { role: "system", content: asked.data.instructions },
          { role: "user", content: asked.data.input },
        ],
        text: {
          format: { type: "json_schema", name: "answer", strict: true, schema: asked.data.schema },
        },
      }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
  } catch {
    return told(502, "The model could not be reached just now.");
  }
  if (!sent.ok) {
    // The provider's own words can name the key or the account, so an app is never shown them.
    console.error(`The model answered ${sent.status} for app ${app.id}.`);
    return told(502, "The model could not answer just now.");
  }
  const text = answerText(await sent.json().catch(() => null));
  try {
    return { status: 200, body: { output: JSON.parse(text ?? "") as unknown } };
  } catch {
    return told(502, "The model's answer could not be read.");
  }
}

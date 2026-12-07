// The detector, as a member app's server code may ask it (docs/detector.md).
//
// An app's code cannot reach any other service: every call it makes goes to the outbound Worker
// (platform/outbound/index.js), which refuses. This is the third thing that Worker passes on,
// after Slice's history and the outside model: a text for Slice's own detector, which says how
// likely the text is to be AI-written. The detector is a separate Worker on Slice's Cloudflare
// account with no address of its own (slice-detector); Slice OS reaches it through a service
// binding, and an app never does. Three things must all hold before a text is passed on: the app
// is on the list of apps allowed to use the detector, the member whose request the code is
// answering may open the app, and the detector is connected.
//
// The text stays on Slice's account and is not kept there. Nothing here logs any of it.
import { z } from "zod";

import { asking } from "../history/for-apps";
import { editsApp } from "../membership/app-access";
import type { State } from "../membership/contracts";
import { effectivePermissions } from "../membership/domain";
import { appsOnly, memberAppDescriptor } from "../member-apps/registry";

/** The address an app's server code asks at. No real site: see the outbound Worker. */
export const DETECTOR_PATH = "/detector";
/** The most one text may hold, in characters, and the most passages of it that are scored. */
export const LIMITS = { text: 200_000, passages: 12 };
/** Where the service is asked. The host is only a name: the call goes through the binding. */
const SERVICE = "https://detector/score";
const WAIT_MS = 60_000;

export interface DetectorAnswer {
  status: number;
  body: unknown;
}

const question = z.strictObject({
  /** The text to check. */
  text: z.string().min(1).max(LIMITS.text),
  /** Whether to say which sentences read as AI-written. It costs several times the score. */
  marks: z.boolean().optional(),
  /** Score only this many passages (of up to 500 words each), from the start of the text. */
  passagesAtMost: z.number().int().min(1).max(LIMITS.passages).optional(),
});

const told = (
  status: number,
  error: string,
  more: Record<string, unknown> = {},
): DetectorAnswer => ({
  status,
  body: { error, ...more },
});

/** The app IDs in the setting DETECTOR_APPS: commas between, spaces ignored. */
export const allowedApps = (setting: string | undefined): string[] =>
  (setting ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

/**
 * Answers an app's server code. `said` names the app and the member whose request the code is
 * answering; it comes from Slice OS itself, never from the app. Everything is worked out again
 * here. The answer is the detector's own result, as docs/detector.md describes it.
 */
export async function detectorForServer(
  deps: {
    loadState: () => Promise<State>;
    /** The setting DETECTOR_APPS. */
    allowed: string | undefined;
    /** The binding to the detector's Worker. Absent where Slice OS is not connected to it. */
    service?: { fetch(request: Request): Promise<Response> };
    limiter?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  },
  said: unknown,
  body: unknown,
): Promise<DetectorAnswer> {
  const refused = told(403, "This app has not been allowed to use the detector.");
  const who = asking(said);
  if (!who) return refused;
  const state = await deps.loadState();
  const app = appsOnly(state).find((item) => item.id === who.app && !item.deletedAt);
  const member = state.members.find((item) => item.id === who.member && item.status === "active");
  if (!app || !member || !allowedApps(deps.allowed).includes(app.id)) return refused;
  const opens =
    editsApp(state, member, app.id) ||
    effectivePermissions(state, member, [memberAppDescriptor(app)]).includes(`app.${app.id}.open`);
  if (!opens) return refused;
  if (!deps.service) return told(503, "Slice OS is not connected to the detector yet.");
  const asked = question.safeParse(body);
  if (!asked.success)
    return told(
      400,
      `Send a text of at most ${LIMITS.text.toLocaleString("en-US")} characters, and optionally marks (true or false) and passagesAtMost (1 to ${LIMITS.passages}).`,
    );
  if (deps.limiter && !(await deps.limiter.limit({ key: `detector:${app.id}` })).success)
    return told(429, "This app is asking the detector too often. Try again in a minute.");

  let sent: Response;
  try {
    sent = await deps.service.fetch(
      new Request(SERVICE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: asked.data.text,
          marks: asked.data.marks ?? false,
          passages_at_most: asked.data.passagesAtMost ?? LIMITS.passages,
        }),
        signal: AbortSignal.timeout(WAIT_MS),
      }),
    );
  } catch {
    return told(502, "The detector could not be reached just now.");
  }
  if (sent.status === 413) return told(400, "That text is too long for the detector.");
  if (!sent.ok) {
    const waking = (await sent.json().catch(() => null)) as { starting?: unknown } | null;
    // Asleep or still loading: the app can say so and ask again.
    if (sent.status === 503 && waking?.starting === true)
      return told(503, "The detector is starting. Try again in a few seconds.", { starting: true });
    // The service's own words are for Slice's logs, not for an app. Only the status is logged:
    // an error's text can quote what it was given.
    console.error(`The detector answered ${sent.status} for app ${app.id}.`);
    return told(502, "The detector could not answer just now.");
  }
  try {
    return { status: 200, body: (await sent.json()) as unknown };
  } catch {
    return told(502, "The detector's answer could not be read.");
  }
}

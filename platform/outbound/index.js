// The outbound Worker for member apps (docs/member-apps.md). Every fetch() an app's server code
// makes arrives here instead of leaving Slice. An app's code can reach its own database, and
// two things more, both by asking https://slice.internal/... , which is no real site:
//
// - Slice's history (docs/history.md), read at /history/... .
// - The outside model Slice OS is connected to (docs/models.md), asked at /model, for an app a
//   Slice admin has allowed.
//
// This Worker passes each to the launcher through a private entry, with what the launcher itself
// said about the request the app is answering (which app, for which member), and the launcher
// decides what the app is told. Every other call is refused: no other service, no other app,
// nothing else of the launcher.
//
// It is bound to the launcher's dispatch namespace in platform/wrangler.jsonc and deployed on its
// own, by the maintainer. It holds no secrets: the model's key is the launcher's. Its one
// binding, OS, is the launcher's AppHistory entry (platform/worker/index.ts).
/* global Response, URL */
const HISTORY = "/history";
const MODEL = "/model";
/** The most an app's question for the model may weigh, in bytes. */
const QUESTION_AT_MOST = 200_000;
const refuse = (status, text) =>
  new Response(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
const answer = (told) =>
  Response.json(told.body, { status: told.status, headers: { "Cache-Control": "no-store" } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const internal = url.hostname === "slice.internal" && Boolean(env.OS);
    const history =
      internal && (url.pathname === HISTORY || url.pathname.startsWith(`${HISTORY}/`));
    if (internal && url.pathname === MODEL) {
      if (request.method !== "POST") return refuse(405, "Ask the model with a POST.");
      const text = await request.text();
      if (text.length > QUESTION_AT_MOST) return refuse(413, "That question is too long.");
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return refuse(400, "Send the question as JSON.");
      }
      try {
        return answer(await env.OS.model(env.asking, body));
      } catch {
        return refuse(502, "The model could not be asked just now.");
      }
    }
    if (!history) return refuse(403, "Member apps cannot call other services.");
    if (request.method !== "GET") return refuse(405, "Slice's history can only be read.");
    try {
      return answer(
        await env.OS.history(env.asking, url.pathname.slice(HISTORY.length), url.search),
      );
    } catch {
      return refuse(502, "Slice's history could not be read just now.");
    }
  },
};

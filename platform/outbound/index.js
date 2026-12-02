// The outbound Worker for member apps (docs/member-apps.md). Every fetch() an app's server code
// makes arrives here instead of leaving Slice. An app's code can reach its own database, and
// one thing more: Slice's history (docs/history.md), which it reads by asking
// https://slice.internal/history/... . That is no real site. This Worker passes the question to
// the launcher through a private entry, with what the launcher itself said about the request the
// app is answering (which app, for which member), and the launcher decides what the app is told.
// Every other call is refused: no other service, no other app, nothing else of the launcher.
//
// It is bound to the launcher's dispatch namespace in platform/wrangler.jsonc and deployed on its
// own, by the maintainer. It holds no secrets. Its one binding, OS, is the launcher's AppHistory
// entry (platform/worker/index.ts).
/* global Response, URL */
const HISTORY = "/history";
const refuse = (status, text) =>
  new Response(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const history =
      url.hostname === "slice.internal" &&
      (url.pathname === HISTORY || url.pathname.startsWith(`${HISTORY}/`));
    if (!history || !env.OS) return refuse(403, "Member apps cannot call other services.");
    if (request.method !== "GET") return refuse(405, "Slice's history can only be read.");
    try {
      const told = await env.OS.history(env.asking, url.pathname.slice(HISTORY.length), url.search);
      return Response.json(told.body, {
        status: told.status,
        headers: { "Cache-Control": "no-store" },
      });
    } catch {
      return refuse(502, "Slice's history could not be read just now.");
    }
  },
};

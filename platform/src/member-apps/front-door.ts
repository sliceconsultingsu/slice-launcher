// Answers every request to a member app's address, https://<id>.<launcher host>. Nothing an app
// publishes runs here: the launcher signs the person in, checks membership and app access on
// every request, and serves the live version's files itself, with the browser rules it chooses.
import { editsApp } from "../membership/app-access";
import type { Member, MemberApp, State, VersionRecord } from "../membership/contracts";
import { appSeesFirm, effectivePermissions, organizationView } from "../membership/domain";
import { appAddress } from "../platform/address";
import { cookie } from "../membership/session";
import { appIdentity, redeemPass, startState, STATE_COOKIE } from "./app-sessions";
import { setAsking, setOutside } from "./asking";
import type { AppFiles } from "./files";
import { hasOpenFiles, OPEN_LIMITS, openKind } from "./open";
import { safeAppPath } from "./pass-route";
import { pathPattern } from "./publish";
import { appsOnly, memberAppDescriptor, shownVersion } from "./registry";
import { seenScript } from "../usage/usage";
import { askedAt } from "../history/history";
import type { HistoryAnswer, HistoryAsk, HistoryReader } from "../history/history";
import { appReader, HISTORY_PATH, PICTURE_PATH, pictureFor, REFUSED } from "../history/for-apps";
import type { Asking } from "../history/for-apps";
import { OPEN_PAGE } from "../app-shape/page";
import { KIT, KIT_FILES, KIT_FONTS, openScreenName, screenName } from "../app-shape/rules";
import { PEOPLE_PATH, personForApp } from "../people/for-apps";
import { FILES_PATH } from "../files/rules";

export type FrontDoorDeps = {
  db: Pick<D1Database, "prepare" | "batch">;
  loadState: () => Promise<State>;
  version: (appId: string, version: number) => Promise<VersionRecord | null>;
  files: AppFiles;
  /** The launcher's own address. */
  origin: string;
  /**
   * The Worker a version's server code was uploaded as, by name, or null if there is none by
   * that name. Left out while server code is switched off.
   */
  server?: (
    script: string,
    asking: Asking,
  ) => { fetch(request: Request): Promise<Response> } | null;
  /**
   * Where a person's use of an app is counted (src/usage/usage.ts): an opening of one of its
   * pages, and a page's word that it is still in use. Neither ever fails. Left out, nothing is
   * counted and no page is changed.
   */
  usage?: {
    open(memberId: string, appId: string): Promise<void>;
    seen(memberId: string, appId: string): Promise<void>;
    /** One showing of a screen, or one thing the app counts for itself, already checked. */
    count?(memberId: string, appId: string, kind: "screen" | "event", name: string): Promise<void>;
  };
  /**
   * Answers a question about Slice's history (src/history/history.ts). Left out, an app's page
   * is told there is none for it.
   */
  history?: (ask: () => HistoryAsk, reader: HistoryReader) => Promise<HistoryAnswer>;
  /**
   * One person's picture by the name it is stored under (src/membership/photo-api.ts), for an
   * app that is told people's details. Left out, no app is shown a picture.
   */
  picture?: (key: string) => Promise<Response>;
  /**
   * One file of what every app in the shape loads from Slice OS: React, the kit and Slice's look
   * (scripts/build-kit.mjs), by name. Null when there is no such file. Left out, an app in the
   * shape has nothing to run on.
   */
  kit?: (name: string) => Promise<{ body: ArrayBuffer; type: string } | null>;
  /**
   * Answers what an app's page asks about a file a person handed to the app (docs/files.md,
   * "Open with"; src/files/for-apps.ts). `path` is what follows /__slice/files, and `opens` is
   * what the version this person is shown says it opens. Asked only for an active member who
   * may open the app, of a version that opens something. Left out while Open with is switched
   * off: no app then has such an address.
   */
  handed?: (
    request: Request,
    path: readonly string[],
    asking: { me: Member; state: State; app: MemberApp; opens: readonly string[] },
  ) => Promise<Response>;
  /**
   * Pages open to people outside Slice (docs/member-apps.md, "Pages open to people outside
   * Slice"). Left out, or with `enabled` false, no app answers anyone who is not signed in.
   */
  open?: {
    /** The one switch for all of Slice OS. */
    enabled: boolean;
    /** False once this app has had its changes, or its reads, for the minute. */
    pace(appId: string, what: "change" | "read"): Promise<boolean>;
    /** Counts one change today (recordOpenChange in ./open). */
    today(appId: string): Promise<"counted" | "full" | "failed">;
  };
};

/** Asks search engines to leave an open page out. A request, not a lock. */
const UNLISTED = { "X-Robots-Tag": "noindex, nofollow" };

/** The address, at every app, that a page reports to while it is in use, and its script. */
const SEEN_PATH = "/__slice/seen";
const SEEN_SCRIPT = seenScript(SEEN_PATH);
// Where the kit says a screen was shown, and where an app's track() says something happened.
const COUNT_PATH = "/__slice/count";
/**
 * Added to the end of a page the launcher serves, so the time a person spends in an app can be
 * counted. It is the one thing the launcher adds to an app's page: a script from the launcher's
 * own part of the address, which shows nothing and reads nothing from the page.
 */
const SEEN_TAG = new TextEncoder().encode(`\n<script src="${SEEN_PATH}.js" defer></script>\n`);

/** The largest body the launcher passes on to an app's server code. */
const MAX_API_BODY_BYTES = 1024 * 1024;

/**
 * What an app's pages may do in the browser: load, call and post only to the app's own address.
 * Inline script and style stay allowed, as on the launcher's own pages; the rule limits where a
 * page can reach, not what the app's own code does on its own page.
 *
 * No page may frame an app, with one exception: the launcher's own address, where every app is
 * shown under its bar. `frameBy` is that address for an answer to a framed request.
 */
export const appPolicy = (frameBy: string | null = null) =>
  [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    `frame-ancestors ${frameBy ?? "'none'"}`,
  ].join("; ");
export const APP_POLICY = appPolicy();

/** The launcher's own answers that set a cookie: the two steps of signing in at an app. */
const allowedCookies = new WeakSet<Response>();

/** Answers that carry the bytes of a person's file (asFile). */
const fileAnswers = new WeakSet<Response>();
/**
 * Marks an answer as the bytes of a file from Files (docs/files.md), which come with headers of
 * their own: a sandbox, a download, no sniffing. The app's policy is for the app's pages, and is
 * not put in their place, so a file a person was sent is never a page of the app.
 */
export function asFile(response: Response): Response {
  fileAnswers.add(response);
  return response;
}

/** The headers every answer from an app's address carries, whatever else it says. */
function guarded(response: Response, frameBy: string | null): Response {
  const headers = new Headers(response.headers);
  if (!fileAnswers.has(response) || !headers.has("Content-Security-Policy"))
    headers.set("Content-Security-Policy", appPolicy(frameBy));
  headers.set("X-Content-Type-Options", "nosniff");
  // The older header can only say "never", so it is left off the one answer that may be framed.
  if (frameBy === null) headers.set("X-Frame-Options", "DENY");
  else headers.delete("X-Frame-Options");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  // Nothing at an app's address sets a cookie except the launcher's own sign-in redirects.
  if (!allowedCookies.has(response)) headers.delete("Set-Cookie");
  if (!headers.has("Referrer-Policy")) headers.set("Referrer-Policy", "same-origin");
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, { status: response.status, headers });
}
const text = (status: number, body: string, headers: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...headers },
  });
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie", ...headers },
  });
function redirect(location: string, status = 302, cookies: string[] = []) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const value of cookies) headers.append("Set-Cookie", value);
  const response = new Response(null, { status, headers });
  if (cookies.length) allowedCookies.add(response);
  return response;
}

/**
 * A request's body (or an answer's), or null once it is larger than `most`. It stops reading at
 * the limit, so a body that does not say how long it is, or goes on for ever, is never held in
 * full.
 */
export async function readUpTo(
  request: Pick<Request, "headers" | "body">,
  most: number,
): Promise<ArrayBuffer | null> {
  if (Number(request.headers.get("Content-Length") ?? 0) > most) return null;
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > most) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const whole = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    whole.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return whole.buffer;
}

/** Whether the browser is opening a page (a link, the address bar), not loading something into one. */
function opening(request: Request): boolean {
  if (request.method !== "GET") return false;
  const mode = request.headers.get("Sec-Fetch-Mode");
  if (mode)
    return (
      mode === "navigate" && (request.headers.get("Sec-Fetch-Dest") ?? "document") === "document"
    );
  return (request.headers.get("Accept") ?? "").includes("text/html");
}

/**
 * Whether the browser is loading a page into a frame on a page of this site. Browsers set these
 * headers themselves; a page cannot change them. Only the launcher's own pages are ever shown the
 * result (see appPolicy): another app's page that frames this one is refused by the browser.
 */
function framed(request: Request): boolean {
  const site = request.headers.get("Sec-Fetch-Site");
  return (
    request.method === "GET" &&
    request.headers.get("Sec-Fetch-Mode") === "navigate" &&
    request.headers.get("Sec-Fetch-Dest") === "iframe" &&
    (site === "same-site" || site === "same-origin")
  );
}

export function createFrontDoor(deps: FrontDoorDeps) {
  // Version records never change once saved, so they can be remembered between requests.
  const records = new Map<string, VersionRecord>();
  const record = async (appId: string, version: number) => {
    const key = `${appId}:${version}`;
    const known = records.get(key);
    if (known) return known;
    const loaded = await deps.version(appId, version);
    if (loaded) {
      if (records.size >= 500) records.clear();
      records.set(key, loaded);
    }
    return loaded;
  };

  /**
   * React, the kit and Slice's look, for an app in the shape. They are the launcher's own files,
   * answered at the app's address so the app loads nothing from anywhere else.
   */
  async function kitFile(request: Request, pathname: string): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD")
      return text(405, "Method not allowed", { Allow: "GET, HEAD" });
    const name = pathname.slice(KIT.length + 1);
    const file = ([...KIT_FILES, ...KIT_FONTS] as readonly string[]).includes(name)
      ? ((await deps.kit?.(name)) ?? null)
      : null;
    if (!file) return text(404, "Not found");
    return new Response(request.method === "HEAD" ? null : file.body, {
      status: 200,
      headers: {
        "Content-Type": file.type,
        "Content-Length": String(file.body.byteLength),
        // Within a shape's number the kit only gains things, so a copy a few minutes old is fine.
        "Cache-Control": "private, max-age=300",
      },
    });
  }

  /**
   * One of a version's pages or files. `member` is the person it is opened by, whose use of the
   * app is counted; null for someone who is not identified, who is answered only at an open
   * page, and otherwise not here at all (null).
   *
   * An open page is one under /open/ in a version that has a public side. It is served the same
   * way to everyone, a member trying it included: as published, with nothing added and nobody's
   * use counted, so what a member tried is what an outsider gets.
   */
  async function page(
    request: Request,
    appId: string,
    shown: number,
    member: string | null,
  ): Promise<Response | null> {
    const url = new URL(request.url);
    const inFrame = framed(request);
    // Only what the live version's saved record lists is served, from that publish's own files.
    const live = await record(appId, shown);
    // While open pages are off for all of Slice OS, an address under /open/ is like any other.
    const open =
      deps.open?.enabled === true &&
      openKind(url.pathname) === "page" &&
      Boolean(live && hasOpenFiles(live.files));
    if (!open && member === null) return null;
    if (request.method !== "GET" && request.method !== "HEAD")
      return text(405, "Method not allowed", { Allow: "GET, HEAD" });
    let path: string;
    try {
      path = decodeURIComponent(url.pathname).slice(1);
    } catch {
      return text(404, "Not found");
    }
    if (path === "" || path.endsWith("/") || (open && path === "open"))
      path += path === "open" ? "/index.html" : "index.html";
    if (!pathPattern.test(path)) return text(404, "Not found");
    let listed = live?.files.find((file) => file.path === path);
    // An app in the shape has a screen at each screen's own address: "/tasks" is the page, with
    // the screen from screens/tasks.tsx shown on it. Only an address that is a screen is one,
    // and only when it is opened as a page: on its own, or in the frame under the app's bar,
    // where a reload has to find the screen the person was on.
    if (!open && !listed && live?.shape && (opening(request) || inFrame)) {
      const name = url.pathname.replace(/^\/|\/$/g, "");
      if (live.files.some((file) => screenName(file.path) === name)) {
        path = "index.html";
        listed = live.files.find((file) => file.path === path);
      }
    }
    // Its open screens have addresses the same way: "/open/form" is the open page, with the
    // screen from open/form.tsx shown on it.
    if (open && !listed && live?.shape && (opening(request) || inFrame)) {
      const name = /^\/open\/([^/]+)\/?$/.exec(url.pathname)?.[1];
      if (name && live.files.some((file) => openScreenName(file.path) === name)) {
        path = OPEN_PAGE;
        listed = live.files.find((file) => file.path === path);
      }
    }
    const stored = live && listed ? await deps.files.get(appId, live.store, path) : null;
    if (!listed || !stored) return text(404, "Not found");
    // A page the person opened is one use of the app, and is given the script that counts their
    // time in it: in the frame under the app's bar, where apps are opened, or at its own address.
    const counted =
      !open &&
      member !== null &&
      deps.usage !== undefined &&
      listed.type.startsWith("text/html") &&
      (opening(request) || inFrame);
    let body: ArrayBuffer = stored.body;
    if (counted) {
      const whole = new Uint8Array(stored.body.byteLength + SEEN_TAG.byteLength);
      whole.set(new Uint8Array(stored.body), 0);
      whole.set(SEEN_TAG, stored.body.byteLength);
      body = whole.buffer;
      await deps.usage?.open(member, appId);
    }
    return new Response(request.method === "HEAD" ? null : body, {
      status: 200,
      headers: {
        "Content-Type": listed.type,
        "Content-Length": String(body.byteLength),
        "Cache-Control": "private, no-cache",
        ...(open ? UNLISTED : {}),
      },
    });
  }

  /**
   * Passes a request under /api/open/ to the version's own Worker as nobody's, whoever sent it
   * (docs/member-apps.md, "Pages open to people outside Slice"). The code is told nothing about
   * the visitor, and that no member is asking, so it can reach none of Slice's history, the
   * outside model and the detector while it answers. The limits are the app's, not the visitor's:
   * a room of people on one network would otherwise share one visitor's allowance.
   */
  async function outside(
    request: Request,
    appId: string,
    shown: number,
    limits: NonNullable<FrontDoorDeps["open"]>,
  ): Promise<Response> {
    const say = (status: number, error: string) => json(status, { error }, UNLISTED);
    const version = await record(appId, shown);
    if (!version?.server) return say(404, "This app has no server code.");
    const worker = deps.server?.(version.server.script, { app: appId, member: "" }) ?? null;
    if (!worker) return say(503, "This app's server code is switched off.");
    const change = request.method !== "GET" && request.method !== "HEAD";
    let body: ArrayBuffer | undefined;
    if (change) {
      const read = await readUpTo(request, OPEN_LIMITS.bodyBytes);
      if (read === null) return say(413, "That is too much to send in one request.");
      body = read;
    }
    if (!(await limits.pace(appId, change ? "change" : "read")))
      return say(
        429,
        change
          ? "This page is taking too many answers just now. Try again in a minute."
          : "This page is busy. Try again in a minute.",
      );
    if (change) {
      // Counted only once the minute has let it through, so a burst does not use up the day.
      const counted = await limits.today(appId);
      if (counted === "full") return say(429, "This page has taken all it can for today.");
      if (counted === "failed") return say(503, "This page cannot take answers just now.");
    }
    try {
      const answered = await worker.fetch(
        new Request(request.url, {
          method: request.method,
          headers: setOutside(request.headers),
          body,
          redirect: "manual",
        }),
      );
      const headers = new Headers(answered.headers);
      headers.set("X-Robots-Tag", UNLISTED["X-Robots-Tag"]);
      return new Response(answered.body, { status: answered.status, headers });
    } catch {
      // What went wrong inside the app's code is the app's; it is not passed on.
      return say(502, "This app's server code failed.");
    }
  }

  async function answer(request: Request, appId: string): Promise<Response> {
    const url = new URL(request.url);
    const own = appAddress(deps.origin, appId);
    const reading = request.method === "GET" || request.method === "HEAD";

    // Another app's page, or another site's, may link here. It may not load, call or frame
    // anything here: every app shares the launcher's site, so the browser would send this
    // person's session along.
    // The one exception is the launcher's page for the app, which shows it in a frame under its bar.
    const inFrame = framed(request);
    const site = request.headers.get("Sec-Fetch-Site");
    if (site && site !== "same-origin" && site !== "none" && !opening(request) && !inFrame)
      return text(403, "Forbidden");
    // A change is accepted only from the app's own pages.
    if (!reading && request.headers.get("Origin") !== own) return text(403, "Forbidden");

    if (url.pathname === "/__slice/session") {
      if (request.method !== "GET") return text(405, "Method not allowed", { Allow: "GET" });
      const next = safeAppPath(url.searchParams.get("next"));
      const setCookie = await redeemPass(
        deps.db,
        appId,
        url.searchParams.get("pass") ?? "",
        request,
      );
      // The state has done its job.
      if (setCookie) return redirect(next, 303, [setCookie, cookie(STATE_COOKIE, "", 0)]);
      // A pass that does not work here: carry on only if this browser is already signed in at
      // the app (a second tab), otherwise explain on the app's page in the launcher.
      return (await appIdentity(deps.db, appId, request))
        ? redirect(next, 303)
        : redirect(`${deps.origin}/about/${appId}`);
    }

    // Who is signed in comes first, so a browser that is not signed in learns nothing, not even
    // whether this app exists.
    const identity = await appIdentity(deps.db, appId, request);

    // The one place a request is answered without knowing who sent it: an open address of an
    // app a Slice admin has opened to people outside Slice, while that app is live. Anything
    // else falls through to the checks below, unchanged, so an app nobody opened tells a browser
    // that is not signed in exactly what it always did.
    const limits = deps.open?.enabled ? deps.open : null;
    const kind = limits ? openKind(url.pathname) : null;
    const early = kind ? await deps.loadState() : null;
    const opened = early ? appsOnly(early).find((item) => item.id === appId) : undefined;
    if (limits && kind && early && opened?.openPages && opened.live !== null) {
      // A preview is still only for the people who run the app, signed in at it.
      const known = identity && early.members.find((item) => item.subject === identity.subject);
      const runs =
        known && known.email === identity.email && known.status === "active"
          ? editsApp(early, known, appId)
          : false;
      const shown = shownVersion(opened, runs) ?? opened.live;
      if (kind === "kit") return kitFile(request, url.pathname);
      if (kind === "api") return outside(request, appId, shown, limits);
      const answered = await page(request, appId, shown, null);
      if (answered) return answered;
    }

    if (!identity) {
      if (!opening(request) && !inFrame) return json(401, { error: "Sign in to Slice." });
      // Start signing in: a state only this browser holds, which the launcher's pass must match.
      const { state, setCookie } = startState();
      const next = encodeURIComponent(url.pathname + url.search);
      return redirect(`${deps.origin}/api/app-pass?app=${appId}&next=${next}&state=${state}`, 302, [
        setCookie,
      ]);
    }

    // Current membership and app access, on every request.
    const state = early ?? (await deps.loadState());
    // A skill has an ID from the same pool but no address: it is answered like no app at all.
    const app = appsOnly(state).find((item) => item.id === appId);
    if (!app) return text(404, "Not found");
    const member = state.members.find((item) => item.subject === identity.subject);
    if (!member || member.email !== identity.email || member.status !== "active")
      return opening(request)
        ? redirect(`${deps.origin}/account`)
        : json(403, { error: "An active Slice membership is required." });
    const permissions = effectivePermissions(state, member, [memberAppDescriptor(app)]);
    // The app's owners and editors are shown its preview when there is one; everyone else gets
    // what is live. Worked out on every request, like everything else here.
    const runs = editsApp(state, member, appId);
    const shown = shownVersion(app, runs);
    if (shown === null || !permissions.includes(`app.${appId}.open`))
      return opening(request)
        ? redirect(`${deps.origin}/about/${appId}`)
        : json(403, { error: "You do not have access to this app." });

    // A frame is for showing a page. What the launcher answers for a page's own code is never
    // loaded into one, whoever asks.
    if (inFrame && url.pathname.startsWith("/__slice/")) return text(403, "Forbidden");
    if (url.pathname === "/__slice/me") {
      const prefix = `app.${appId}.`;
      return json(200, {
        id: member.id,
        name: member.name,
        manager: runs,
        preview: shown !== app.live,
        // What the frame every app is shown in needs: which app this is, and where on Slice OS
        // its page and settings are.
        app: { id: appId, name: app.name },
        slice: deps.origin,
        powers: permissions
          .filter((p) => p.startsWith(prefix) && p !== `${prefix}open`)
          .map((p) => p.slice(prefix.length)),
      });
    }
    // Who holds which position and who is on which team, as this person is already shown them
    // on their own account, and the whole firm only when the people who run this app are shown
    // it too. An app is told names, never an email, a phone number or a picture.
    if (url.pathname === "/__slice/organization") {
      if (!reading) return text(405, "Method not allowed", { Allow: "GET, HEAD" });
      return json(200, organizationView(state, member, appId));
    }
    // Slice's history: past members, offices, clients and teams. Like the organization above,
    // a page is told it only when the person using the app and everyone who runs the app are
    // shown the member directory. It is by name only, unless a Slice admin has said this app is
    // told people's details; even then a page is told only what people offered, never the rest
    // (src/history/for-apps.ts).
    if (url.pathname === HISTORY_PATH || url.pathname.startsWith(`${HISTORY_PATH}/`)) {
      if (!reading) return text(405, "Method not allowed", { Allow: "GET, HEAD" });
      if (!deps.history || !appSeesFirm(state, member, appId)) return json(403, { error: REFUSED });
      const told = await deps.history(
        () => askedAt(url.pathname.slice(HISTORY_PATH.length), url.searchParams),
        appReader(state, app, "page"),
      );
      return json(told.status, told.body);
    }
    // One person's profile, as a member is shown it on the person's page on Slice OS, so an app
    // shows it and keeps no copy. Under the same rule as the organization above, one person at
    // a time, and never a phone number or an email address (src/people/for-apps.ts). Someone
    // the page is not told about is answered exactly like nobody.
    if (url.pathname.startsWith(`${PEOPLE_PATH}/`)) {
      if (!reading) return text(405, "Method not allowed", { Allow: "GET, HEAD" });
      const person = personForApp(state, member, app, url.pathname.slice(PEOPLE_PATH.length + 1));
      return person ? json(200, person) : json(404, { error: "This profile is not available." });
    }
    // A member's Slice OS picture, for an app that is told people's details and under the same
    // rule as the history. It is asked for by the member's ID, so the app never learns the name
    // the picture is stored under, and it is not kept long: a person can change or remove it.
    if (url.pathname.startsWith(`${PICTURE_PATH}/`)) {
      if (!reading) return text(405, "Method not allowed", { Allow: "GET, HEAD" });
      const key = appSeesFirm(state, member, appId)
        ? pictureFor(state, app, url.pathname.slice(PICTURE_PATH.length + 1))
        : null;
      const found = key && deps.picture ? await deps.picture(key) : null;
      if (!found?.ok) return text(404, "Not found");
      const headers = new Headers(found.headers);
      headers.set("Cache-Control", "private, max-age=3600");
      return new Response(request.method === "HEAD" ? null : found.body, { status: 200, headers });
    }
    // A page saying it is still in use, and the script that says so. Both are for someone who
    // may open the app, which is everyone who reaches this point.
    if (url.pathname === SEEN_PATH) {
      if (request.method !== "POST") return text(405, "Method not allowed", { Allow: "POST" });
      await deps.usage?.seen(member.id, appId);
      return new Response(null, { status: 204 });
    }
    // What is counted inside the app: a screen it has, or a name its app.json lists. Anything
    // else is refused in words, so a mistyped name is found in the preview and nothing is kept
    // under a name the app never gave.
    if (url.pathname === COUNT_PATH) {
      if (request.method !== "POST") return text(405, "Method not allowed", { Allow: "POST" });
      const screen = url.searchParams.get("screen");
      const event = url.searchParams.get("event");
      const version = await record(appId, shown);
      const kind =
        screen !== null &&
        version?.shape &&
        version.files.some((file) => screenName(file.path) === screen)
          ? "screen"
          : event !== null && version?.events?.some((item) => item.name === event)
            ? "event"
            : null;
      if (kind === null)
        return json(400, {
          error:
            event !== null
              ? `This app counts nothing named "${event.slice(0, 40)}". List it in app.json under "events", as { "name", "label" }.`
              : "Say which screen was shown, or what happened.",
        });
      await deps.usage?.count?.(member.id, appId, kind, (kind === "screen" ? screen : event)!);
      return new Response(null, { status: 204 });
    }
    if (url.pathname === `${SEEN_PATH}.js`) {
      if (!reading) return text(405, "Method not allowed", { Allow: "GET, HEAD" });
      return new Response(request.method === "HEAD" ? null : SEEN_SCRIPT, {
        status: 200,
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "private, max-age=3600",
        },
      });
    }
    if (url.pathname.startsWith(`${KIT}/`)) return kitFile(request, url.pathname);
    // A file this person handed to this app from Files, for the app's own page to read and
    // save. There is such an address only while Open with is on, and only at a version that
    // says it opens something; which file, and whether the person handed it over, is decided
    // where the request is passed on to.
    if (url.pathname === FILES_PATH || url.pathname.startsWith(`${FILES_PATH}/`)) {
      const opens = deps.handed ? ((await record(appId, shown))?.opens ?? []) : [];
      if (!deps.handed || !opens.length) return text(404, "Not found");
      return deps.handed(
        request,
        url.pathname.slice(FILES_PATH.length).split("/").filter(Boolean),
        { me: member, state, app, opens },
      );
    }
    // Everything else under /__slice/ is the launcher's. An app's tools are answered there
    // (/__slice/tools/<name>), so a page can never call one: only the launcher does, for an AI.
    if (url.pathname.startsWith("/__slice/")) return text(404, "Not found");
    // What a member sends to an address under /api/open/ is passed on as an outsider's would be,
    // so what they tried before a Slice admin opened the app is what an outsider will get.
    if (limits && openKind(url.pathname) === "api") return outside(request, appId, shown, limits);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      // The live version's own Worker, if that version was published with server code.
      const version = await record(appId, shown);
      if (!version?.server) return json(404, { error: "This app has no server code." });
      const worker =
        deps.server?.(version.server.script, { app: appId, member: member.id }) ?? null;
      if (!worker) return json(503, { error: "This app's server code is switched off." });
      // What the app's code is told comes from the launcher, never from the browser: no cookie,
      // no credentials, and none of the identity headers as the browser sent them.
      const headers = setAsking(new Headers(request.headers), appId, member, runs, permissions);
      let body: ArrayBuffer | undefined;
      if (!reading) {
        const read = await readUpTo(request, MAX_API_BODY_BYTES);
        if (read === null) return json(413, { error: "That is too much to send in one request." });
        body = read;
      }
      try {
        const answered = await worker.fetch(
          new Request(request.url, { method: request.method, headers, body, redirect: "manual" }),
        );
        return new Response(answered.body, { status: answered.status, headers: answered.headers });
      } catch {
        // What went wrong inside the app's code is the app's; it is not passed on.
        return json(502, { error: "This app's server code failed." });
      }
    }

    return (await page(request, appId, shown, member.id)) ?? text(404, "Not found");
  }

  return async (request: Request, appId: string): Promise<Response> =>
    guarded(await answer(request, appId), framed(request) ? deps.origin : null);
}

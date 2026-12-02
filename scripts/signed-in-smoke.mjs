import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import console from "node:console";

// Signed-in checks for the built Worker. The browser tests run a hand-built server, so this is the
// only check that sends a real session cookie through the compiled routes and a real local D1.
// Everything here is synthetic: the people, the sessions and the database are made for one run.

const COOKIE = "__Host-slice_session";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
/** Same shape as the app's session token: 32 random bytes, base64url, 43 characters. */
const token = () => randomBytes(32).toString("base64url");

function member(id, email, fields) {
  return {
    id,
    subject: `google|smoke-${id}`,
    email,
    name: `Smoke ${id}`,
    title: "",
    status: "pending",
    levelId: null,
    allow: [],
    deny: [],
    owner: false,
    joinedAt: "2026-01-01T00:00:00.000Z",
    ...fields,
  };
}

/**
 * Seed rows for a migrated, otherwise empty membership database, plus the session tokens that
 * belong to them. The database stores only each token's hash, exactly as sign-in does.
 */
export function signedInFixture(now = new Date()) {
  const hour = 3600_000;
  const at = (offsetMs) => new Date(now.getTime() + offsetMs).toISOString();
  const owner = member("owner", "owner@smoke.example", {
    status: "active",
    levelId: "member",
    owner: true,
  });
  const pending = member("pending", "pending@smoke.example", {});
  const newcomer = { subject: "google|smoke-newcomer", email: "newcomer@smoke.example" };
  const sessions = {
    owner: token(),
    // The same person signed in on two more devices.
    ownerPhone: token(),
    ownerTablet: token(),
    pending: token(),
    newcomer: token(),
    expired: token(),
  };
  const rows = [
    // Last seen two hours ago, so the first request also records a new "last seen" time.
    [sessions.owner, owner, at(-2 * hour), at(24 * hour)],
    [sessions.ownerPhone, owner, at(-60_000), at(24 * hour)],
    [sessions.ownerTablet, owner, at(-60_000), at(24 * hour)],
    [sessions.pending, pending, at(-60_000), at(24 * hour)],
    [sessions.newcomer, newcomer, at(-60_000), at(24 * hour)],
    [sessions.expired, owner, at(-48 * hour), at(-hour)],
  ];
  const sql = [
    ...[owner, pending].map(
      (m) =>
        `INSERT INTO members(id, email, subject, document) VALUES (${quote(m.id)}, ${quote(m.email)}, ${quote(m.subject)}, ${quote(JSON.stringify(m))});`,
    ),
    `UPDATE organization SET revision = 2, owner_email = ${quote(owner.email)}, owner_claimed = 1 WHERE id = 'slice';`,
    ...rows.map(
      ([value, who, seen, expires]) =>
        `INSERT INTO sessions (hash, subject, email, email_managed, created_at, expires_at, last_seen_at, user_agent) VALUES (${quote(sha256(value))}, ${quote(who.subject)}, ${quote(who.email)}, 1, ${quote(seen)}, ${quote(expires)}, ${quote(seen)}, 'smoke');`,
    ),
  ].join("\n");
  return { sql: sql + "\n", sessions, emails: { owner: owner.email, newcomer: newcomer.email } };
}

/**
 * Signed-in behaviour of a running launcher seeded with `signedInFixture`: an active member
 * reaches their data and an app, a pending member and an expired or unknown session do not, a new
 * person can join as pending, and signing out ends the session on the server.
 */
export async function checkSignedIn(baseUrl, { sessions, emails }) {
  const origin = new URL(baseUrl).origin;
  const call = async (path, session, init = {}) =>
    fetch(new URL(path, baseUrl), {
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
      ...init,
      headers: { ...(session ? { Cookie: `${COOKIE}=${session}` } : {}), ...init.headers },
    });
  const status = async (path, session, init) => {
    const response = await call(path, session, init);
    await response.body?.cancel();
    return response.status;
  };
  const post = (body, headers) => ({
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

  // An active member reaches their own record, the app API and the app page.
  const mine = await call("/api/membership", sessions.owner);
  assert.equal(mine.status, 200, "A signed-in member must reach their membership");
  assert.match(mine.headers.get("cache-control") ?? "", /no-store/);
  const view = await mine.json();
  assert.equal(view.me.email, emails.owner);
  assert.ok(view.permissions.includes("app.example.open"), "An owner holds every permission");
  const records = await call("/api/apps/example/records", sessions.owner);
  assert.equal(records.status, 200, "A permitted member must reach the app API");
  assert.match(records.headers.get("cache-control") ?? "", /no-store/);
  await records.body?.cancel();
  const page = await call("/apps/example", sessions.owner);
  assert.equal(page.status, 200, "A permitted member must reach the app page");
  assert.match(page.headers.get("content-type") ?? "", /text\/html/);
  // Every built-in app is shown under the one bar that leads back to the launcher and holds
  // Share and Details. An app does nothing to get it, so losing it here loses it for all of them.
  const html = await page.text();
  assert.match(
    html,
    /<header class="build-bar app-bar">/,
    "A built-in app's page must be shown under the app bar",
  );
  // The browser tab shows the Slice icon: the page names it, and the address a browser asks for
  // by itself answers with a picture.
  assert.match(
    html,
    /<link[^>]*rel="icon"[^>]*href="\/favicon\.ico"/,
    "A page must name its tab icon",
  );
  const icon = await call("/favicon.ico");
  assert.equal(icon.status, 200, "The tab icon must be served");
  assert.match(
    icon.headers.get("content-type") ?? "",
    /^image\//,
    "The tab icon must be a picture",
  );
  await icon.body?.cancel();
  assert.ok(
    view.apps?.some((app) => app.id === "example" && app.canOpen && app.canManage),
    "An owner must be told they can open and manage every app",
  );
  // Each app has one page for its guide and settings; old guide links lead there.
  const about = await call("/about/example", sessions.owner);
  assert.equal(about.status, 200, "An app's own page must load");
  assert.match(about.headers.get("content-type") ?? "", /text\/html/);
  await about.body?.cancel();
  const oldGuide = await call("/guides/example", sessions.owner);
  await oldGuide.body?.cancel();
  assert.ok(
    [301, 302, 303, 307, 308].includes(oldGuide.status) &&
      new URL(oldGuide.headers.get("location") ?? "", baseUrl).pathname === "/about/example",
    "An old guide link must lead to the app's page",
  );

  // A pending member is signed in but holds nothing.
  const waiting = await call("/api/membership", sessions.pending);
  assert.equal(waiting.status, 200);
  const waitingView = await waiting.json();
  assert.equal(waitingView.me.status, "pending");
  assert.deepEqual(waitingView.permissions, []);
  assert.deepEqual(waitingView.members, [], "A pending member must not see the directory");
  assert.ok(
    waitingView.apps?.every((app) => !app.canOpen && !app.canManage),
    "A pending member must not be shown any app",
  );
  assert.equal(
    await status("/api/apps/example/records", sessions.pending),
    403,
    "A pending member must not reach the app API",
  );
  const refused = await call("/apps/example", sessions.pending);
  await refused.body?.cancel();
  assert.ok(
    [302, 303, 307, 308].includes(refused.status) &&
      new URL(refused.headers.get("location") ?? "", baseUrl).pathname === "/account",
    "A pending member must be sent to their account, not the app page",
  );

  // Expired, unknown and missing sessions are all signed out.
  for (const [name, session] of [
    ["expired", sessions.expired],
    ["unknown", token()],
    ["missing", undefined],
  ])
    assert.equal(
      await status("/api/membership", session),
      401,
      `A request with ${name === "missing" ? "no" : "an " + name} session must be refused`,
    );

  // A new person joins as pending. Writes must come from the app's own origin.
  const before = await call("/api/membership", sessions.newcomer);
  assert.deepEqual(await before.json(), { needsEnrollment: true });
  const join = { command: { type: "join" } };
  assert.equal(
    await status("/api/membership", sessions.newcomer, post(join)),
    403,
    "A write without the app's origin must be refused",
  );
  assert.equal(
    await status(
      "/api/membership",
      sessions.newcomer,
      post(join, { Origin: "https://example.com" }),
    ),
    403,
    "A write from another site must be refused",
  );
  const joined = await call("/api/membership", sessions.newcomer, post(join, { Origin: origin }));
  assert.equal(joined.status, 200, "A new person must be able to join");
  const joinedView = await joined.json();
  assert.equal(joinedView.me.email, emails.newcomer);
  assert.equal(joinedView.me.status, "pending", "A new person waits for approval");
  const listing = await (await call("/api/membership", sessions.owner)).text();
  assert.ok(
    !listing.includes('"subject"') && !listing.includes("google|smoke"),
    "The member list must not send sign-in account IDs to the browser",
  );
  const directory = JSON.parse(listing);
  assert.ok(
    directory.members.some((m) => m.email === emails.newcomer && m.status === "pending"),
    "The stored membership must include the new pending person",
  );

  // One person cannot make changes without limit. Saving the same profile again writes nothing,
  // so this exercises only the per-person allowance (30 a minute; a new minute may start midway).
  const profile = { type: "profile.update", name: "Smoke Newcomer", title: "" };
  const burst = [];
  for (let i = 0; i < 62 && !burst.includes(429); i++) {
    const { revision } = await (await call("/api/membership", sessions.newcomer)).json();
    burst.push(
      await status(
        "/api/membership",
        sessions.newcomer,
        post({ revision, command: profile }, { Origin: origin }),
      ),
    );
  }
  assert.equal(burst[0], 200, "A person must be able to save their profile");
  assert.ok(burst.includes(429), "A burst of changes from one person must be refused");
  assert.ok(
    burst.slice(0, -1).every((code) => code === 200),
    "Changes before the limit must succeed",
  );
  assert.equal(
    await status("/api/membership", sessions.owner),
    200,
    "One person's limit must not affect anyone else",
  );

  // Signing out ends the session on the server, and another site cannot do it for you.
  assert.equal(
    await status("/api/auth/logout", sessions.owner, {
      method: "POST",
      headers: { Origin: "https://example.com" },
    }),
    403,
    "Another site must not be able to sign a member out",
  );
  assert.equal(await status("/api/membership", sessions.owner), 200);
  const out = await call("/api/auth/logout", sessions.owner, {
    method: "POST",
    headers: { Origin: origin },
  });
  await out.body?.cancel();
  assert.equal(out.status, 303, "Signing out must redirect to the account page");
  assert.match(out.headers.get("set-cookie") ?? "", new RegExp(`^${COOKIE}=; Max-Age=0;`));
  assert.equal(
    await status("/api/membership", sessions.owner),
    401,
    "A signed-out session must stop working on the server",
  );
  // That ended one browser's session only. "Sign out everywhere" ends the rest.
  assert.equal(
    await status("/api/membership", sessions.ownerPhone),
    200,
    "Signing out on one device must leave the person's other devices signed in",
  );
  const everywhere = await call("/api/auth/logout", sessions.ownerPhone, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
    body: "everywhere=1",
  });
  await everywhere.body?.cancel();
  assert.equal(everywhere.status, 303);
  for (const session of [sessions.ownerPhone, sessions.ownerTablet])
    assert.equal(
      await status("/api/membership", session),
      401,
      "Signing out everywhere must end every session of that person",
    );
  assert.equal(
    await status("/api/membership", sessions.pending),
    200,
    "Signing out everywhere must not end anyone else's session",
  );
  console.log(
    "Signed-in checks passed: member access, pending and expired refusal, joining, write limit, sign-out, sign-out everywhere.",
  );
}

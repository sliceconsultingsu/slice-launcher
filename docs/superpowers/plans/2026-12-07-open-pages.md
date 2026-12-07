# Open Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Slice admin can let one member app answer people outside Slice at its addresses under `/open/` and `/api/open/`, and at no other address.

**Architecture:** The code that answers every app address (`platform/src/member-apps/front-door.ts`) decides, before it asks who is signed in, whether an address is an open one. For an app a Slice admin has allowed, it answers without an identity; otherwise it falls through to today's code. The allowance is a field on the app, set by a command only a Slice admin may send, copied from the Outside model allowance. The app format gains open screens with a page and an entry of their own.

**Tech Stack:** TypeScript, Cloudflare Workers (D1, rate limit bindings, Workers for Platforms), zod, React, vitest. Node and pnpm as `package.json` states.

**Spec:** [docs/superpowers/specs/2026-12-07-open-pages-design.md](../specs/2026-12-07-open-pages-design.md). Read it first. Where this plan and the spec differ, the spec is right.

## Global Constraints

- **Two pull requests.** Part 1 (tasks 1 to 7) on branch `feat/open-pages-door`, cut from `docs/open-pages-design` so the spec and this plan travel with it. Part 2 (tasks 8 to 13) on `feat/open-pages-shape`, cut from Part 1's branch. Neither is merged without Ivan's go-ahead: each merge releases Slice OS.
- **Every other app, and every other address, behaves exactly as today.** The existing tests in `front-door.test.ts` pass unchanged. Any edit to an existing assertion is a defect in the change, not in the test.
- **Open addresses:** exactly `/open`, anything starting `/open/`, anything starting `/api/open/`, and anything starting `/__slice/kit/1/`. Compared against `new URL(request.url).pathname` as it is, case and all. `/openx`, `/api/open` (no slash) and `/API/open/x` are not open.
- **Limits, in one object** `OPEN_LIMITS` in `platform/src/member-apps/open.ts`: `bodyBytes: 64 * 1024`, `changesAMinute: 120`, `readsAMinute: 600`, `changesADay: 5000`.
- **Header to server code:** `X-Slice-Outside: true`, with `Content-Type`, `Accept` and `Accept-Language` copied from the browser's request and nothing else.
- **Global switch:** `OPEN_PAGES_ENABLED`, on only when exactly `"true"`. It ships as `"false"`.
- **Field and command:** `openPages?: { by: string; at: string } | null` on the app; `{ type: "memberapp.open", id, allow: boolean }`.
- **Exact copy.** Foot line: `A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here.` Activity: `Changed whether ${what} has pages open to people outside Slice`. Refusals: `Only a Slice admin can open an app's pages to people outside Slice.` (403) and `A skill has no pages to open.` (400).
- **No AI can switch it.** Add no tool, and no case in an existing tool, that sends `memberapp.open`.
- **Repository rules** (`AGENTS.md`): plain business words in comments, messages and docs; commits under the maintainer's own name as the checkout is already set up, with no co-author or tool credit lines; made-up people and records in tests; no suppressed checks.
- **Tests first.** Each task writes its tests, watches them fail, then writes the code.

## Review Focus

Each line has its test in the task named.

1. **A browser carrying a session for another app, or one that has ended,** opens an allowed app's open page. It gets the page as an outsider, not a redirect to sign in. (Task 5)
2. **An address that looks open but climbs out:** `/open/..%2Findex.html`, `/open/%2e%2e/js/app.js`, `/openx/a`. An outsider is never served a member file. (Task 5)
3. **The allowance is taken back, the app goes offline, or it is deleted while a visitor has the page open.** Their next request, page or `/api/open/`, is refused as if no admin had allowed the app. (Tasks 5 and 6)
4. **A change with no `Origin`, or another site's,** as a script outside a browser sends it. It is refused with 403 and the app's code never runs. A body that does not say how long it is stops being read once it passes 64 KB. (Task 6)
5. **The daily count cannot be read or written** (the migration is not applied, or the database fails). A change is refused with 503 and reads are still answered. With no rate limit binding, the minute limits are skipped and the daily limit still holds. (Tasks 3 and 6)

---

## Part 1: the door, the allowance and the limits

### Task 1: The allowance

**Files:**

- Modify: `platform/src/membership/contracts.ts` (beside `modelAccess`, about line 288, and beside the `memberapp.model` command, about line 863)
- Modify: `platform/src/membership/domain.ts` (beside the `memberapp.model` branch, about line 532)
- Modify: `platform/src/membership/overview.tsx` (beside `"memberapp.model"`, about line 47)
- Test: `platform/src/member-apps/registry.test.ts` (beside `describe("a Slice admin's say on whether an app may ask the outside model"`, about line 807)

**Interfaces:**

- Produces: `openPages?: { by: string; at: string } | null` on the app record; command `{ type: "memberapp.open", id: string, allow: boolean }`.

- [ ] **Step 1: Write the failing tests.** A new `describe("a Slice admin's say on whether an app has pages open to people outside Slice")`, with the same helpers as the model block:

```ts
const allow = (yes: boolean, id = "notes") => ({ type: "memberapp.open", id, allow: yes });

it("is no until a Slice admin says, and nobody else can: not even the person who runs the app", () => {
  const { state, ids } = made();
  expect(app(state).openPages ?? null).toBeNull();
  expect(status(() => act(state, allow(true), "ana"))).toBe(403);
  expect(status(() => act(state, allow(true), "max"))).toBe(403);
  const told = act(state, allow(true));
  expect(app(told).openPages).toEqual({ by: ids.owner, at: "2026-11-19T12:00:00Z" });
  expect(app(act(told, publish(), "ana")).openPages).not.toBeNull();
  expect(app(act(told, allow(false))).openPages).toBeNull();
});

it("is never given to a skill or to an app that is not there", () => {
  const { state } = made();
  expect(status(() => act(state, allow(true, "nowhere")))).toBe(404);
  expect(status(() => act(state, { type: "memberapp.open", id: "notes", allow: "yes" }))).toBe(400);
  const skilled = act(state, create("playbook", { kind: "skill" }), "ana");
  expect(status(() => act(skilled, allow(true, "playbook")))).toBe(400);
});
```

- [ ] **Step 2: Run** `pnpm --filter @slice/launcher exec vitest run src/member-apps/registry.test.ts`. Expected: the two new tests fail, the command is not known.
- [ ] **Step 3: Add the field, the command and the branch,** each a copy of its `modelAccess` neighbor with the copy from Global Constraints. Add the Activity sentence to `overview.tsx`.
- [ ] **Step 4: Run the same command,** then `pnpm typecheck`. Expected: pass. If typecheck names another place that lists every command type, add the new one there the same way as `memberapp.model`.
- [ ] **Step 5: Commit** `Let a Slice admin say an app has pages open to people outside Slice`.

### Task 2: What an app's page says about it

**Files:**

- Modify: `platform/src/member-apps/info.ts` (`AppInfo`, `AppInfoDeps`, both `return`s of `appInfo`)
- Modify: `platform/src/lib/member-about-view.tsx` (`MemberAppInfo`, a new `MemberAppOpen` beside `MemberAppModel`)
- Modify: `platform/src/lib/app-manage-panel.tsx` (beside the "Outside model" line, about line 229)
- Modify: wherever `appInfo` is called with `deps` (find with `grep -rn "appInfo(" platform/src platform/app`)
- Test: `platform/src/member-apps/info.test.ts`

**Interfaces:**

- Consumes: `openPages` from Task 1.
- Produces: `AppInfo.open?: { allowed: boolean; on: boolean }`, where `on` is the global switch; `AppInfoDeps.openPages?: boolean` (left out: `on` is false).

- [ ] **Step 1: Write the failing tests** in `info.test.ts`: someone who merely opens the app is told `open: { allowed: false, on: false }`; after `memberapp.open` with `openPages: true` in the deps, both a viewer and an owner are told `{ allowed: true, on: true }`; a skill's info has no `open`.
- [ ] **Step 2: Run** `pnpm --filter @slice/launcher exec vitest run src/member-apps/info.test.ts`. Expected: fail, `open` is undefined.
- [ ] **Step 3: Add `open` to both returns of `appInfo`** (the early one for someone who does not run the app, and the full one), left out for a skill.
- [ ] **Step 4: Add `MemberAppOpen`.** Unlike `MemberAppModel` it is shown to everyone who sees the page. Copy:
  - heading `Open pages`
  - allowed: `People outside Slice can open this app's pages under /open/ without signing in. Whatever they send there is kept by this app.`
  - not allowed: `Only members can open this app. Nobody outside Slice can.`
  - allowed and `on` false, one more line: `Open pages are switched off for all of Slice OS just now.`
  - for someone who runs the app and is not a Slice admin: `Only a Slice admin can change this.`
  - the admin's button: `Open this app's /open/ pages to anyone` or `Close this app to people outside Slice`, sending `{ type: "memberapp.open", id: told.id, allow: !allowed }`.
- [ ] **Step 5: Add the Manage line:** label `Open pages`, value `Open to anyone` or `Members only`.
- [ ] **Step 6: Pass `openPages: false`** where `appInfo` gets its deps. Task 7 replaces it with the global switch.
- [ ] **Step 7: Run** the info tests, `pnpm typecheck` and `pnpm lint`. Expected: pass.
- [ ] **Step 8: Commit** `Say on an app's page whether people outside Slice can open it`.

### Task 3: The daily count

**Files:**

- Create: `platform/migrations/0017_open_changes.sql`
- Create: `platform/src/member-apps/open.ts`
- Create: `platform/src/member-apps/open.test.ts`
- Modify: `platform/tests/database.ts` (the `reset` list, beside `DELETE FROM app_counts`)
- Modify: `platform/src/membership/migrations.test.ts` if it lists tables or migration files by name

**Interfaces:**

- Produces, from `open.ts`:
  - `export const OPEN_LIMITS = { bodyBytes: 64 * 1024, changesAMinute: 120, readsAMinute: 600, changesADay: 5000 } as const`
  - `export async function recordOpenChange(db: Pick<D1Database, "prepare">, appId: string, now?: Date): Promise<"counted" | "full" | "failed">`

- [ ] **Step 1: Write the migration.** One table, with a comment in the style of `0016_app_counts.sql` saying what it counts and that it changes nobody's access:

```sql
CREATE TABLE open_changes (
  app_id TEXT NOT NULL,
  day TEXT NOT NULL, -- The UTC date, as YYYY-MM-DD.
  times INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (app_id, day)
);
```

- [ ] **Step 2: Write the failing tests** in `open.test.ts`, with the database helpers `front-door.test.ts` uses:
  - the first change of a day is `"counted"`, and the row says 1;
  - with the row set to 4,999 the next is `"counted"` and the one after is `"full"`, and the row stays at 5,000;
  - a new UTC day counts from 1 again (pass `now`);
  - two apps do not share a count;
  - a database whose `prepare` throws gives `"failed"` and does not throw.
- [ ] **Step 3: Run** `pnpm --filter @slice/launcher exec vitest run src/member-apps/open.test.ts`. Expected: fail, no such module.
- [ ] **Step 4: Implement `recordOpenChange`** as one statement, so two changes at once cannot both pass the limit:

```sql
INSERT INTO open_changes(app_id, day, times) VALUES (?, ?, 1)
ON CONFLICT(app_id, day) DO UPDATE SET times = times + 1 WHERE times < 5000
RETURNING times
```

A row back is `"counted"`, no row is `"full"`, a throw is `"failed"`. Write 5000 from `OPEN_LIMITS.changesADay`.

- [ ] **Step 5: Run** the open tests and `pnpm test:migrations`. Expected: pass.
- [ ] **Step 6: Commit** `Count an app's changes from outside Slice by day`.

### Task 4: Telling server code nobody is identified

**Files:**

- Modify: `platform/src/member-apps/asking.ts`
- Test: `platform/src/member-apps/asking.test.ts` (create it if there is none)

**Interfaces:**

- Produces: `export function setOutside(from: Headers): Headers`. A new `Headers`; it never changes `from`.

- [ ] **Step 1: Write the failing test** `passes on three headers and says the request is from outside`. Give `setOutside` a `Headers` holding `Content-Type: application/json`, `Accept: application/json`, `Accept-Language: en-GB`, and also a cookie, an `Authorization` value, `CF-Connecting-IP: 203.0.113.9`, `X-Forwarded-For: 203.0.113.9`, `X-Slice-Member-Id: ana-member`, `X-Slice-Manager: true` and `Origin: https://notes.slice.example`. Assert:

```ts
expect(Object.fromEntries(sent)).toEqual({
  "content-type": "application/json",
  accept: "application/json",
  "accept-language": "en-GB",
  "x-slice-outside": "true",
});
```

- [ ] **Step 2: Run it.** Expected: fail, `setOutside` is not exported.
- [ ] **Step 3: Implement `setOutside`** by building from nothing, not by removing.
- [ ] **Step 4: Run it.** Expected: pass.
- [ ] **Step 5: Commit** `Tell an app's code when nobody is identified`.

### Task 5: Open pages for an allowed app

**Files:**

- Modify: `platform/src/member-apps/open.ts`
- Modify: `platform/src/member-apps/front-door.ts`
- Test: `platform/src/member-apps/open.test.ts`, `platform/src/member-apps/front-door.test.ts` (a new `describe("an app a Slice admin has opened to people outside Slice")` at the end)

**Interfaces:**

- Consumes: `openPages` (Task 1).
- Produces:
  - `export function openKind(pathname: string): "page" | "api" | "kit" | null` in `open.ts`
  - on `FrontDoorDeps`:

```ts
/**
 * Pages open to people outside Slice (docs/member-apps.md, "Open pages"). Left out, or with
 * `enabled` false, no app answers anyone who is not signed in.
 */
open?: {
  enabled: boolean;
  /** False once this app has had its changes, or its reads, for the minute. */
  pace(appId: string, what: "change" | "read"): Promise<boolean>;
  /** Counts one change today (recordOpenChange). */
  today(appId: string): Promise<"counted" | "full" | "failed">;
};
```

- [ ] **Step 1: Write the failing `openKind` tests:** `"/open"`, `"/open/"`, `"/open/form"`, `"/open/img/a.png"` are `"page"`; `"/api/open/x"` is `"api"`; `"/__slice/kit/1/kit.js"` is `"kit"`; `"/"`, `"/openx"`, `"/open-house"`, `"/api/open"`, `"/api/openx/a"`, `"/API/open/a"`, `"/__slice/me"`, `"/__slice/kit/2/kit.js"` are `null`.
- [ ] **Step 2: Write the failing door tests.** The block has its own helper that publishes "notes" with `open/index.html`, `open/form.html`, `open/img/dot.png` and `secret.json` beside the usual files, has the admin send `memberapp.open`, and makes a door with `open: { enabled: true, pace: async () => true, today: async () => "counted" }`. A request "from outside" carries no cookie. Tests:
  - an outsider opening `/open` and `/open/` gets `open/index.html`; `/open/form.html` and `/open/img/dot.png` are served with their types;
  - every answer carries `X-Robots-Tag: noindex, nofollow`, the same `Content-Security-Policy` as `APP_POLICY` and `X-Frame-Options: DENY`, and no `Set-Cookie`;
  - the page is served byte for byte: nothing is added to it (compare with what was published);
  - the same outsider is sent to sign in at `/` and `/docs/`, and answered 401 at `/secret.json` and `/__slice/me` when not opening a page;
  - `/__slice/kit/1/kit.js` answers 200 for an outsider when the door has a `kit`, and 404 for a name that is not a kit file;
  - **Review Focus 1:** a cookie from `enter("sam", "ledger")`, and a cookie whose session was ended with `endSession`, each still get `/open/form.html` with 200;
  - **Review Focus 2:** `/open/..%2Findex.html` and `/open/..%2Fsecret.json` answer 404; `/open/%2e%2e/secret.json` and `/openx/a` are answered as today for a browser that is not signed in (a redirect to sign in when opening a page);
  - **Review Focus 3:** after `memberapp.open` with `allow: false`, after the app is taken offline, and after it is deleted, the outsider's next request to `/open/form.html` is the redirect to sign in;
  - with `open.enabled` false, and with `open` left out, the allowed app answers an outsider exactly as an app that is not allowed;
  - an app that is not allowed ("ledger", with a file under `open/`) redirects an outsider to sign in and serves the file to Sam, who runs it;
  - a preview: with a newer preview that changes `open/form.html`, an outsider and Max get the live one, and Ana, signed in at the app, gets the preview;
  - an allowed app that has never been live redirects an outsider to sign in;
  - an outsider's `POST` to `/open/form.html` from the app's own `Origin` answers 405.
- [ ] **Step 3: Run** `pnpm --filter @slice/launcher exec vitest run src/member-apps/open.test.ts src/member-apps/front-door.test.ts`. Expected: the new tests fail; every existing test passes.
- [ ] **Step 4: Implement `openKind`.**
- [ ] **Step 5: Implement the branch in `answer()`,** after the `/__slice/session` block and the `appIdentity` call, and before `if (!identity)`. When `openKind` is not null and `deps.open?.enabled`: load the state and the app. If the app exists, is not a skill, has `openPages` and `app.live !== null`, answer here and return; otherwise do nothing and let today's code run. Inside:
  - the version is `shownVersion(app, true)` only for an identity that is an active member who runs the app (the same three checks today's code makes on the member, then `editsApp`); for everyone else it is `app.live`;
  - `"kit"`: the same answer as today's kit block. Move that block into a function both call; do not copy it;
  - `"page"`: today's file serving (decode, `index.html` for a folder, `pathPattern`, only files the record lists), with `/open` treated as `/open/`, without the counting script and without `deps.usage`, and with `X-Robots-Tag: noindex, nofollow`. Share the code with today's file block the same way;
  - `"api"`: Task 6. Until then answer 404 `{ error: "This app has no server code." }`.
- [ ] **Step 6: Make today's flow serve an open page the same way for a member.** After today's membership and access checks pass, an address whose `openKind` is `"page"` is answered by the shared page serving above (no counting script, the robots header), whether or not the app is allowed.
- [ ] **Step 7: Run the same tests.** Expected: all pass, including every test that existed before.
- [ ] **Step 8: Commit** `Answer an opened app's pages under /open/ without a sign-in`.

### Task 6: Server code under `/api/open/`

**Files:**

- Modify: `platform/src/member-apps/front-door.ts`
- Test: `platform/src/member-apps/front-door.test.ts` (inside the Task 5 block, with a helper like `withServer` in `describe("an app's server code")`)

**Interfaces:**

- Consumes: `setOutside` (Task 4), `OPEN_LIMITS` (Task 3), `deps.open` (Task 5), `readUpTo` (already in `front-door.ts`).
- Produces: every request under `/api/open/` reaches server code with `setOutside` headers, for an outsider at an allowed app and for a member at any app. The second argument to `deps.server` is `{ app: appId, member: "" }`, which matches no member, so the code can ask neither Slice's history nor the outside model while answering it.

- [ ] **Step 1: Write the failing tests.** `const own = { Origin: "https://notes.slice.example" }`.
  - an outsider's `GET /api/open/forms/7?x=1` reaches the code: same address, and the headers are exactly `setOutside`'s four (send `Accept`, `Accept-Language`, a cookie and `CF-Connecting-IP`, and assert on `Object.fromEntries(seen[0].request.headers)`);
  - an outsider's `POST /api/open/answers` with `own` and a JSON body reaches the code with the body;
  - Max, signed in at the app, calling `GET /api/open/forms/7` is passed on with the same four headers and no `X-Slice-Member-Id`; his `GET /api/items` still carries his member headers (today's behavior);
  - at an app that is **not** allowed, Ana's `GET /api/open/x` reaches the code as outside, and an outsider's is answered 401;
  - an outsider's `GET /api/items` at the allowed app is answered 401 and the code never runs;
  - the code is given `{ app: "notes", member: "" }` as who is asking (record the second argument in the stand-in);
  - **Review Focus 4:** an outsider's `POST` with no `Origin`, and with `Origin: https://evil.example`, is 403 and `seen` is empty; a body of 64 KB plus one byte is 413 with and without `Content-Length` (use the stream from the existing "stops reading a body" test) and the code never runs; exactly 64 KB is passed on;
  - pace: with `pace` answering false for `"change"`, a `POST` is 429 `{ error: "This page is taking too many answers just now. Try again in a minute." }` and a `GET` is still passed on; with false for `"read"`, a `GET` is 429 `{ error: "This page is busy. Try again in a minute." }`;
  - **Review Focus 5:** with `today` answering `"full"`, a `POST` is 429 `{ error: "This page has taken all it can for today." }`; with `"failed"`, 503 `{ error: "This page cannot take answers just now." }`; a `GET` is passed on in both; `today` is not called for a `GET`, and not called when `pace` refused; with `open` left out and Ana signed in, her `POST /api/open/x` is passed on with no limit asked;
  - **Review Focus 3:** after the allowance is taken back, the outsider's `POST` is 401;
  - the answer is cleaned as for members: a `Set-Cookie` from the code is removed, and `X-Robots-Tag: noindex, nofollow` is set;
  - a live version with no server code answers 404 `{ error: "This app has no server code." }`; a door with no `server` answers 503 `{ error: "This app's server code is switched off." }`; code that throws answers 502.
- [ ] **Step 2: Run** the front door tests. Expected: the new ones fail.
- [ ] **Step 3: Implement one function** that passes a request under `/api/open/` to the version's Worker: read the body up to `OPEN_LIMITS.bodyBytes` for a change, ask `pace`, then `today` for a change, then call the Worker with `setOutside(request.headers)`. When `deps.open` is left out, skip `pace` and `today`. Call it from the Task 5 branch, and from today's `/api/` block when the address is under `/api/open/`, after today's membership and access checks have passed.
- [ ] **Step 4: Run** the front door tests. Expected: all pass.
- [ ] **Step 5: Commit** `Pass requests under /api/open/ to an app's code as nobody`.

### Task 7: Switches, documents and the pull request

**Files:**

- Modify: `platform/wrangler.jsonc` (`vars`, `ratelimits`)
- Modify: `platform/src/member-apps/runtime.ts` (`MemberAppsEnv`, `memberAppRequest`, a new `openPagesEnabled`)
- Modify: the `appInfo` call from Task 2
- Modify: `platform/tests/e2e/server.ts` only if typecheck asks
- Modify: `docs/member-apps.md`, `docs/building-an-app.md`, `docs/security-review.md`, `docs/data-boundary.md`, `docs/deployment.md`
- Test: `platform/src/member-apps/runtime.test.ts` if it exists; otherwise the checks below

**Interfaces:**

- Consumes: `recordOpenChange` (Task 3), `FrontDoorDeps.open` (Task 5), `AppInfoDeps.openPages` (Task 2).
- Produces: `export function openPagesEnabled(source?: MemberAppsEnv): boolean`, true only when member apps are enabled and `OPEN_PAGES_ENABLED` is exactly `"true"`.

- [ ] **Step 1: Add to `wrangler.jsonc`:** `"OPEN_PAGES_ENABLED": "false"` beside `MEMBER_APPS_ENABLED`, with a comment naming the spec; and two rate limits after `MODEL_LIMITER`, with a comment that they are per app and why not per visitor:

```jsonc
{ "name": "OPEN_CHANGE_LIMITER", "namespace_id": "1005", "simple": { "limit": 120, "period": 60 } },
{ "name": "OPEN_READ_LIMITER", "namespace_id": "1006", "simple": { "limit": 600, "period": 60 } },
```

- [ ] **Step 2: Wire `runtime.ts`.** `open.enabled` is `openPagesEnabled(source)`. `pace` asks the matching limiter with key `` `open:${appId}` `` and answers true when the binding is missing. `today` is `recordOpenChange(source.MEMBERSHIP_DB, appId)`. Pass `openPagesEnabled()` to `appInfo`.
- [ ] **Step 3: Write the documents.** `member-apps.md` gains a section "Pages open to people outside Slice" with the spec's decisions as what is built, says under "How it is kept safe" that every request is checked except at an open address of an app a Slice admin has opened, repeats the spec's "What this does not prevent", and adds to "What has not been verified" that nothing here has been checked on the live site. `building-an-app.md` changes "What a member app cannot do yet". `deployment.md` gains "Switching open pages on": apply migration 0017 as [migrations](../../migrations.md) says, run the spec's seven checks with a made-up app, then set `OPEN_PAGES_ENABLED` to `"true"` in a pull request. Say plainly that the app format does not have open screens until Part 2.
- [ ] **Step 4: Run the full gate** from the repository root, as `CONTRIBUTING.md` lists it: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage`, `pnpm test:migrations`, `pnpm test:e2e`, `pnpm build`, `pnpm smoke:launcher`. Expected: all pass. Report any that could not run, with the reason.
- [ ] **Step 5: Look at the app's page in a browser,** as a Slice admin and as a member who runs the app, at desktop and phone widths, with the local run the repository documents. Save screenshots with made-up data for the pull request.
- [ ] **Step 6: Commit, push, open the pull request** with the repository's template. It must say: nothing changes for any app until `OPEN_PAGES_ENABLED` is `"true"` and an admin opens an app; the release needs migration 0017 applied by Ivan before the switch is turned on, and the code runs without it while the switch is off; before the switch is turned on, someone with access must confirm that no live app has a file under `open/` or answers under `/api/open/`; what was not checked.

---

## Part 2: open screens in the app format

### Task 8: Open screens and what they may import

**Files:**

- Modify: `platform/src/app-shape/rules.ts`
- Modify: `platform/src/app-shape/compile.ts` (`checkImports`)
- Test: `platform/src/app-shape/compile.test.ts`, and `rules` cases in `build.test.ts` if `rules.ts` has no test of its own

**Interfaces:**

- Produces, from `rules.ts`:
  - `export const OPEN = "open/"`
  - `export const openScreenName = (path: string): string | null` (`open/form.tsx` is `"form"`; one file directly in `open/`, the same name rule as `screenName`, ending `.tsx` or `.jsx`)
  - `export const openScreenAddress = (name: string): string` (`"home"` is `"/open"`, any other `` `/open/${name}` ``)

- [ ] **Step 1: Write the failing tests.** `openScreenName`: `"open/form.tsx"` is `"form"`, `"open/home.jsx"` is `"home"`; `"open/parts/list.tsx"`, `"open/Form.tsx"`, `"open/fields.ts"`, `"screens/form.tsx"` and `"opening/form.tsx"` are null. `checkImports` with `files = new Set(["open/form.tsx", "open/parts/fields.ts", "parts/list.tsx", "screens/home.tsx"])`:
  - `open/form.tsx` importing `"./parts/fields.ts"`, `"react"` and `"@slice/kit"` is accepted;
  - `open/form.tsx` importing `"../parts/list.tsx"` throws a `ShapeError` whose message is `open/form.tsx, line 1: "parts/list.tsx" is not under open/. A file under open/ is served to people outside Slice, so it can import react, @slice/kit and other files under open/, and nothing else.`;
  - `screens/home.tsx` importing `"../open/parts/fields.ts"` is accepted.
- [ ] **Step 2: Run** `pnpm --filter @slice/launcher exec vitest run src/app-shape`. Expected: the new tests fail.
- [ ] **Step 3: Implement** the three exports and the one new refusal in `checkImports`, placed after the existing "no file" refusal.
- [ ] **Step 4: Run the same command.** Expected: pass.
- [ ] **Step 5: Commit** `Keep code under open/ to what an outsider may be served`.

### Task 9: The open page and entry

**Files:**

- Modify: `platform/src/app-shape/page.ts`
- Modify: `platform/src/app-shape/build.ts`
- Test: `platform/src/app-shape/build.test.ts`

**Interfaces:**

- Consumes: `openScreenName`, `OPEN` (Task 8).
- Produces:
  - `export const OPEN_PAGE = "open/index.html"` and `export const OPEN_ENTRY = "open/app.entry.js"` in `page.ts`
  - `export function openPageFor(app: { name: string; styled: boolean }): string`
  - `export function openEntryFor(screens: readonly { name: string; path: string }[], about: { name: string }): string`, which imports `startOpen` from `@slice/kit` and calls `startOpen({ ...screens by name }, about)`
  - `Built.openScreens: string[]`, `"home"` first

- [ ] **Step 1: Write the failing build tests**, from the starter's files plus the ones named:
  - with `open/form.tsx` and `open/thanks.tsx`: `built` has `open/index.html` and `open/app.entry.js`; `openScreens` is `["form", "thanks"]`; the page loads `/__slice/kit/1/kit.css`, `/open/app.entry.js`, has `<meta name="robots" content="noindex, nofollow" />`, and does not mention `/app.entry.js` or `/app.css`; the entry imports `/open/form.tsx` and `/open/thanks.tsx` and no file under `screens/`;
  - with `open/app.css` too, the page loads `/open/app.css`;
  - the member side is unchanged: `index.html` and `app.entry.js` are byte for byte what the build gives without the `open/` files;
  - with no file under `open/`, neither open file is built and `openScreens` is `[]`;
  - refused, with these words: sending `open/index.html` or `open/app.entry.js` (`"open/index.html" is written by Slice OS for every app. Leave it out.`); `open/Form.tsx` (`"open/Form.tsx" is not an open screen. An open screen is one file directly in open/, named in lower-case letters, digits and hyphens and ending in .tsx or .jsx, such as open/sign-up.tsx. Put pieces open screens share in a folder under open/, such as open/parts/.`); two open screens with one name;
  - `open/app.css` is accepted where any other second stylesheet is still refused.
- [ ] **Step 2: Run** the app-shape tests. Expected: the new ones fail.
- [ ] **Step 3: Implement** `openPageFor` and `openEntryFor` beside `pageFor` and `entryFor`, and the build changes. The open page's title is the app's name.
- [ ] **Step 4: Run them.** Expected: pass.
- [ ] **Step 5: Commit** `Build an app's open screens into a page and an entry of their own`.

### Task 10: The kit on an open page

**Files:**

- Create: `platform/src/app-shape/kit/open.tsx`
- Modify: `platform/src/app-shape/kit/index.tsx` (export `startOpen`; `whoIsHere`), `kit/profile.tsx` (`usePerson`), `kit/data.tsx` (`useData`), `kit/count.ts` (`tell`), `kit/kit.css`
- Modify (generated, by `pnpm kit:build`): `platform/public/slice-kit/1/*`
- Test: `platform/src/app-shape/kit/kit.test.ts`

**Interfaces:**

- Produces, from `kit/open.tsx`:
  - `export const onOpenPage = (pathname = window.location.pathname): boolean` (true for `/open` and anything starting `/open/`)
  - `export function openScreenFor(address: string, screens: Screens): ComponentType | null` (`"/open"` and `"/open/"` are `"home"`; `"/open/form"` is `"form"`)
  - `export const OPEN_FOOT = "A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here."`
  - `export function OpenApp({ screens, about }: { screens: Screens; about: { name: string } })`
  - `export function startOpen(screens: Screens, about: { name: string }): void`

- [ ] **Step 1: Write the failing tests**, in the style `kit.test.ts` already uses for `App` and `screenFor`:
  - `openScreenFor` for the three addresses above, and null for `"/open/nowhere"` and `"/form"`;
  - `OpenApp` rendered at `/open/form` shows the screen and `OPEN_FOOT`, and none of the frame's links (`About this app`, `Open in Slice OS`, `Manage`);
  - at an address with no screen it shows `There is no page here.` and no link into the app;
  - with `fetch` replaced by a spy and the address `/open/form`: `useMe()` stays null, `usePerson("x")` gives null, `useData("tasks")` gives `rows: []` and `error: "This list is for members."`, `track("x")` does nothing, and the spy is never called;
  - at `/tasks` each of those calls `fetch` as it does today.
- [ ] **Step 2: Run** the kit tests. Expected: the new ones fail.
- [ ] **Step 3: Implement.** `OpenApp` reuses `Page` and `useScreen`; it does not use `Frame`. The foot is one `<p className="slice-open-foot">`, styled in `kit.css` as small muted text centered under the screen.
- [ ] **Step 4: Run** `pnpm kit:build`, then the kit tests and `pnpm lint` (which fails if the built kit is stale). Expected: pass.
- [ ] **Step 5: Commit** `Draw an open screen in a plain frame that asks Slice OS nothing`.

### Task 11: Server code for an open address, in the app format

**Files:**

- Modify: `platform/src/app-shape/server/index.ts`
- Modify (generated, by `pnpm kit:build`): `platform/src/app-shape/server/built.ts`
- Test: `platform/src/app-shape/server/server.test.ts`

**Interfaces:**

- Consumes: the `X-Slice-Outside: true` header (Part 1).
- Produces: `Asked.outside: boolean`. For an outside request, `asked.me` is `{ id: "outside", name: "", manager: false, powers: [] }` and `asked.data` holds the app's lists acting as the app.

- [ ] **Step 1: Write the failing tests**, with a config that keeps `answers` (`see: "managers"`, `add: "managers"`) and declares `"POST /api/open/answers"`, `"GET /api/open/forms/:id"` and `"GET /api/summary"`:
  - an outside `POST /api/open/answers` whose route calls `data.answers.add(body)` answers 200, and the entry's `by.id` is `"outside"`: the list's rule names managers, and the route still may;
  - the route is given `outside: true` and `me.id === "outside"`, `me.manager === false`;
  - an outside request to `/api/summary`, to `/api/data/answers` (GET and POST) and to `/__slice/tools/x` answers 403 `{ error: "This address is for members." }`, and nothing runs;
  - a request with a member's headers to `/api/open/answers` answers 403 `{ error: "This address is answered for people outside Slice." }` (Slice OS always marks these as outside, so this is a request that did not come through it);
  - a member's request to `/api/summary` is given `outside: false` and behaves as today;
  - a request with neither a member nor the outside header is still 401 `{ error: "Nobody is signed in." }`.
- [ ] **Step 2: Run** `pnpm --filter @slice/launcher exec vitest run src/app-shape/server`. Expected: the new ones fail.
- [ ] **Step 3: Implement in `answer()`.** Read the header first. For an outside request build the lists with `{ id: "outside", name: "", manager: true, powers: [] }` and match only routes whose address starts `/api/open/`.
- [ ] **Step 4: Run** `pnpm kit:build`, the server tests and `pnpm lint`. Expected: pass.
- [ ] **Step 5: Commit** `Let an app's server.ts answer people outside Slice under /api/open/`.

### Task 12: Open screens have addresses

**Files:**

- Modify: `platform/src/member-apps/front-door.ts`
- Test: `platform/src/member-apps/front-door.test.ts`

**Interfaces:**

- Consumes: `openScreenName` (Task 8), `OPEN_PAGE` (Task 9), the page serving of Task 5.

- [ ] **Step 1: Write the failing tests**, with an app in the shape published from the starter plus `open/form.tsx`, opened by the admin:
  - an outsider opening `/open/form` gets `open/index.html`; `/open/form/` too; `/open/app.entry.js` and `/open/form.tsx` are served as JavaScript; `/open/nowhere` is 404;
  - an outsider is sent to sign in at `/` and at `/app.entry.js`, and is answered 401 for `/screens/home.tsx` when not opening a page;
  - `/open/form` asked for as anything but a page being opened is 404, as a member screen's address is today;
  - a member at the same app, not opened, opening `/open/form` gets the open page and not the member page.
- [ ] **Step 2: Run** the front door tests. Expected: the new ones fail.
- [ ] **Step 3: Implement** in the shared page serving from Task 5: when no file is listed, the version is in the shape and a page is being opened, an address under `/open/` whose name is an open screen answers `OPEN_PAGE`.
- [ ] **Step 4: Run them.** Expected: all pass.
- [ ] **Step 5: Commit** `Answer an open screen at its own address`.

### Task 13: The builder's guide, documents and the pull request

**Files:**

- Modify: `platform/src/member-apps/guide.ts` (a new `OPEN_SECTION`, placed after `DATA_SECTION`)
- Modify: `docs/member-apps.md` (the app shape's table of parts, and the open pages section from Task 7), `docs/building-an-app.md`
- Test: `platform/src/member-apps/guide.test.ts`

- [ ] **Step 1: Write the failing guide tests:** the guide names `open/` and `/api/open/`, does not mention `startOpen` (an app never calls it), states the four limits from `OPEN_LIMITS` (import them, do not retype them), carries each of the spec's five instructions under "What an app's page should say", and says a Slice admin must open the app.
- [ ] **Step 2: Run** `pnpm --filter @slice/launcher exec vitest run src/member-apps/guide.test.ts`. Expected: fail.
- [ ] **Step 3: Write `OPEN_SECTION`** with one small example: an `open/sign-up.tsx` that posts to `/api/open/sign-ups`, keeps what was typed when the answer is 429, and the matching route in `server.ts`.
- [ ] **Step 4: Update the documents** to say open screens are built, and remove Task 7's sentence that they are not.
- [ ] **Step 5: Run the full gate** as in Task 7, Step 4.
- [ ] **Step 6: Try it in a browser** with the local run the repository documents: publish the example, open it as an admin, open `/open/sign-up` in a private window at desktop and phone widths, and confirm the plain frame, the foot line and that the member screens ask for sign-in. Server code does not run locally, so the submit is checked on the live site, by the spec's seven checks. Save screenshots with made-up data.
- [ ] **Step 7: Commit, push, open the pull request** on top of Part 1's, with what was and was not checked.

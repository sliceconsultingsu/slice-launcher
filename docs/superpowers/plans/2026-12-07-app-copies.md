# App Copies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A member can make their own copy of an app whose owners allow it, and later take the original's changes into that copy as a preview.

**Architecture:** Two optional fields on the app's stored document carry everything: `copies` (the owners' say) and `copiedFrom` (where a copy came from and which version it last took). Making a copy is the existing "create an app" command with one more field, followed by an ordinary publish of the original's files as a preview. Taking an update is a pure comparison of three sets of files, whose result goes through the same publish path. No database change.

**Tech Stack:** TypeScript, Cloudflare Workers (D1, KV), zod, React, vitest, `node-diff3` 4.x (MIT) for the line merge. Node and pnpm as `package.json` states.

**Spec:** [docs/superpowers/specs/2026-12-07-app-copies-design.md](../specs/2026-12-07-app-copies-design.md). Read it first. Where this plan and the spec differ, the spec is right.

## Global Constraints

- **Two pull requests.** Part 1 (tasks 1 to 5) on branch `feat/app-copies`, cut from `docs/outside-access-and-copies-design` so the spec and this plan travel with it. Part 2 (tasks 6 to 10) on `feat/app-copy-updates`, cut from Part 1's branch. Neither is merged without Ivan's go-ahead: each merge releases Slice OS.
- **Every other app behaves exactly as today.** Existing tests pass unchanged. Any edit to an existing assertion is a defect in the change, not in the test.
- **Global switch:** `APP_COPIES_ENABLED`, on only when exactly `"true"`. It ships as `"false"`. While off: no **Make a copy**, no **Update available**, the two tools are not offered, and the commands and routes below answer 404.
- **Fields.** On `MemberApp`: `copies?: { by: string; at: string } | null` and `copiedFrom?: { app: string; version: number; taken: number; skipped: number | null; following: boolean } | null`. On `VersionRecord`: `update?: { app: string; version: number }`.
- **Commands.** `{ type: "memberapp.copies", id, allow: boolean }`. `memberapp.create` gains `copyOf?: { app: string; version: number }`. `{ type: "memberapp.follow", id, do: "skip" | "stop" }`. `memberapp.publish` gains `took?: number`.
- **Who may copy,** in one function, `mayCopy`: a Slice admin; an owner or editor of the original; or anyone who may open it while `copies` is set. Used for making a copy and for offering an update, so the two can never disagree.
- **Exact copy.**
  - Switch label: `Let people copy this app`. Under it: `Anyone who can open this app can make their own copy of its code. They never get its data, its people or its outside access.`
  - Activity: `Changed whether ${what} can be copied`.
  - New app's name: `Copy of ${name}`, cut to 80 characters, which is the longest a name may be.
  - On the copy's page: `Copied from ${name} by ${owner}`; when the person can no longer open the original, `Copied from an app you can no longer open`.
  - History: `Took an update from ${name}, version ${n}`.
  - Refusals: `Only this app's owners can say whether it can be copied.` (403); `A skill cannot be copied yet.` (400); `This app's owners have not let people copy it.` (403); `That app is offline, so there is nothing to copy.` (409); `That app changed while it was being copied. Try again.` (409); `There is no update to take.` (409).
- **No AI switches copying on.** Add no tool, and no case in an existing tool, that sends `memberapp.copies`.
- **Repository rules** (`AGENTS.md`): plain business words in comments, messages and docs; commits under the maintainer's own name as the checkout is already set up, with no co-author or tool credit lines; made-up people and records in tests; no suppressed checks.
- **Tests first.** Each task writes its tests, watches them fail, then writes the code.
- **Follow `openPages`.** It is the newest allowance on an app and touches the same places: search for `openPages` and `memberapp.open` to find every file a new field and command must reach.

## Review Focus

Each line has its test in the task named.

1. **A name already 80 characters long.** The copy is made, named with the first 80 characters of `Copy of …`, not refused. (Task 3)
2. **The publish fails after the app was created,** for example at the hourly limit. No empty "Copy of" app is left counting against the person's five. (Task 3)
3. **A person who lost access to the original.** Their copy's page does not go on naming an app they can no longer see. (Task 4)
4. **Line endings and a missing last newline.** A file that differs from the base only in those is not a change, and never a clash. (Task 6)
5. **The original put back to an earlier version.** An update is offered and merges; putting it back to the version last taken offers nothing. (Task 7)

---

## Part 1: making a copy

### Task 1: The owners' say

**Files:**

- Modify: `platform/src/membership/contracts.ts` (`MemberApp`, `commandSchema`)
- Modify: `platform/src/membership/domain.ts` (beside `memberapp.open`)
- Modify: `platform/src/membership/app-access.ts`
- Modify: `platform/src/membership/overview.tsx` (`DID`)
- Test: `platform/src/membership/domain.test.ts`, `platform/src/membership/app-access.test.ts`

**Interfaces:**

- Produces: `MemberApp.copies`; the command `memberapp.copies`; `mayCopy(state: State, member: Member, source: MemberApp): boolean` exported from `app-access.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// domain.test.ts
it("lets an owner switch copying on and records who and when", ...);
// expect(app.copies).toEqual({ by: owner.id, at: meta.now }); then allow:false -> null
it("refuses an editor", ...); // 403 "Only this app's owners can say whether it can be copied."
it("refuses a skill", ...); // 400 "A skill cannot be copied yet."

// app-access.test.ts
it.each([
  ["a Slice admin, switch off", true],
  ["an owner of the app, switch off", true],
  ["an editor of the app, switch off", true],
  ["a viewer, switch off", false],
  ["a viewer, switch on", true],
  ["any active member of a Public app, switch on", true],
  ["a member who cannot open it, switch on", false],
  ["a suspended member who owns it", false],
])("mayCopy: %s", ...);
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm --filter @slice/launcher exec vitest run src/membership/domain.test.ts src/membership/app-access.test.ts`
Expected: FAIL, `memberapp.copies` is not a command and `mayCopy` is not exported.

- [ ] **Step 3: Add the field, the command and `mayCopy`**

The command is handled in the same block as `memberapp.open`, but asks `managesApp`, not `actor.owner`: this is the owners' decision, not a Slice admin's. `mayCopy` reuses `editsApp` and the same "may open" test `historyForServer` uses in `platform/src/history/for-apps.ts`.

- [ ] **Step 4: Add the Activity line** to `DID` in `overview.tsx`, with the exact copy above.

- [ ] **Step 5: Run the tests and see them pass**, then commit.

```bash
git add platform/src/membership
git commit -m "Let an app's owners say whether it can be copied"
```

### Task 2: Where a copy came from

**Files:**

- Modify: `platform/src/membership/contracts.ts`, `platform/src/membership/domain.ts` (`memberapp.create`)
- Test: `platform/src/membership/domain.test.ts`

**Interfaces:**

- Consumes: `mayCopy` (Task 1).
- Produces: `MemberApp.copiedFrom`; `memberapp.create` with `copyOf`.

- [ ] **Step 1: Write the failing tests**

```ts
it("records where a copy came from", ...);
// create { id: "p-abc123", name: "Copy of Tracker", description, copyOf: { app: "tracker", version: 3 } }
// expect(made.copiedFrom).toEqual({ app: "tracker", version: 3, taken: 3, skipped: null, following: true });
// expect(made.createdBy).toBe(actor.id); the copier is its only owner
it("refuses when the person may not copy it", ...); // 403 "This app's owners have not let people copy it."
it("refuses an original that is offline", ...); // 409 "That app is offline, so there is nothing to copy."
it("refuses when the original's live version is not the one named", ...); // 409 "That app changed while it was being copied. Try again."
it("refuses a skill, and an original that was deleted", ...); // 400, 404
it("counts a copy as one of the person's five apps", ...); // sixth is refused as today
it("creates an ordinary app, with no copiedFrom, when copyOf is missing", ...);
```

- [ ] **Step 2: Run and see them fail.** Same command as Task 1.

- [ ] **Step 3: Extend `memberapp.create`.** All of today's checks run first and unchanged. With `copyOf`, find the original among `state.memberApps`, apply the refusals in the order of the tests above, then set `copiedFrom`.

- [ ] **Step 4: Run, pass, commit.**

```bash
git commit -am "Record where a copied app came from"
```

### Task 3: Making the copy

**Files:**

- Create: `platform/src/member-apps/copies.ts`
- Modify: `platform/src/member-apps/service.ts` (`MemberAppsDeps`, `MemberApps`)
- Modify: `platform/src/member-apps/runtime.ts` and `platform/app/api/member-apps/[appId]/route.ts` (where `openPages:` is set)
- Create: `platform/src/member-apps/copy-route.ts`, `platform/app/api/member-apps/[appId]/copy/route.ts`
- Test: `platform/src/member-apps/copies.test.ts`, `service.test.ts`, `copy-route.test.ts`

**Interfaces:**

- Consumes: `memberapp.create` with `copyOf` (Task 2); the service's own `listing`, `body` and `store`.
- Produces:
  - `copyName(name: string): string` and `asPublish(record: VersionRecord, files: { path: string; type: string; body: Uint8Array }[], name: string): unknown` in `copies.ts`. `asPublish` returns what `publish` accepts: for a version in the shape, its source with `name` set in `app.json`; for an older one, its files, guide, powers, tools and `worker.js`.
  - `MemberAppsDeps.copies?: boolean`; `MemberApps.copiesEnabled`; `MemberApps.copy(identity: Identity, sourceId: string): Promise<{ id: string; name: string; address: string; page: string; live: boolean }>`.
  - `POST /api/member-apps/<id>/copy`, same-origin, answering that summary.

- [ ] **Step 1: Write the failing tests**

```ts
// copies.test.ts
expect(copyName("Tracker")).toBe("Copy of Tracker");
expect(copyName("x".repeat(80))).toHaveLength(80); // Review Focus 1

// service.test.ts: one test for each row of the spec's "What a copy carries" table.
// The original has: data in its database, two more people, a power given to one of them,
// modelAccess, openPages, publicApproved, approved tools, three versions, usage, use cases.
it("carries the source of an app in the shape, with its own name in app.json", ...);
it("carries an older app's files and worker.js", ...);
it("carries description, guide, icon, use cases and what app.json declares", ...);
it("starts as version 1, private, saved as a preview, with nothing live", ...);
// expect(copy.live).toBeNull(); expect(copy.preview).toBe(1); expect(copy.latest).toBe(1);
it("has a database of its own, not the original's", ...); // expect(copy.database).not.toBe(original.database)
it("carries no people, no given powers and nothing a Slice admin allowed", ...);
it("counts as a new app today and as a publish this hour", ...);
it("leaves no app behind when the publish is refused", ...); // Review Focus 2
it("is refused with 404 while APP_COPIES_ENABLED is off", ...);
```

- [ ] **Step 2: Run and see them fail.**

Run: `pnpm --filter @slice/launcher exec vitest run src/member-apps/copies.test.ts src/member-apps/service.test.ts src/member-apps/copy-route.test.ts`

- [ ] **Step 3: Write `copy`.** In this order: load and check `mayCopy`; read every file of the original's live version with `listing` and `body`; build the publish value with `asPublish`; make an ID with `neutralId` from `platform/src/build/new-app.ts`; send `memberapp.create` with `copyOf`; publish as a preview with the large limits, since the original was already accepted; set the original's use cases on the copy the way `platform/src/lib/app-manage.tsx` saves them. If anything after the create fails, send `memberapp.delete` for the new app and throw what failed.

- [ ] **Step 4: Add the switch and the route.** `appCopiesEnabled` sits beside `openPagesEnabled`. The route follows `files-route.ts`: a handler in `src` that is tested, and a thin file under `app/api`.

- [ ] **Step 5: Run, pass, commit.**

```bash
git commit -am "Make a copy of an app as a new private app"
```

### Task 4: What people are shown

**Files:**

- Modify: wherever `openPages` is passed to the browser, to add `copies: boolean`, `mayCopy: boolean` and `copiedFrom: { name: string; by: string } | "hidden" | null`
- Modify: `platform/src/lib/app-manage.tsx` (the switch, for owners), `platform/src/lib/member-about-view.tsx` (the label, the count, **Make a copy**), `platform/src/build/workspace-view.tsx` (both three-dots menus), `platform/src/lib/app-grid.tsx` (the tile's menu)
- Modify: `platform/src/member-apps/service.ts` (`copiesOf`)
- Test: the matching `*.test.ts(x)` files; one browser test in `platform/tests/e2e`

**Interfaces:**

- Consumes: `MemberApps.copy`, `POST …/copy` (Task 3).
- Produces: `MemberApps.copiesOf(identity: Identity, id: string): Promise<number>`, for the app's owners only (403 otherwise): how many apps that are not deleted have `copiedFrom.app === id`.

- [ ] **Step 1: Write the failing tests**

```ts
it("shows the switch to an owner, with the sentence under it, and not to an editor", ...);
it("offers Make a copy to someone who may copy, and to nobody else", ...);
it("says where a copy came from", ...); // "Copied from Tracker by Dana Reyes"
it("does not name an original the person can no longer open", ...); // Review Focus 3
it("tells an owner how many copies there are and never whose", ...);
it("shows none of it while the switch for all of Slice OS is off", ...);
```

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Build it.** **Make a copy** posts to the route and then opens the new app's workspace (`workspaceUrl`). It asks for nothing first. Follow the [design profile](../../design-profile.md) for the switch and its sentence.

- [ ] **Step 4: Check on a desktop and a phone width**, and save screenshots to `docs/images/copies/`.

- [ ] **Step 5: Run, pass, commit.**

### Task 5: The tool, the documents and the pull request

**Files:**

- Modify: `platform/src/member-apps/tools.ts`, `guide.ts`; `platform/wrangler.jsonc`
- Modify: `docs/member-apps.md` (a section "Copying an app", and the tools table), `docs/deployment.md` ("Switching app copies on"), `docs/membership.md` (who may copy), `README.md` ("What is ready?")
- Test: `platform/src/member-apps/tools.test.ts`, `guide.test.ts`

**Interfaces:**

- Produces: the tool `slice_app_copy { id: string }`, answering what `MemberApps.copy` returns. Offered only while `copiesEnabled`.

- [ ] **Step 1: Write the failing tests.** The tool copies; it is not offered while the switch is off; no tool's input can produce `memberapp.copies`; the builder's guide tells an AI that a copy is private, starts as a preview, and never carries data, people or outside access.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Add the tool, the guide's paragraph and `"APP_COPIES_ENABLED": "false"`** with a comment in the file's own style.
- [ ] **Step 4: Write the documents.** State what is built, that it is switched off, and that nothing has been tried with a second real member.
- [ ] **Step 5: Run the full gate.**

Run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`
Expected: all pass.

- [ ] **Step 6: Commit, push, open the pull request** from its template. Say it is switched off and changes nothing until `APP_COPIES_ENABLED` is `"true"`. Do not merge.

---

## Part 2: taking an update

### Task 6: Comparing three versions

**Files:**

- Create: `platform/src/member-apps/merge.ts`
- Modify: `platform/package.json`, `pnpm-lock.yaml` (`node-diff3`, pinned to an exact 4.x version)
- Test: `platform/src/member-apps/merge.test.ts`

**Interfaces:**

- Produces:

```ts
export interface MergeFile {
  path: string;
  type: string;
  body: Uint8Array;
}
export interface Clash {
  path: string;
  why: "both-changed" | "deleted-and-changed" | "not-text";
  /** The three texts, or null where the file is missing or is not text. */
  base: string | null;
  mine: string | null;
  theirs: string | null;
}
export interface Merged {
  /** Every file of the result that did not clash. */
  files: MergeFile[];
  clashes: Clash[];
  /** What taking the update changes in the copy, for the screen. */
  changed: { path: string; how: "theirs" | "merged" | "added" | "removed" }[];
}
export type Choice = "mine" | "theirs" | { text: string };
export function mergeVersions(base: MergeFile[], mine: MergeFile[], theirs: MergeFile[]): Merged;
/** The whole result. Throws if a clash has no choice, or a choice names a file that did not clash. */
export function settle(
  merged: Merged,
  clashing: { mine: MergeFile[]; theirs: MergeFile[] },
  choices: Record<string, Choice>,
): MergeFile[];
```

- [ ] **Step 1: Write the failing tests,** one for each row of the spec's merge table, then these:

```ts
it("keeps the copy's own name and description in app.json, whatever theirs says", ...);
it("merges the rest of app.json: a section added by theirs and a power added by mine both survive", ...);
it("treats CRLF and LF, and a missing last newline, as the same line", ...); // Review Focus 4
it("writes the merged file with the copy's own line endings", ...);
it("never writes a conflict marker into a file", ...); // no "<<<<<<<" in any result
it("calls a picture changed on both sides a clash, and takes one changed only in theirs", ...);
it("settle: keeps mine, takes theirs, or uses the text given, per file", ...);
it("settle: 'theirs' for a file theirs deleted removes it", ...);
it("settle: refuses when a clash has no choice", ...);
```

- [ ] **Step 2: Run and see them fail.**

Run: `pnpm --filter @slice/launcher exec vitest run src/member-apps/merge.test.ts`

- [ ] **Step 3: Write `mergeVersions` and `settle`.** A file is text when its bytes are valid UTF-8 and its type is one the code panel edits. Compare by bytes first; only two different texts reach `diff3Merge(mine, base, theirs)` from `node-diff3`, split on lines with endings normalized. Any conflict block makes the whole file a clash. Before comparing `app.json`: where all three parse as JSON, set `name` and `description` in base and theirs to mine's and write all three with `JSON.stringify(value, null, 2)`; where one does not parse, treat the file as any other text.

- [ ] **Step 4: Run, pass, commit.** Explain the new dependency in the commit message: what it is, its license, and that it has no dependencies of its own (check that this is true before writing it).

### Task 7: Offering an update

**Files:**

- Modify: `platform/src/membership/contracts.ts`, `domain.ts`, `app-access.ts`
- Test: `domain.test.ts`, `app-access.test.ts`

**Interfaces:**

- Consumes: `mayCopy` (Task 1), `copiedFrom` (Task 2).
- Produces: `updateOffered(state: State, member: Member, copy: MemberApp): { app: MemberApp; version: number } | null`; the command `memberapp.follow`; `took` on `memberapp.publish`.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([
  ["the original's live version is newer than the one taken", 5],
  ["the original was put back to an earlier version", 2], // Review Focus 5
])("offers an update when %s", ...);
it.each([
  "the live version is the one last taken",
  "that version was skipped",
  "the copy stopped following",
  "the original is offline",
  "the original was deleted",
  "the original no longer allows copies and the person does not run it",
  "the person can no longer open the original",
  "the app is not a copy",
])("offers nothing when %s", ...);

it("skip remembers the original's live version; a later version is offered again", ...);
it("stop ends following for good and keeps the record of where it came from", ...);
it("follow is for the copy's owners and editors", ...); // 403 for a viewer
it("a publish that took an update moves taken forward and clears skipped", ...);
it("refuses took on an app that is not a copy, or that stopped following", ...); // 409 "There is no update to take."
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Write them.** `memberapp.follow` joins the block of commands an app's owners and editors may send. `took` is checked against what `updateOffered` says for the person publishing.
- [ ] **Step 4: Run, pass, commit.**

### Task 8: Taking an update

**Files:**

- Modify: `platform/src/member-apps/service.ts`
- Create: `platform/src/member-apps/update-route.ts`, `platform/app/api/member-apps/[appId]/update/route.ts`
- Test: `service.test.ts`, `update-route.test.ts`

**Interfaces:**

- Consumes: `mergeVersions`, `settle` (Task 6); `updateOffered`, `took` (Task 7); `asPublish` (Task 3).
- Produces:
  - `MemberApps.update(identity, id): Promise<{ from: { id: string; name: string; version: number }; changed: Merged["changed"]; clashes: Clash[] } | null>`: null when nothing is offered.
  - `MemberApps.takeUpdate(identity, id, input: { version: number; choices: Record<string, Choice> }): Promise<{ id: string; version: number }>`: the preview it saved.
  - `GET` and `POST /api/member-apps/<id>/update`, for the copy's owners and editors.

- [ ] **Step 1: Write the failing tests**

```ts
it("says what would change and what clashes, and saves nothing", ...);
it("saves the merged result as a preview and leaves what is live alone", ...);
it("records the update on the version", ...); // record.update = { app: "tracker", version: 5 }
it("moves taken forward only once the preview is saved", ...);
it("saves nothing and names the file and line when the merged code does not build", ...); // taken unchanged
it("refuses when the original moved on since the person looked", ...); // input.version !== offered -> 409
it("refuses when a clash has no choice", ...); // 400
it("is refused for a viewer of the copy, and with 404 while the switch is off", ...);
it("counts as a publish this hour", ...);
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Write them.** Base is the original at `copiedFrom.taken`; theirs is the original's live version; mine is the copy's newest version, read with the service's own `listing` and `body`. For an app in the shape all three are source. The result is built into a publish value with `asPublish` and saved through `store` as a preview with `took` and `update` set.
- [ ] **Step 4: Run, pass, commit.**

### Task 9: The notice and the update screen

**Files:**

- Create: `platform/src/build/update-view.tsx`, `update-model.ts`
- Modify: `platform/src/build/workspace-view.tsx` (the notice in the bar; the line in History), `platform/src/lib/member-app-model.ts` (the tile)
- Test: the matching test files; one browser test in `platform/tests/e2e`

**Interfaces:**

- Consumes: the two routes of Task 8; `memberapp.follow` (Task 7).

- [ ] **Step 1: Write the failing tests**

```ts
it("shows Update available in the bar and on the tile, only to the copy's owners and editors", ...);
it("lists what would change, and for each clash offers Keep mine and Take theirs", ...);
it("keeps Take update switched off until every clash has a choice", ...);
it("Skip this update puts the notice away; Stop following asks first", ...);
it("History reads 'Took an update from Tracker, version 5'", ...);
it("says which file and line when the result does not build, and saves nothing", ...);
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Build it.** The screen fills the workspace's pane under the same slim bar, as the code panel does. After **Take update** it shows the new preview with **Make it live**, exactly as after a save by hand.
- [ ] **Step 4: Check on a desktop and a phone width**, with screenshots in `docs/images/copies/`.
- [ ] **Step 5: Run, pass, commit.**

### Task 10: The tool, the documents and the pull request

**Files:**

- Modify: `platform/src/member-apps/tools.ts`, `guide.ts`
- Modify: `docs/member-apps.md` ("Taking an update", "What this does not prevent", "What has not been verified"), `docs/deployment.md`
- Test: `tools.test.ts`, `guide.test.ts`

**Interfaces:**

- Produces: the tool `slice_app_update { id: string, take?: { version: number, choices?: Record<string, "mine" | "theirs" | { text: string }> } }`. Without `take` it answers what `MemberApps.update` returns, the three texts of each clash included, within `MAX_READ_BYTES`. With `take` it answers what `takeUpdate` returns.

- [ ] **Step 1: Write the failing tests.** Reading saves nothing; taking saves a preview; a clash with no choice is refused in words the AI can act on; too much to read at once is refused with what to ask for instead; not offered while the switch is off.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Add the tool and the guide's paragraph.** The guide tells an AI to show the member what will change before taking it, and that taking an update is trusting the original's author.
- [ ] **Step 4: Write the documents,** including the live check from the spec's "Checking it", listed as not done.
- [ ] **Step 5: Run the full gate.**

Run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`
Expected: all pass.

- [ ] **Step 6: Commit, push, open the pull request.** Do not merge.

---

## After both parts

Switching on is the maintainer's: set `APP_COPIES_ENABLED` to `"true"` in a pull request, then run the spec's live check with a second real member. Until that check is done, the documents say so.

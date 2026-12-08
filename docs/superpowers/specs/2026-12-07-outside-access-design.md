# Outside access: an app can reach one named thing outside Slice

Status: **Ivan approved this design as written on December 7, 2026. Nothing is built, and it has no plan yet.** He asked for this after comparing Slice OS with Cloudflare OS, whose "gatekeepers" give an app narrow, logged access to one outside resource. He chose to skip the questions and asked for a design, so everything marked _(proposed)_ below was a recommendation, and he approved all of it with the rest. Its companion is [app copies](2026-12-07-app-copies-design.md); the two can be built separately, and that one goes first. The trial in [stage 1](#how-it-is-built) comes before any plan for this one.

## Why

A member app cannot call any other service. Its pages may load nothing from another site, and every call its server code makes is refused by the outbound Worker ([server code](../../member-apps.md#server-code-and-a-database)). `AGENTS.md` tells an AI to stop when a request depends on an outside service.

Three exceptions already exist, and each was built by hand for one purpose: Slice's history, the outside model and the detector. Each needed its own code in Slice OS and its own decision by a Slice admin.

The work a consulting club does lives in other places: a Google Sheet a team already keeps, a form tool, an API a client hands over. An app that cannot read them makes people copy and paste. This is a guess at the need, not something Ivan described: he named the feature, not a case.

Cloudflare OS's answer has four parts, and this design takes three of them:

1. Access is given to **one thing**, not to an account.
2. The app never holds the credential. A piece of the platform makes the call.
3. Every call is recorded.
4. Anything that changes the outside thing waits for a person to approve it. **Not taken here**: see [not in this design](#not-in-this-design).

## What changes for people

- **Whoever builds the app** lists what it needs in `app.json`: a name, a kind, read or read-and-write, and a sentence saying why.
- **An owner of the app** opens its page in Slice OS, finds **Outside access**, and answers each need by choosing the thing: one Google Sheet, picked from their own Drive, or one web address. Until then the app runs without it.
- **Everyone who can open the app** is shown, on its page, what it can reach and through whose account.
- **The people who run the app** find a record of every call under **Manage**.
- **A Slice admin** approves each web address, and can end any app's outside access at once.
- **Every other app** behaves exactly as it does today.

## Decisions

### Who decides

- **Only an owner of the app gives access, and only to something of their own.** _(proposed)_ An editor cannot, and no AI tool can: there is no `slice_app_*` tool for it, as for the outside model. Access to a Google Sheet goes through the Google account of the owner who gave it.
- **A web address also needs a Slice admin.** _(proposed)_ Whatever an app can see, it could send to that address. This is the same reasoning as the outside model, and the admin's choice is stored and recorded the same way.
- **Access belongs to the app and to one need, and outlasts a new version** while that need still has the same kind and asks for no more. A version that asks for more, such as write where it had read, pauses the access until the owner who gave it says yes again. _(proposed)_
- **Access ends** when the owner who gave it removes it, stops being an active member or stops being an owner of the app; when the app is deleted; when a Slice admin ends it; or when the outside service refuses. It is paused while the app is offline. Each is an Activity entry. _(proposed)_
- **One switch for all of Slice OS**, `OUTSIDE_ACCESS_ENABLED`, shipped as `"false"`. _(proposed)_
- **Apps in the shape only.** _(proposed)_ An older app with a `worker.js` has no `app.json` to state a need in. It moves to the shape first.

### What an app asks for

```json
"outside": [
  { "name": "recruits", "kind": "google-sheet", "access": "write", "why": "Adds each applicant as a row in the team's sheet." }
]
```

Up to six needs for one app. A need says nothing about which sheet or which address: that is chosen on Slice OS's own page by the owner, so an app's code, which nobody reviews, never sees the choosing and cannot change it. A [copy of the app](2026-12-07-app-copies-design.md#what-a-copy-carries) carries its needs and none of the answers.

### The two kinds to start with

**`google-sheet`: one spreadsheet.** _(proposed)_

- The owner picks the file with Google's own picker, on Slice OS's page. Slice OS asks Google for the `drive.file` permission, which Google lists as non-sensitive and which reaches only the files a person has picked for this application. So the narrowing is done by Google, not by Slice OS's own checks.
- It is asked for only at this moment, not at sign-in, which keeps asking for a name and an email address and nothing more.
- An app can read a range, add rows, and with write access change a range. Nothing else of the file, and nothing else in the Drive.

**`web`: one address.** _(proposed)_

- One `https` host, with an optional path it must start under. Read access allows `GET`. Write access also allows `POST`, `PUT`, `PATCH` and `DELETE`.
- The owner can store one secret header, such as an API key. Slice OS adds it to each call. It is never shown again, and never given to the app.
- Refused: any address of Slice OS or of another app, a bare network address, and a redirect that leaves the host.

Another kind is one more module with the same four parts: what a need of that kind may say, how an owner answers it, what operations it has, and how each is carried out.

### How an app's code asks

Server code only. A screen cannot ask: it goes through the app's `server.ts`, which decides who is shown what, as it does for the app's own data.

```ts
import { outside } from "@slice/server";

const sheet = outside("recruits");
const rows = await sheet.rows("Applicants!A2:F");
await sheet.append([[name, email, new Date().toISOString()]]);
```

Underneath, that is a call to `https://slice.internal/outside/recruits/...`, which the outbound Worker passes to Slice OS with what Slice OS itself said about the request: which app, for which member. Slice OS then checks everything again, every time: the app exists, the member is active and may open it, the access is live, and the operation is within read or write. Only then does it make the call, with a credential the app never sees.

| Status | Meaning                                                                               |
| ------ | ------------------------------------------------------------------------------------- |
| 200    | The answer, as JSON.                                                                  |
| 403    | No access has been given, it is paused or ended, or the person may not open the app.  |
| 429    | The app is asking too often.                                                          |
| 502    | The outside service could not be reached or refused. Its own words are not passed on. |
| 503    | Outside access is switched off.                                                       |

An app should work without it: every status but 200 means "carry on without it", as for the outside model.

**A request with no member is refused.** _(proposed)_ At an [open address](../../member-apps.md#pages-open-to-people-outside-slice) nobody is identified, so there is nobody to check. This rules out the outsider's form that writes straight to a sheet. It is the first thing to add next.

### What is recorded

One line per call: when, which app and need, which member's request caused it, read or write, what was asked in short ("added 3 rows", "GET /v1/items"), the status and the size of the answer. Never the content, and never the secret. Kept for 90 days. Shown under **Manage** to the app's owners and editors, to the owner who gave the access, and to Slice admins. _(proposed)_

### Limits

- 120 calls a minute for one need, counted by Slice OS.
- 1 MB in a request and in an answer, and ten seconds to answer.
- 10,000 cells in one read or one write of a sheet.
- Each call is one of the 50 an app's code may make while answering a request.

All four are _(proposed)_.

### Where the secrets are

Google's long-lived token and a web address's secret header are stored encrypted in Slice OS's database, under a key that is a Worker secret of Slice OS (`OUTSIDE_KEY`). Only Slice OS's own code reads them. The outbound Worker holds no secrets, as today. _(proposed)_

## What this does not prevent

- **Giving access is trusting everyone who can edit the app, now and later.** An editor can publish code that reads everything the access reaches and shows it to everyone who can open the app. Nobody reads that code first.
- **A web address with write access can carry out anything the app can see**: its own data, and the names and member IDs of the people using it. That is why a Slice admin decides.
- **Writes happen at once.** Nothing holds a change for a person to approve.
- **What comes back from outside is not checked.** If an app's tool passes it to a member's AI, it could carry instructions. Slice OS already tells every AI that what a member app returns is information, not instructions.
- **The record says what was asked, not what came back.**
- **Google's limits are shared.** Every app's calls count against one Google project.
- **The university may not allow it.** Members sign in with Google accounts, and many are managed by Syracuse. A university can stop an outside application from being given any Drive permission. Whether it does has not been checked, and it decides whether the `google-sheet` kind works at all.

## Not in this design

- **Holding writes for approval.** Cloudflare OS lets the app carry on against a simulated result and has the person approve afterwards. That is its hardest part to build, and Ivan asked for outside access, not for this.
- Access through each user's own account, not the owner's.
- Outside access from an app's open pages.
- More kinds: Slack, Notion, Gmail, Calendar.
- Sending email, and running on a schedule.
- A screen asking directly, and outside access for a skill.

## How it is built

| What                                     | Where                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Access given, and the record of calls    | A new migration with two tables, `outside_access` and `outside_calls`, applied through the [approved process](../../migrations.md)               |
| What a version asks for                  | `VersionRecord.outside` in `platform/src/membership/contracts.ts`; read from `app.json` in `platform/src/app-shape/rules.ts`                     |
| The commands                             | `memberapp.outside.give`, `.confirm`, `.end`, and `.allow` for a Slice admin, in `platform/src/membership/domain.ts`                             |
| The kinds                                | A new `platform/src/outside/`: `kinds.ts`, `google-sheet.ts`, `web.ts`                                                                           |
| Storing and sealing, and the record      | `platform/src/outside/access.ts`, `calls.ts`                                                                                                     |
| Answering an app's server code           | `platform/src/outside/for-apps.ts`, after `platform/src/history/for-apps.ts`; one more method on the private entry in `platform/worker/index.ts` |
| Passing the call on                      | `platform/outbound/index.js`, deployed after the release that adds the entry, as for the outside model                                           |
| Asking Google, on Slice OS's own address | `platform/src/outside/google-consent.ts`, beside `platform/src/membership/google.ts`                                                             |
| `outside()`                              | `platform/src/app-shape/server/index.ts`                                                                                                         |
| What an AI is told                       | `platform/src/member-apps/guide.ts`, and the sentence in `AGENTS.md` that says an app cannot call outside services                               |
| **Outside access** and the record        | The app's page (`platform/src/lib/member-about-view.tsx`) and **Manage**                                                                         |
| Switch, limit and secret                 | `OUTSIDE_ACCESS_ENABLED`, a rate limit beside `MODEL_LIMITER`, and `OUTSIDE_KEY`, in `platform/wrangler.jsonc` and the deployment guide          |

Three stages, each behind the one switch:

1. **A trial, before anything is built.** With a Syracuse-managed account and a throwaway Google project, give one application the `drive.file` permission for one sheet and read a row. If the university refuses, stage 3 is dropped or changed, and this design comes back to Ivan.
2. **The frame and the `web` kind.** Needs no Google.
3. **The `google-sheet` kind.**

Left to the builder: where on Slice OS's page Google's picker runs and what that page's content policy has to allow for it; the exact columns of the two tables; and whether the record is trimmed by a scheduled job or as it is written.

Needs the maintainer: the migration; the new secret; switching on the Sheets and Picker services and adding the permission to the consent screen in Slice's Google project; and deploying the outbound Worker.

## Checking it

- **With stand-ins for Google and for a web address**, every refusal: an editor or an AI trying to give access; a member who may not open the app; a member who is no longer active; access paused because a version asked for more; access ended because its owner left the app; a request with no member; write on read-only access; an address off the host; a redirect off the host; too many calls; too large an answer.
- **That a secret never leaves.** No answer, record, log line or error holds a token or a secret header.
- **On the live site**: stage 1's trial; then one app reading and adding to one real sheet, and one calling one real address, with the record checked against what happened. Then remove the owner from the app and confirm the next call is refused.

# Open pages: a chosen app can answer people outside Slice

Status: **Ivan approved this design as written on December 7, 2026. Nothing is built.** He first agreed to the outline: a Slice admin chooses the app, only addresses under `/open/` and `/api/open/` open up, nobody is identified there, the pages get a plain frame, and there are limits. Everything marked _(proposed)_ below was a recommendation he approved with the rest, including the two numbers that differ from the outline and the four additions the last section lists. The plan is [open pages](../plans/2026-12-07-open-pages.md).

## Why

Every address of a member app answers only a signed-in, active member who may open that app ([how it is kept safe](../../member-apps.md#how-it-is-kept-safe)). "Public" means every active member. That is right for a tracker or a directory, and it rules out a whole kind of tool: anything a recruit, a client or an event guest has to use.

Ivan asked for the first of these on December 7, 2026: a form builder. A member builds a form, shows its QR code on a slide, and the people in the room fill it in on their phones. Today each of them would land on Slice's sign-in page.

Hosting the form somewhere else is no answer. A member app cannot call another site, so the screen where the member reads the responses could never fetch them.

So this is a change to Slice OS, and it gives up a sentence the safety of member apps has rested on: "every request is checked". This design says exactly where that stops being true, who decides, and what is left unprotected.

## What changes for people

- **A Slice admin** finds **Open pages** on an app's page in Slice OS, beside **Outside model**, and switches it on or off for that app.
- **The people who run the app** put the screens meant for outsiders in a folder named `open/`. They can build and try those screens before any admin has allowed the app; until then only members who may open the app get in.
- **Someone outside Slice** opens `https://<id>.sliceos.app/open/<screen>`, from a link or a QR code, and gets that screen with no sign-in. Every other address of the app still sends them to sign in.
- **Every other app** behaves exactly as it does today.

## Decisions

### Who decides

- **A Slice admin, app by app.** _(Ivan)_ Nobody else can switch it on: not the app's owners, not an editor, not an AI. Any member can publish an app with no review, so "the app says it is open" would let any member put a page on Slice's address in front of the whole web.
- **The choice is about the app, so it outlasts a new version.** _(proposed)_ It is stored on the app as `openPages: { by, at } | null`, changed by a command `memberapp.open { id, allow }`, and recorded in Activity as "Changed whether _app_ has pages open to people outside Slice". This copies the Outside model allowance (`modelAccess` and `memberapp.model` in `platform/src/membership/contracts.ts` and `domain.ts`), including its refusals: 403 for anyone but a Slice admin, 400 for a skill.
- **Everyone who can see the app's page is told.** _(proposed)_ The page says either "People outside Slice can open this app's pages under /open/" or that they cannot, and Manage lists it with the app's other facts. Only a Slice admin is shown the switch.
- **One switch for all of Slice OS.** _(proposed)_ `OPEN_PAGES_ENABLED` in `platform/wrangler.jsonc`, like `MEMBER_APPS_ENABLED`. While it is not `"true"`, no app answers an outsider whatever its own setting says. It ships as `"false"`, and Ivan turns it on after the live check below.

### What opens

Three kinds of address, and only at an app a Slice admin has allowed. _(proposed)_

| Address               | What answers                                                                 |
| --------------------- | ---------------------------------------------------------------------------- |
| `/open` and `/open/…` | The app's files under `open/`, and in the app format its open screens        |
| `/api/open/…`         | The app's server code, told that nobody is identified                        |
| `/__slice/kit/1/…`    | React, the kit and Slice's look, which are already public in this repository |

Everything else stays for members: every other screen and file, `/api/…` outside `/api/open/`, the lists under `/api/data/`, the app's tools, its icon, and all of `/__slice/` but the kit (who is signed in, profiles, the organization, the history, counting).

- **The address says which side a thing is on.** A person reading an app's code, or a Slice admin deciding whether to allow it, can tell what an outsider reaches by looking at one folder and one prefix. A flag on each screen or each route would be easier to get wrong and harder to check.
- **An outsider is always given the live version.** A preview is shown at an open address only to a signed-in owner or editor, as at every other address. An app that is offline, deleted or has never been live answers an outsider as if no admin had allowed it.
- **Nothing is counted.** An open page is never given the script that counts a member's time in an app, whoever opens it, so an outsider's browser reports nothing to Slice OS.
- **An app that is not allowed tells an outsider nothing new.** The request is treated exactly as today: sign-in for a page, 401 for anything else. An outsider cannot tell an app that is not allowed from an address no app has.

### Nobody is identified

- **Server code is never told who is asking at `/api/open/`**, even when the visitor is a signed-in member. _(Ivan agreed to the rule; the header is proposed.)_ Slice OS removes the four identity headers, every cookie and credential as it does today, and sets `X-Slice-Outside: true` in place of the member's ID and name.
- **The same is true before an admin allows the app.** A member trying an open screen is let in because they may open the app, and the server code is still told "outside". So the switch changes who gets in and nothing about how the code behaves, and what a member tried is what an outsider will get.
- **Nothing about the visitor is passed on.** _(proposed)_ From the browser's request, server code is handed the method, the address, the body and three headers: `Content-Type`, `Accept` and `Accept-Language`. It is not handed the visitor's network address, which Cloudflare adds to every request, or anything else that could single a person out. The people who run an app should learn what an outsider typed into the page and no more.
- **A change is still accepted only from the app's own pages.** The existing rule stays: a request that changes something must carry the app's own address as its `Origin`, and another site's page may link to an open page but may not load or call it.

### The app format

For an app in [the shape](../../member-apps.md#the-app-shape): _(proposed)_

- **Open screens are `open/<name>.tsx`.** `open/form.tsx` is at `/open/form`, and `open/home.tsx`, if there is one, is at `/open`. Any other file under `open/` is a part, a picture or data for those screens, and `open/app.css` is their stylesheet.
- **Open code imports only open code.** A file under `open/` may import `react`, `@slice/kit` and files under `open/`. The build refuses anything else with the file and the line, as it refuses any other import it does not allow. A member screen may import from `open/`, so the builder's preview of a form and the form itself can share one part.
- **Slice OS writes a second page and a second entry**, `open/index.html` and `open/app.entry.js`, which load the open screens and nothing else. The member side's entry is never served to an outsider, so no member screen's code is either. An app with no open screens gets neither file.
- **A plain frame.** _(Ivan)_ The entry hands the open screens to a new `startOpen()` in the kit. It draws the screen in Slice's look with no bar, no sections and no links into Slice OS, and it asks Slice OS nothing: no `/__slice/me`, no counting.
- **One line at the foot.** _(proposed)_ `startOpen()` ends every open page with "A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here." The app's own code shares the page and could hide the line, so it is a courtesy to the visitor and not a protection.
- **What the kit does on an open screen.** `useStored()`, `useScreen()`, `go()`, `Link` and the components work. `useMe()`, `usePerson()`, `useData()` and `track()` are for members: on an open screen they answer as "nobody" without asking Slice OS. An open screen talks to its app with `fetch("/api/open/…")`.
- **Server code.** In `server.ts` an address under `/api/open/` is declared like any other: `"POST /api/open/answers": …`. It is run with `outside: true`, no person, the app's database, and the app's lists as the app itself: the lists' rules are about members and name no outsider, so the route's own code decides what an outsider may read or add. An entry added this way records `outside` as who added it. A request marked outside reaches only `/api/open/` routes; the lists under `/api/data/` and the app's tools refuse it.

An app from before the shape follows the same rule with its own files: what it publishes under `open/` is served to outsiders, `open/` answers `open/index.html`, and its `worker.js` reads `X-Slice-Outside` on requests under `/api/open/`.

### Limits

_(proposed; the numbers are judgments, kept in one place in the code)_

| What                                       | Limit             | When it is passed                               |
| ------------------------------------------ | ----------------- | ----------------------------------------------- |
| One outside request that changes something | 64 KB             | 413                                             |
| Changes through `/api/open/`, per app      | 120 a minute      | 429, "try again in a minute"                    |
| Reads through `/api/open/`, per app        | 600 a minute      | 429                                             |
| Changes through `/api/open/`, per app      | 5,000 a day (UTC) | 429, "this page has taken all it can for today" |

- **The limits are per app, not per visitor.** A room of people on one Wi-Fi network reaches Slice OS from one network address, so a limit per address would refuse the very room a QR code is shown to. Slice OS's sign-in limit was raised to 60 a minute for the same reason (`AUTH_LIMITER` in `platform/wrangler.jsonc`).
- **The price of that:** one person sending junk can use up an app's minute, or its day. The form is then closed to everyone until the limit passes. The limit protects Slice OS and the app's database; it does not protect the form's owner from a nuisance.
- **The daily limit bounds what junk can cost.** Without it, the minute limit alone allows about 170,000 changes a day, each up to 64 KB, into a database nobody is watching. With it, the worst day is about 320 MB.
- **How.** The two minute limits are a Cloudflare rate limit binding keyed by app, like `MODEL_LIMITER`. Cloudflare counts those per location and approximately, so they are a brake, not an exact count. The daily limit is a count per app and day in Slice OS's own database, changed in one statement, which needs a migration.
- **Search engines are told not to index** an open page (`X-Robots-Tag: noindex, nofollow`). The browser rules on every answer are unchanged: an open page loads, calls and posts only to its own address and cannot be framed.

### What an app's page should say

_(proposed)_ The builder's guide (`slice_app_guide`) tells an AI that builds open screens to:

- say on the open page who is collecting what and why, and ask for no more than the purpose needs;
- never ask for a password or anything that signs a person in anywhere;
- keep what a person typed when a submission is refused for pace, and say plainly to try again;
- put anything not meant for every visitor behind an ID that cannot be guessed, since an open address has no other lock;
- tell the member that a Slice admin has to allow the app before outsiders can open it.

## What this does not prevent

- **A member's page, on Slice's address, in front of anyone.** Whoever can edit an allowed app can publish any open page, in any later version, and nobody reads it first. It could imitate a sign-in screen and keep what is typed in the app's own database. What stands against that is the admin's choice of app and of the people on it, the record of every version and who made it, the line at the foot, and a switch that closes the app's open pages at once. It is not a technical wall. An admin who allows an app is trusting everyone who can edit it, now and later.
- **Junk.** There is no check that a visitor is a person. Cloudflare's check loads from Cloudflare's site, and an app's page may load nothing from another site. Slice OS could later put a check of its own in front of open pages; until then an open form will collect some junk.
- **What outsiders hand over.** Names, email addresses and whatever else a form asks for sit in the app's database, where its owners and editors can read and export them, and where a Slice admin can too. Slice OS does not look at it, limit it or delete it on a schedule.
- **Finding the app.** An allowed app's open addresses can be found by anyone who guesses or is sent them. Asking search engines not to index a page is a request.
- **Cost.** Each call to `/api/open/` runs the app's Worker, which Cloudflare bills by use. The limits above bound it at roughly 870,000 reads and 5,000 changes a day for one app.

## Not in this design

- The form builder itself. It is a member app with a design of its own, and the first user of this.
- A check that a visitor is a person, limits per visitor, and counting visits to open pages in Manage.
- Email to an outsider, and anything that would let an outsider sign in or come back as the same person.
- Opening anything of Slice OS's own: the launcher, profiles, the directory, the history.

## How it is built

Where the work is, for whoever plans it:

- **The door.** `platform/src/member-apps/front-door.ts` decides, before it asks who is signed in, whether the address is one of the three kinds above. If it is, it loads the app; if the app is allowed, live and the global switch is on, it answers without an identity. Otherwise it falls through to today's code unchanged, which is what keeps every other app, and every other address, exactly as it is. The tests in `front-door.test.ts` gain a case for each row and each refusal in this document.
- **Who is asking.** `platform/src/member-apps/asking.ts` gains the outside form of `setAsking`, which builds the headers from nothing instead of removing some.
- **The allowance.** `contracts.ts`, `domain.ts`, the app's page (`platform/src/lib/member-about-view.tsx`), Manage (`app-manage-panel.tsx`), Activity (`membership/overview.tsx`) and what the builder's tools report (`member-apps/info.ts`), each beside the Outside model's line.
- **The format.** `platform/src/app-shape/`: `rules.ts` (open screens and their addresses), `build.ts` (the import rule, the second page and entry), `page.ts`, the kit (`startOpen`, and the hooks that answer "nobody"), and `server/index.ts` (routes under `/api/open/`, and refusing an outside request everywhere else). The kit's built files are committed, so `pnpm kit:build` runs in the same pull request.
- **Limits.** A new rate limit binding and the global switch in `platform/wrangler.jsonc`, and a migration for the daily count ([migrations](../../migrations.md)).
- **Words.** [Member apps](../../member-apps.md) gains a section and loses "every request is checked" as an unqualified claim; [making an app](../../building-an-app.md), the [security review](../../security-review.md), the [data boundary](../../data-boundary.md) and the builder's guide (`member-apps/guide.ts`) say what is now possible and who decides.

Before release, check that no live app already has a file under `open/` or answers an address under `/api/open/`. Such an app would find its members treated as outsiders there. One app has server code today.

It can go in as two pull requests, the second on top of the first: the door, the allowance and the limits, which is enough for an app from before the shape; then the app format. Each merge releases Slice OS, so each needs Ivan's go-ahead, and the global switch stays off until both are in.

## Checking it

An app's server code cannot run on a developer's computer ([server code and a database](../../member-apps.md#server-code-and-a-database)), so the tests cover what Slice OS does around it, and the rest is checked on the live site with a made-up app before the global switch is left on:

1. With the app not allowed, in a browser that is not signed in: `/open/…` leads to sign-in, and `/api/open/…` answers 401.
2. A Slice admin allows it. The same browser gets the open screen, can send to `/api/open/…`, and is still sent to sign in at `/`, refused at `/api/data/…` and at `/__slice/me`.
3. The server code is told `X-Slice-Outside: true` and no member, both for the outsider and for a signed-in member, and is not handed the visitor's network address.
4. A member who is not a Slice admin cannot switch it on, in the page or by sending the command.
5. The 121st change in a minute is refused with 429, and the page says to try again.
6. Taking the allowance back, taking the app offline, and turning the global switch off each close the open pages on the next request.
7. A phone on mobile data opens an open page from a QR code and submits.

## What changed from the outline

Ivan was shown "60 writes a minute and 5,000 a day per app". This document proposes **120 changes a minute**: a QR code on a slide can bring most of a room's answers inside one minute, and 60 would turn people away at a normal info session. It also adds a limit he was not shown, **600 reads a minute**, because each read runs the app's Worker. The daily limit is as he saw it.

Four things here were not in the outline at all and are his to accept or strike: the line at the foot of every open page, the one switch for all of Slice OS, withholding the visitor's network address from an app's code, and letting members try open screens before an admin allows the app.

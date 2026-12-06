# Membership administration

Slice's own Google sign-in proves who signed in: any Google account with a verified email, held in a 30-day Slice session cookie. A session lasts 30 days from sign-in and is not extended by use, on the server as well as in the browser. **Sign out** ends the session on this browser; **Sign out everywhere** ends the person's sessions on every browser and device. Expired sessions are deleted from the database the next time anyone signs in. Signing in grants nothing by itself: new people are pending until an administrator approves them. An invitation, the owner seat or an existing member's record is claimed by email only when Google manages the address (a Gmail address, or a Workspace account whose hosted domain matches the address); otherwise sign-in is refused with a message to use the invited account. Slice OS's private D1 database determines what that person can do. This release supports one organization, Slice Consulting.

## Member workflow

- A person signs in with a verified email and selects **Continue** to create their profile. Unknown people are **Pending approval**, with access only to their own profile.
- An administrator selects **Organization → Members**, chooses the person, assigns an access level, and changes their status to **Active**.
- Alternatively, an administrator uses **Add member** with an email and access level. The person is **Invited** until they sign in with that exact email. Share the app URL yourself; this release does not send invitation emails.
- **Access levels** groups organization permissions (viewing the directory, managing members, editing levels, viewing activity) under names your team chooses. App access is not set here; see [App access](#app-access). Every member has one base level. Editing a level affects all members assigned to it.
- A member can also have individual **Allow** and **Revoke** organization permissions. Revoke wins over both base permissions and individual allows.
- **Suspended** members retain their profile record but receive no organization permissions. Server checks use current database state on every request; an old sign-in token does not restore access. Suspending someone, or returning a member to Pending, also signs them out of their browsers and disconnects the AI apps they approved, so neither comes back if they are reinstated: they sign in and connect again. The suspension is saved first. If disconnecting their apps then fails, the screen says so; save the member again to retry.
- **Remove member** deletes a person's record, signs them out of their browsers and disconnects the AI apps they approved. Their apps are disconnected first; if that fails, the person is not removed and the screen says to try again. It is for clearing out people who should not be listed, such as someone who asked to join by mistake. It is not a ban: anyone with a Google account can ask to join again and will be Pending. To keep someone out, use **Suspended**. Nobody can remove themselves, only a Slice admin can remove a Slice admin, and a delegated administrator cannot remove someone whose access exceeds their own. The removal and the removed record are kept in **Activity**. AI apps the person connected stop working on their next request, because every request reloads membership; their stored connections are not deleted and lapse on their own.
- **Slice admins** have all permissions. In the code and the database this is the member's `owner` flag; on screen it is called **Slice admin**, because "owner" on screen means an owner of one app (see [App access](#app-access)). Only a Slice admin can make someone a Slice admin, change a Slice admin, or change their own access. At least one active Slice admin must remain.
- Delegated administrators cannot grant permissions they do not hold or modify members whose effective access exceeds their own. That comparison counts organization permissions only, so an administrator can suspend or remove someone who owns, edits or was added to an app the administrator is not in. They cannot edit their own base access level.
- **Activity** records membership and level changes. Only members with `audit.read` may see these records, which contain personal information. The Activity screen, on the **Platform** page, shows 50 entries at a time, newest first, with **Show older activity** for the rest. People's edits to their own profile are recorded too but left out of the list unless **Include profile edits** is ticked, so they cannot crowd out administrative changes.
- **Limits on changes.** One person can make 30 membership changes a minute (the `WRITE_LIMITER` binding in `platform/wrangler.jsonc`, counted per person, not per network address) and save 20 profile edits a day. Saving a profile without changing it records nothing. Past a limit the app answers 429 with a message saying when to try again.

## A member's account

The account page (`/account`) is about the person only, and has two screens, each a tab: **Overview**, where it opens, and **Profile** (`/account#profile`), where a person changes their details and picture. For one day, December 5, 2026, the two were one long page; the maintainer asked for them apart again the same day. It is reached from the person's name at the foot of the side bar, and **Sign out** is at its top.

Until December 5, 2026 the account page also held the firm's screens as tabs. They moved ([where things are](#where-the-firms-screens-are)), and an address from before the move, such as `/account#members`, leads to the screen's new place.

- **Overview** is what Slice already knows about the person: how many apps they can open, own and were given, when they joined, what they said about themselves, the apps they own, and their own last 20 actions (what and when, taken from the activity record; signing in is left out). It also shows the position Slice assigned them for the semester it is now, and the team of each project they are on. It also shows their own use of apps over the last 30 days: how many they used, for how long, and each one with how often and how long (see [App use](#app-use)).
- **Profile** is where a person says who they are: name, **Role** (their role at the firm, once called job title), phone, the semester they joined the firm, university, school, major, year, graduation semester and up to 20 skills. Email comes from sign-in and cannot be typed. Once Slice has assigned them a position for the semester it is now, that position is their role and the field cannot be typed in; what they wrote before is kept and comes back in a semester with no position. **Your history at Slice** lists every position and every project team they have had, by semester.

### Where the firm's screens are

The side bar links to two more pages, each only for someone who is shown something on it. What a person is shown is decided by the server from their permissions, exactly as before; the pages only choose what to draw (`platform/src/membership/places.ts`).

| Page             | Address         | Screen                 | Its place in the address  | Shown to someone with                                 |
| ---------------- | --------------- | ---------------------- | ------------------------- | ----------------------------------------------------- |
| **Organization** | `/organization` | Positions and projects | `#positions-and-projects` | `members.read`, `members.manage` or `projects.manage` |
|                  |                 | Members                | `#members`                | `members.read` or `members.manage`                    |
| **Platform**     | `/platform`     | Access levels          | `#access-levels`          | `levels.manage`                                       |
|                  |                 | Activity               | `#activity`               | `audit.read`                                          |

A person's own access level, individual permissions and status are set on that person, under **Members** on Organization. The levels themselves are defined on Platform. Someone who opens either page by its address without being shown anything on it is told so and nothing else. A member's **AI connections** are on the page about connecting an AI ([Connect your AI](connect-your-ai.md)), reached from the AI button at the foot of the side bar.

**Who sees what a person said.** Other members see a person's name and role, as before. Phone, studies, semesters and skills are shown to the person and to Slice admins, and to nobody else: the server takes them off the record it sends anyone who manages members without being a Slice admin, and off the entries of the **Activity** screen for anyone who is not a Slice admin. They are stored with the member's record in D1 and are never in the repository.

## Profiles

Every person has a profile page at `/people/<their member ID>`. It is a second way of showing what the membership view already tells the viewer: the page asks the server for nothing new, so nobody learns from a profile what they could not already see.

- **What is on it.** The person's name, their role (the position Slice assigned for the semester it is now, or what they wrote), the apps and the [skills](skills.md) they own that the viewer can also open, and their positions and client project teams as far as the viewer is told them (see [Positions and projects](#positions-and-projects)). An app or skill the person started says so. Apps and skills the viewer cannot open are left out, so a profile never reveals that a private one exists. A skill's card and its page lead to its owners' profiles, as an app's do.
- **What only some viewers see.** The email address and the month the person joined are shown to the person and to whoever manages members. Phone, studies, semesters and skills are shown to the person and to Slice admins, under the rule above. Someone who is pending, invited or suspended has a profile only for the people who manage members, with a label saying so.
- **Whose profile a person can open.** Their own; anyone in the member directory, for someone who can see it (`members.read`, which the Member level has); the owners of any app they are on, whose names they are already told; and anyone named beside a position or on a project team they are told about, which without the directory is their own teammates. For anyone else, and for an address that is nobody, the page says **Profile not available** and does not say which it is. Signed out, the page offers sign-in and names nobody.
- **Where it is reached from.** The owner icons on an app's card in Slice OS; the names after **Owned by** in an app's Details and on its page; a row of the **Members** screen on Organization (for someone who manages members, **View profile** above the member's settings); and a name on the **Positions and projects** screen. A person's own profile has **Edit profile**, which opens **Your profile** in their account.

**Owners on an app's card.** Each card shows its owners' pictures in its lower right corner: up to three, then a count of the rest. An owner with no picture is shown as the first letter of their name. Pointing at an icon or moving keyboard focus to it says who the person is, their role, and whether they started the app; the icon opens their profile. The owner who started an app a member made is listed first. A built-in app records nobody as having started it, and an app with no named owner shows no icon. Owners are told to the same people as before: someone who can see the member directory, or who is on the app.

**A person's picture** starts as the one on their Google account and is theirs to change. Slice OS keeps its own copy, so a page loads pictures from Slice OS and nothing from Google.

- **The first time.** When someone with no picture signs in, Slice OS fetches the picture on their Google account, at 256 pixels square, and stores a copy (`src/membership/google.ts`). Someone new, or invited and not yet joined, has no record to put it on, so sign-in holds the picture's address in a cookie (`__Host-slice_photo`, 30 days, readable by the server only) and the copy is made when they ask to join. Only an `https` address on `lh3` to `lh6.googleusercontent.com` is ever fetched. This happens once: a later sign-in never changes a person's picture, whatever is on their Google account by then. Sign-in never fails over a picture; if Google's could not be had, the next sign-in tries again.
- **Their own.** On **My profile** a person adds or changes their picture, or removes it. The browser cuts what they choose to its middle square and makes it a 256 pixel JPEG before sending it. Slice OS accepts a JPEG, PNG or WebP of up to 512 KB, told by how the file begins, never an SVG. A removed picture stays removed: sign-in does not put Google's back. A person can change it ten times a day, and not while suspended.
- **Where it is kept and answered.** In the `APP_FILES` store beside the files of apps and skills, under names that begin `_people/photo/`, which no app or skill can have. The member's record holds the picture's name: 32 characters chosen at random. It is answered at `/api/photos/<name>` to anyone signed in, as data a browser may keep and never as a page. The name is what keeps a picture among the people it is for: the server tells it only to the people it tells the person's name. An old picture is deleted when it is replaced or removed, and when the person is removed.
- **Who sees it.** Whoever is told the person's name: with an app's owners, in the member directory, and beside a position or on a project team, under those rules and no others. It is on cards, on profiles, in the **Members** list and beside the person's own name in the header.
- **In the history.** The picture sign-in gives is recorded as `member.photo`. A person's own change is `profile.photo`, which is in their recent activity and is left out of the access history unless profile edits are asked for.
- **Limits.** Someone who has not signed in since pictures were added has none until they do (a session lasts 30 days) or until they add one. Nobody can set another person's picture, a Slice admin included. A picture that does not load is replaced by the person's letter.

Pictures: [docs/images/people](images/people/README.md).

## App use

Slice counts how often each person uses each app and for how long, so a person can see it on their own **Overview**. It is kept as one row per person, app and day in the `app_usage` table (migration `0014_app_usage.sql`): a count of uses, a number of seconds and the time of the last sign of life. Nothing else is kept: no page, no address, no device and nothing a person typed.

- **A use** is opening one of an app's pages after leaving the app alone for 30 minutes or more. Moving between an app's pages is one use, not one for each page.
- **Time** is counted while an app's page is showing in front of the person and they have touched it in the last two minutes. The page says so every 30 seconds, and once more when it is put away. Only the server's clock is used and a gap longer than 90 seconds counts for nothing, so a page can never add more time than has passed.
- **Built-in apps** are counted when their page is shown (`/apps/<id>`), and report from the bar every one of them has. **Member apps** are counted when the launcher serves one of their pages, under the app's bar on Slice OS or at the app's own address, and report through a small script the launcher adds to the end of each page it serves there, from its own part of the address (`/__slice/seen.js`, reporting to `/__slice/seen`). The script shows nothing, reads nothing from the page and sends no content. It is the one thing the launcher adds to a member's page.
- **Who sees it.** Only the person it is about, on their own Overview. It is not sent to an app's owners, to people who manage members, or to Slice admins, and it is in no AI tool. It is not in the **Activity** record. Someone with access to the database itself could read it, as with everything Slice stores.
- **When someone is removed**, what was counted about them is deleted.
- **Until the migration is applied**, nothing is counted and the Overview shows none; apps open exactly as before. Counting never stops an app from opening: a failure to record is logged by kind only and ignored.

## Positions and projects

Slice records two things about where a person stands at the firm, one semester at a time. Neither gives any access: access still comes from a person's level and each app's settings.

- **A position** is one of Executive Board, Executive Council, Project Manager, Junior Project Manager or Consultant, held for one semester. A board or council position carries an office, such as "VP of Finance". A person can hold more than one in a semester, such as a council member who also consults. Positions are kept in the member's own record, so they need no table.
- **A project** is the work for one client in one semester, with its team: each person is on it as project manager, junior project manager or consultant. The same client in another semester is another project, so an earlier team stays on record. Projects are in the `projects` table (migration `0013_projects.sql`).

**Who assigns them.** Anyone with the **Assign positions and project teams** permission (`projects.manage`), which every Slice admin holds and which an access level or an individual grant can give to someone else, such as the officer who staffs projects (the permission also shows them the member directory, since they have to see who there is to assign). A person has to be a member first: add someone who has not signed in under **Members**, and they can be given a position and a team before they ever sign in. Until someone has signed in, whoever manages members can set the name they are listed under, on their row under **Members**; after that the name is theirs to change. Every assignment is in the **Activity** record.

**The board.** For someone who assigns them, the **Positions and projects** screen is a board for the semester they pick: the firm's people in a list on the left (searchable, split into **Not placed yet** and **Placed**), and on the right a card for each of the five positions and one for each client's team. What a change does is worked out in `src/membership/board.ts` and sent with the same commands as before (`position.assign`, `position.remove`, `project.save`), so the server's rules are unchanged.

- **Dragging.** A person dragged from the list onto a card is added there and keeps whatever else they hold. A person dragged from one position to another, or from one team to another, moves. Between a position and a team nothing is taken away, because a person has both. A row is picked up by its grip or its name.
- **The office.** A drop on the Executive Board or the Executive Council opens a pop-up that asks for the office before anything is saved. It can be left blank.
- **On a team.** Someone joining a team is its project manager when it has none, else a consultant; moved from another team they keep what they were. What a person is on a team is changed on their row.
- **Without dragging.** **Place** beside a person, and **Move** on a row, open a pop-up with the same choices: where, the office or the role, **Also for** the next semester (for an office held all year), and whether to keep where they were. It is what a keyboard and a phone use; dragging is for a mouse.
- **Undo.** Every drop saves at once and the board says what it did, with **Undo** for that change. Undo is offered until anything else changes the membership. A move is two changes, sent with the one that adds first; if the second is refused the person is in both places and the page says only part was saved.
- **Earlier semesters.** A semester before the current one opens as a record, the way a reader sees it, with **Edit this semester** for someone who has to correct it.
- **Two people at once.** A change made on a page that is behind someone else's change is refused with "Membership changed. Reload before saving." Nothing is overwritten.
- **Limits.** One person is placed at a time. Adding a client's project and removing one (which still asks first) are a form and a button, not drags.

In the list of people, someone who is shown emails sees the email under the name of anyone not placed yet, and a person still under the placeholder name "Member" is listed by their email.

**Who sees them.** A member who can see the member directory (`members.read`, which the Member level has) reads everyone's positions and every team on that tab, by name: the same cards, without the list of people and with nothing to drag or change. A position nobody holds is left out for a reader. Someone without the directory is told only their own positions and the teams they are on, with their teammates' names. A suspended person is listed for nobody, and a removed person is taken off every team. No email, phone or other detail is shown through positions or teams.

**Semesters.** The semester "now" is worked out from the date in round terms: Spring until the end of May, Summer until the middle of August, Fall after that.

**Until the migration is applied.** The code is released before `0013_projects.sql` is applied to production ([migration policy](migrations.md)). Until it is, positions work in full, there are no projects, and adding one is refused with "Projects cannot be saved yet."

## Organization role versus base access level

The account shows the effective **organization role**, separate from the **base access level** in the member editor. An active member with the `owner` flag appears as **Slice admin**. That flag grants all permissions, regardless of whether the base level is named Member. The first Slice admin was intentionally bootstrapped with that base level; that name never limited their authority.

An ordinary active Member has only `members.read` by default: they can browse the limited directory, but cannot manage members, change levels or see activity. Explicit permissions can grant additional access. A member with `members.manage` or `levels.manage` appears as **Membership admin**, while an audit-only delegate appears as **Activity reviewer**. The label describes effective access; it does not grant it. Custom level names are not security roles, and renaming a level does not change its permissions. Pending/suspended members have no organization access.

If an account unexpectedly has administrative access, inspect its ownership flag, base level permissions and individual Allow/Revoke settings. Do not infer authority from the level name alone. Server checks remain authoritative; hiding a button is insufficient. Changing these labels does not promote accounts or modify production membership data.

## Production activation checklist

Sign-in is Slice's own Google sign-in (design: [in-app sign-in](superpowers/specs/2026-11-05-in-app-sign-in-design.md)). It replaced Cloudflare Access on November 5, 2026. Each step below changes production and needs maintainer authorization.

1. **Google OAuth client.** In Google Cloud, create a Web application OAuth client with the authorized redirect URI `https://sliceos.app/api/auth/google/callback`. Put its client ID in `GOOGLE_CLIENT_ID` in `platform/wrangler.jsonc` through a reviewed PR. Set the secret yourself with `pnpm --filter @slice/launcher exec wrangler secret put GOOGLE_CLIENT_SECRET`, never in Git or chat. Until both exist, sign-in fails closed with "Sign-in is not set up yet". The consent screen's audience must be **External** so accounts outside Syracuse's Workspace can sign in. Slice asks only for `openid email profile`, so a Testing-status app needs no test-user list.
2. **Database.** Apply migrations to the private `slice-membership` database: `pnpm --filter @slice/launcher exec wrangler d1 migrations apply slice-membership --remote`. `0002_sessions.sql` adds the `sessions` table and `0003_session_email_managed.sql` records whether Google manages each session's address. Check the target account before confirming.
3. **First Slice admin (new environments only).** Set the singleton organization's `owner_email` to the confirmed, normalized email with a private operator SQL file and `wrangler d1 execute`. Guard it with `owner_claimed = 0` and an empty members table. Never derive ownership from whoever visits first, and keep real emails and that SQL out of Git.
4. **Release.** Deploy through the normal pull-request gate. The post-deploy check accepts both the Access redirect and in-app sign-in, so this works before and after Access is switched off.
5. **Switch off Cloudflare Access.** In Workers & Pages → slice-launcher → Settings → Domains & Routes → `workers.dev`, disable Cloudflare Access, then delete the Access application. Existing members are moved from their old Access identity (`LEGACY_ACCESS_ISSUER`) to their Google identity on their first Google sign-in, with an audit record.
6. **Verify with real accounts.**
   - The Slice admin signs in and keeps full access.
   - A second existing member signs in and keeps their access.
   - A new person starts pending.
   - A personal Google account using a member's Syracuse address is refused.
   - Approval, revocation, suspension with an existing session, and Sign out all work.
   - Direct API requests without a session are denied.
   - Do not claim activation from synthetic tests.

**Access leftovers.** Access was switched off on November 5, 2026, and the production checks no longer use the `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` service token. Delete those two secrets from the GitHub `production` environment and revoke the `slice-launcher-ci` service token in Cloudflare. Keep `LEGACY_ACCESS_ISSUER` until every member has signed in with Google once.

**Rollback.** Releases before PR #62 expect Access identities and fail closed without Access, so rolling back past it means re-enabling Access and restoring members' previous subjects by hand; the rollback workflow's checks refuse those targets. Members already moved to Google identities would need their previous subjects restored from the audit history.

The D1 database ID and application code may be public. Member records, session tokens, the Google client secret and operator bootstrap data must remain private.

## Local verification

Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `pnpm smoke:launcher`. Integration tests create disposable Miniflare D1 databases and synthetic signed identities. They exercise pending enrollment, invitations, approval, directory privacy, stale writes, audit rollback, suspension, wrong-audience tokens, forged tokens, service tokens, request size, and same-origin writes.

For local Wrangler storage, run `pnpm --filter @slice/launcher exec wrangler d1 migrations apply slice-membership --local`. Without `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, sign-in fails closed with a clear message; there is no development identity shortcut. The deployed route has no unsigned test-user header or first-visitor owner mode.

## Future apps and recovery

Registering a module in `platform/apps/<id>/app.json` creates an `app.<id>.open` capability plus its declared action permissions. The platform verifies identity, loads current D1 membership, and checks that capability before invoking either an app page or API. Apps use the existing Slice session, origin, membership administration and deployment. Action-specific rules use `context.requirePermission("records.edit")` for declared actions. Membership is reloaded on every request; pages are dynamic and API responses are private/no-store. Applications must still validate their own domain data and enforce resource ownership.

New apps are not automatically accessible to ordinary members: a new app is private with nobody added, so only Slice admins can open it until someone edits its settings. Active Slice admins receive all registered capabilities. Pending and suspended members cannot enter apps.

## App access

Who can open an app, who can change it and who owns it is set in **Settings**, behind the three dots on its tile in Slice OS, and on the app's own page at `/about/<id>`. An app a member made also has **Share** in [its own view](member-apps.md#the-workspace), which opens the same settings. The page shows the app's guide to everyone who can open it and a **Manage this app** section to its owners. Design: [app access](superpowers/specs/2026-11-18-app-access-design.md).

- **Public or Private.** A public app is open to every active member. A private app is open only to the people named on it, and to Slice admins, who can open and manage every app. Wherever an app is called Private, hovering, focusing or tapping the word says so. Pending, invited and suspended people open nothing; an invited person added to an app gets it once they sign in and are active.
- **A new app starts Private with nobody added.** Only Slice admins can open it until its settings are saved.
- **Three roles.** Each person named on an app has one role, chosen in their row of the **People** list. Each role includes the ones before it.

  | Role   | Open it | Change its code, choose which version is live | Share it, make it Public, take it offline, delete it |
  | ------ | ------- | --------------------------------------------- | ---------------------------------------------------- |
  | Viewer | Yes     | No                                            | No                                                   |
  | Editor | Yes     | Yes                                           | No                                                   |
  | Owner  | Yes     | Yes                                           | Yes                                                  |

- **Owners.** An app has zero or more. An owner can switch Public and Private, add and remove people, change anyone's role, and tick viewers' extra powers. That includes making another owner and removing themselves. An owner holds all of their app's permissions and has no say over any other app, over members or over access levels.
- **Editors.** Only an app a member made can have editors, because only those have code that is changed on Slice; a save that names an editor on a built-in app is refused. An editor sees the app's preview and its code, publishes versions (by hand or through their AI) and chooses which published version is live. An editor is told nothing about who the app is shared with.
  - **An editor can see and change everything the app has saved.** Someone who can change an app's code can make it do anything the app can do, so an editor also holds every extra power the app declares. The settings screen says this where the role is chosen.
  - **Only an owner puts an app live while nothing is live.** That covers an app's first version and an app an owner has taken offline. Otherwise "offline" would last only until an editor, or an editor's AI, next published. An editor can still publish a preview at any time, and an owner makes it live.
- **Viewers.** A viewer opens the app, with the extra powers an owner ticked for them.
- **Slice admins can manage every app**, named on it or not. They name an app's first owner when it has none, and can always step in if an owner leaves. Membership admins (`members.manage`, `levels.manage`) cannot change an app's settings.
- **Extra powers.** An app's `app.json` marks the permissions that come with access with `"withAccess": true`; everyone who can open the app holds those. Every other declared permission is an extra power an owner gives to named viewers with a tick box. Someone can hold an extra power in a public app; they are listed on the app for that reason.
- **One place.** Access levels and individual Allow and Revoke no longer carry app permissions. One left over from an earlier release grants nothing, and a save that includes one is refused. There is no per-person block inside a public app: to keep someone out of an app make it Private, and to keep them out of Slice suspend them.
- **What people see.** Slice OS shows a person only the apps they can open or work on. An app's **Details** says who owns it and what the person looking is on it. Someone who follows a link to a private app they are not on is told it is private and who owns it. Names of owners are shown only to people who can already see the member directory or are on the app; nobody is shown an email address they could not already see.
- **Opening to everyone asks first.** Switching Private to Public states how many active members, and how many invited people, it opens the app to before saving.
- **Records and limits.** Each change is recorded in **Activity** with the settings before and after. Changes count against the same 30-a-minute limit as membership changes and use the same "someone else saved first, reload" protection. Removing a member also takes them off every app.
- **AI apps follow at once.** `/mcp` reloads membership on every call, so someone taken off an app, or left out when it goes private, loses its tools on their next request.

Settings live in the `app_settings` table (migration `0010_app_settings.sql`). The code is released before the migration is applied: until then every app behaves as private with nobody added, and saving settings answers 503 "App settings cannot be saved yet." Apply the migration through the [approved process](migrations.md). Rolling the code back returns to the old level rules, under which nobody but Slice admins holds app access, so a rollback closes apps rather than opening them.

**How roles are stored.** One settings document per app holds `managers` (the owners; the name is from before the roles were renamed), `editors` and `people` (the viewers, each with their extra powers). Editors were added on November 29, 2026 without a migration: a document saved before then has no `editors`, which means nobody. A save from a page loaded before that release sends no `editors` and keeps the ones the app has. Someone listed more than once, which older settings allowed, has the highest of their roles, and the next save stores them once.

Email/identity changes and loss of the last Slice admin's sign-in require an operator recovery procedure with verified identity and an audit record. The normal UI does not let members rebind their identities. Changes use a global revision: if someone else saves first, reload and reapply your intended edit. This prevents a stale screen from overwriting a newer suspension or access change.

### Apps members made

A [member app](member-apps.md) has the same settings as a built-in app, with three differences. The person who creates it is its first owner, so it never starts with nobody. It can have editors. And it is shown to every member only after a Slice admin has agreed once: an owner who saves it as Public has asked, the app stays Private, and a Slice admin's save as Public is the agreement. A member is told about a member app only if they can open it or work on it. Member apps are in the `member_apps` table (migration `0011_member_apps.sql`) and are switched off until [configured](member-apps.md#switching-member-apps-on).

## Remote MCP clients

Consultants using the shared `/mcp` endpoint connect through Slice's own OAuth sign-in: their AI app opens the `/authorize` approval page, which uses their Slice session (signing in with Google first if needed), and they choose **Allow**. The grant carries their sign-in subject and email, so every request reloads current D1 membership. Suspending or revoking a member stops their connected apps on the next request, and members can disconnect apps under **AI connections** on their account page; no separate MCP role database or shared service login exists. Tools require app access plus their declared action, and calls recheck permissions immediately before dispatch. MCP does not enroll a new member; use the browser account/approval flow first. See [MCP setup and tool contracts](mcp.md).

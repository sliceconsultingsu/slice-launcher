# App copies: make your own copy of an app, and take the author's updates

Status: **Ivan approved this design as written on December 7, 2026. Nothing is built.** He asked for this after comparing Slice OS with Cloudflare OS, whose "blueprints" let a person stamp out their own copy of an app that still follows the original. He chose to skip the questions and asked for a design, so everything marked _(proposed)_ below was a recommendation, and he approved all of it with the rest. Its companion is [outside access](2026-12-07-outside-access-design.md); the two can be built separately, and this one goes first. The plan is [app copies](../plans/2026-12-07-app-copies.md).

## Why

A member app is one shared instance. Everyone on it uses the same screens and the same data, and only its owners and editors can read or change its code ([member apps](../../member-apps.md#the-workspace)).

That leaves three things a member cannot do today:

- **Take a tool that nearly fits and change it.** A project team that likes another team's tracker has to ask to be made an editor of that tracker, which changes it for everyone, or start from nothing.
- **Run a second instance with its own data.** One sign-up sheet per event, one tracker per client project.
- **Learn from an app that works.** A member's AI builds a better app when it starts from one that is already in Slice's shape.

Cloudflare OS answers all three the same way: the author publishes the app's code, anyone allowed makes their own instance from it, and that instance can later take the author's improvements, merged with whatever was changed meanwhile. This design brings that to Slice OS in Slice's terms.

## What changes for people

- **An app's owners** find **Let people copy this app** in its **Settings**. It is off until they switch it on.
- **Anyone who can open an app that allows it** finds **Make a copy** behind the three dots on its tile and on its page. They get a new private app of their own, named "Copy of _app_", open in its workspace as a preview.
- **The copy's page says where it came from**: "Copied from _app_ by _owner_". When the original's live version changes, the copy's workspace shows **Update available**. Opening it shows what would change, takes what merges cleanly, and asks about the files that clash. The result is saved as a preview, never put live.
- **A member's AI** can do both: `slice_app_copy` makes the copy, and `slice_app_update` reads an update and settles the clashes.
- **Every other app** behaves exactly as it does today.

## Decisions

### Who may copy

- **An app's owners decide, app by app.** _(proposed)_ Stored on the app as `copies: { by, at } | null`, changed by a command `memberapp.copies { id, allow }`, and recorded in Activity as "Changed whether _app_ can be copied". An editor cannot switch it, and no AI tool does: the code is the owners' to hand out.
- **Off by default, for existing apps and new ones.** _(proposed)_ Code can hold things its author never meant to pass on: a name, a note, an ID typed into a file. The switch says so in words: "Anyone who can open this app can make their own copy of its code. They never get its data, its people or its outside access."
- **Whoever may open the app may copy it, once it allows copies.** _(proposed)_ For a Public app that is every active member.
- **Its owners, its editors and Slice admins can copy it whatever the switch says.** _(proposed)_ They can already read all of its code.
- **What is copied is the live version at that moment.** _(proposed)_ Never a preview, and nothing from an app that is offline.

### What a copy carries

| Carried                                                                  | Not carried                                                                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| The source of an app in the shape, or the files of an older app          | Its data: the copy gets a new, empty database with its first version that has server code          |
| Server code                                                              | Its people and their roles: the person who copied it is its only owner                             |
| Description, guide, icon and use cases                                   | Powers given to named people (the list of powers the app declares is carried)                      |
| What `app.json` declares: sections, powers, counted events, tools        | Anything a Slice admin allowed: Public, the outside model, the detector, open pages, tool approval |
| The outside access it asks for, as a need only ([outside access][needs]) | Outside access that was given, and every secret                                                    |
|                                                                          | Its history of versions, its Activity and its usage numbers                                        |

[needs]: 2026-12-07-outside-access-design.md#what-an-app-asks-for

### A copy is an ordinary app

- **It counts.** _(proposed)_ It is one of the member's five apps, one of their ten new apps a day and one of their thirty publishes an hour. Making it is refused in words when a limit is reached.
- **It starts private, as version 1, saved as a preview.** _(proposed)_ Its ID is made up, like any app started with the plus button. Its owner renames it and chooses **Make it live**.
- **It can be copied in turn** if its own owners allow it. The new copy follows the app it was made from, not the first original.
- **Nothing ties the two apps together but a record.** The copy holds `copiedFrom: { app, version, taken, skipped, following }`: which app, which of its versions was copied, which was last taken as an update, which update was last put aside, and whether it still follows. The original holds nothing about its copies. Its owners are shown how many there are, counted when asked, and never whose they are: a copy is somebody's private app.

### Taking an update

- **An update is offered when the original's live version is not the one last taken**, while all of these hold: the copy still follows, the original still allows copies, it has not been deleted, and the copy's owner can still open it. Otherwise nothing is offered and the copy is unaffected. _(proposed)_
- **Nothing is ever applied on its own.** _(proposed)_ The workspace and the tile show **Update available**. There is no message or email.
- **Three versions are compared, file by file**: the original as it was when last taken (the base), the original's live version (theirs) and the copy's newest version (mine). For an app in the shape that is what the member wrote, never what Slice OS built from it. _(proposed)_

  | A file is…                                            | Result                               |
  | ----------------------------------------------------- | ------------------------------------ |
  | Changed only in theirs                                | Theirs                               |
  | Changed only in mine                                  | Mine                                 |
  | Changed the same way in both                          | That                                 |
  | Changed in both, text, and the changes do not overlap | Both sets of changes, merged by line |
  | Changed in both and they overlap, or it is not text   | A clash                              |
  | Deleted on one side and changed on the other          | A clash                              |

- **`app.json` keeps the copy's own name and description, always.** The rest of it merges by line like any text file. _(proposed)_
- **A clash is settled by a person or their AI, one file at a time.** _(proposed)_ The update screen offers **Keep mine** and **Take theirs** for each clashing file. `slice_app_update` instead hands the member's AI the three texts of each one, and the AI publishes the settled result. Conflict markers are never written into a file: a build with them in it would fail, and a build that fails saves nothing.
- **The result goes through the ordinary publish path, as a preview.** Same build, same limits, same entry in History, which reads "Took an update from _app_, version _n_". Only when that preview is saved does `taken` move forward. If the merged code does not build, nothing is saved and the screen names the file and the line.
- **Skip this update** puts the notice away until the original changes again. **Stop following** ends updates for good; the record of where the copy came from stays on its page. _(proposed)_

## What this does not prevent

- **A copy is out of the author's hands for good.** Switching copies off stops new copies and further updates. It does not take back what was copied.
- **Whatever is typed into the code goes with it.** Nobody reads an app before it is copied.
- **A copy can look exactly like the original.** A member could share a look-alike that keeps what people type into it. What stands against that: a copy starts private, its page always says what it was copied from and by whom, every version is kept, and a Slice admin can take any app offline.
- **An update brings the author's new code into your app unread.** It arrives as a preview, so its owner sees it run first, but taking an update is trusting the author, each time.
- **An update can leave data behind.** Data is not versioned. An update that renames or drops a list leaves the old entries in the copy's database, unseen, exactly as any new version can.
- **Near-duplicates in Slice OS.** Copies made Public will sit beside their originals. The label "Copied from" and the five-app limit are all that limit it.

## Not in this design

- Copying a skill. The record is on `MemberApp`, which a skill also is, so it can be added without changing what is stored.
- Sending a change back to the author.
- Following a different original, or following again after stopping.
- Exporting an app to a file and importing it into another Slice OS.
- Telling people by message that an update is waiting.

## How it is built

No database change: a member app is a JSON document, and both new fields are optional.

| What                                   | Where                                                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `copies` and `copiedFrom`              | `MemberApp` in `platform/src/membership/contracts.ts`                                                                   |
| The commands                           | `memberapp.copies`, `memberapp.copy`, `memberapp.follow` in `platform/src/membership/domain.ts`                         |
| Making a copy                          | `platform/src/member-apps/copies.ts`, reading one version's files and publishing them as a new app through `service.ts` |
| Comparing three versions               | `platform/src/member-apps/merge.ts`: a function of three sets of files, with no storage in it                           |
| The tools and what an AI is told       | `platform/src/member-apps/tools.ts`, `guide.ts`                                                                         |
| The switch, the label, **Make a copy** | `platform/src/lib/member-about-view.tsx`, `app-popup.tsx`, `app-grid.tsx`                                               |
| **Update available** and its screen    | `platform/src/build/workspace-view.tsx`, a new `update-view.tsx`                                                        |
| One switch for all of Slice OS         | `APP_COPIES_ENABLED` in `platform/wrangler.jsonc`, shipped as `"false"`                                                 |

Left to the builder: whether the line merge is a small library (`node-diff3` is one, MIT licensed) or written here; either way the lockfile is committed and the choice is explained in the pull request. Whether **Make a copy** asks for a name first or renames afterwards.

## Checking it

- **Carried and not carried**: one test for each row of the table above, using an app with data, people, given powers, admin allowances and server code.
- **Refusals**: the switch is off; the person cannot open the app; the app is offline or deleted; it is a skill; the person already has five apps.
- **The merge**: one test for each row of the merge table, and one where the merged code does not build and nothing is saved.
- **Updates stop** when the original is deleted, stops allowing copies, or its owner removes the copy's owner from it.
- **On the live site**, with a second real member: copy a Public app, change the copy, change the original, take the update with one clean file and one clash. Checks that need a second member have not been done for member apps at all yet ([what has not been verified](../../member-apps.md#what-has-not-been-verified)), so this would be the first.

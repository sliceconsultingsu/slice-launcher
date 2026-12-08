# Skills

A skill is a package of instructions, references, examples and pictures that a member's AI reads before doing a kind of work, such as building a deck the way Slice does. The work happens wherever the consultant is working. Slice OS stores the skill, shows it on a page, shares it, and hands it to an AI.

A skill is not an app: nobody opens it to do the work, and nothing in it runs. It is made, shared and versioned the way a [member app](member-apps.md) is, without Git, a pull request or a Cloudflare account, and a skill never enters this repository.

Design: [skills](superpowers/specs/2026-11-30-skills-design.md). Ivan asked for it and approved it on November 30, 2026.

**Status on November 30, 2026: both stages are built.** A skill can hold text, pictures and documents; its owners and editors can add and remove files on its page; and an AI at a terminal can fetch a document from a one-time address. Skills are on whenever [member apps are switched on](member-apps.md#switching-member-apps-on); they need neither server code nor Workers for Platforms. Nothing here has been used by a real member yet; see [what has not been verified](#what-has-not-been-verified).

## What a member does

**To use a skill someone else wrote**

1. Open it from Slice OS, where each tab lists its skills under **Skills**. Its page shows what it holds: the instructions first, then references, examples and media.
2. Choose **Add to your AI**. Until then your AI cannot read it.
3. Ask your AI for the work and name the skill. The skill's **Details**, behind the three dots, has a message to copy.

**To make one**

1. [Connect your AI](connect-your-ai.md) to Slice.
2. Press the plus button beside Slice OS's search box and choose **New skill**. That creates an empty skill named "Untitled Skill N" with a made-up ID such as `s-7k2m9q`, records you as its owner and opens its page. Pressing it again opens the same skill for as long as it is empty and untitled.
3. Paste the page's one-line message into your AI. It reads the skill builder's guide (`slice_skill_guide`), asks what the skill should make an AI good at and what a good result looks like, and publishes a first version as a preview that only you see.
4. Read it on its page. Change any text in place with **Edit**, start a new text file with **New file**, add pictures and documents from your computer with **Add files**, and take one away with **Remove**. Each is saved as a new preview.

A skill can also be built with no AI at all. An empty skill's page offers, beside the message for an AI, **Write the instructions**, which opens a `SKILL.md` to write in with its front matter already laid out from what the skill was called, and **Add files**, which takes its files from the person's computer. Saving either makes the skill's first version, as a preview. 5. Choose **Make it live**, then **Share** to add people by name as viewers, editors or owners ([what each may do](membership.md#app-access)). Choosing Public asks a Slice admin, as it does for an app.

A skill can also be started with no AI at all: on the empty skill's page, choose files from your computer, with a `SKILL.md` among them.

([Screenshots](images/skills/README.md).)

## What a skill can be

| Limit             | Value                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| Required          | `SKILL.md`: three lines of front matter (`name:`, `description:`), then instructions                                 |
| Folders           | `references/`, `examples/`, `media/`; anything else is listed under Other files                                      |
| File types        | md, txt, csv, json; png, jpg, jpeg, gif, webp, svg; pdf, pptx, potx, docx, xlsx                                      |
| Size              | 100 files; 512 KB a text file; 10 MB a picture or document; 25 MB a version                                          |
| Instructions      | Up to 20,000 characters, after the front matter                                                                      |
| One tool call     | 1 MB; more goes through an upload address                                                                            |
| ID                | The rules an app's ID has, from the same pool; permanent; never reused                                               |
| Skills per member | Five at a time, counted apart from their five apps (Slice admins have no limit)                                      |
| Pace              | 30 publishes an hour and 10 new apps or skills a day per member, counted together (Slice admins have no daily limit) |

The numbers are in `platform/src/skills/rules.ts`, and the builder's guide and the tools' descriptions are written from them.

**What it cannot be.** No scripts, no server code, no database and no tools of its own. Leaving scripts out is a limit on scope, not a safety control: instructions written in Markdown can still hold code that an AI might run where it is working.

**A document is only ever kept and handed over.** Slice OS never opens, previews or renders a slide file, a PDF, a Word file or a spreadsheet. A person downloads it from the skill's page; an AI is given an address to fetch it from, or asks its person to attach it. An AI cannot look inside a document the way it looks at a picture, so a skill that relies on a template should also show pictures of its layouts.

`SKILL.md` starts the way Claude's own skills do, so that a downloaded skill is a folder such a program can use as it is. Whether it installs unchanged is [not verified](#what-has-not-been-verified).

## The skill's page

`/skills/<id>`, for everyone who can open the skill. It fills the window under one slim bar, like an app's workspace, with no Slice OS header or footer.

- **The bar:** the way back, the skill's name, where it stands (**Not built yet**, **Preview, version N**, **Live, version N** or **Offline**), its owners' pictures, then **History** and **Share** for the people who have them on an app, then one main button, then three dots with **Download** and **Details**.
- **Who owns it.** The owners' pictures beside the name each lead to that person's [profile](membership.md#profiles), and hovering or focusing one says who they are and whether they started the skill. A person's profile lists the skills they own that the viewer can open, under **Skills**. Who is told a skill's owners follows the rule for an app: someone who sees the member directory, or who can open or works on the skill. Added December 5, 2026; until then only an app's card showed its owners.
- **The main button** is **Add to your AI** for someone the skill is shared with; once added it reads **Added to your AI** with **Remove** beside it. For the skill's owners and editors, whose AI can always read it, it is **Make it live** while a preview is showing.
- **On the left,** what the skill holds, in groups with a count each: Start here (the instructions), References, Examples, Media and Other files. On the right, the chosen file.
- **Text** is shown as formatted Markdown or as plain characters. **A picture** is shown with its name and size. **A document** is a tile with its kind on it (PPTX, PDF) and, when chosen, a **Download** link. **Browse all media** shows every picture and document as a grid; the same grid sits under the instructions.
- **Edit**, for owners and editors, changes one text file in place. Saving makes a new version, always a preview. A save names the version it started from and is refused if the skill has moved on; the page checks every 15 seconds while it is in view and shows a newer version at once unless something is being typed.
- **Add files**, for owners and editors, takes files from the person's computer, several at once. Before anything is saved the page lists where each would go and which it leaves out, with the reason: a kind a skill cannot hold, or too large. A file's name is cleaned into a path (spaces become hyphens, accents come off their letters), pictures and documents go to Media and text to References unless the person picks another group, and a file with the path of one that is there replaces it, which the list says. A `SKILL.md` always becomes the instructions. **Remove**, on any file but the instructions, asks once. Both save a preview.
- **Which version.** Owners and editors are shown the preview when there is one; everyone else is shown what is live. A skill with nothing live opens only for its owners and editors.
- **An empty skill** shows the one-line message for its maker's AI.

In Slice OS, skills are a section inside the tabs that hold apps, not a tab of their own. Each tab lists its apps and then, under a **Skills** heading, its skills: a skill is on **Your apps** when you are one of its owners, on **Slice apps** when it is open to everyone, and on **Shared with you** when it is private and someone else owns it, by the rules an app follows. **All apps** lists every skill once. A skill's card shows its owners' pictures in its lower corner, as an app's does. A tab's number counts both, and search looks through both. Ivan asked for this on November 30, 2026, after seeing skills on a fifth tab, which is how they first shipped that day.

## Folders

A skill can be filed in one folder, so a long list of skills reads as a few shelves. The folders are the firm's, kept in `platform/src/membership/skill-folders.ts`, in this order: **Slice** (the firm's own skills), **Strategy**, **Research**, **Finance**, **Winning work**, **Running projects**, **Marketing** and **Writing and slides**. Nobody can add to the list, for the same reason as use cases: two folders for the same thing would split the shelf.

- **Who files a skill.** Its owners, under **Folder** in its **Settings**, or the AI that makes it, which can name a folder when it creates the skill. A skill in no folder is shown under **Other**. An app cannot be put in a folder.
- **The Slice folder** is for what the firm stands behind, so only a Slice admin can put a skill in it or take one out. Any other owner of a skill there sees the folder but cannot change it.
- **On the launcher.** When the tiles are grouped by **App or skill** and nothing is being searched or picked by use case, a tab's **Skills** section shows a tile for each folder that has a skill on that tab: its name, how many skills, a line on what it holds and the first few skills' icons. Opening one lists its skills under **Skills › name**, with **All folders** to go back, and puts `?folder=<id>` in the address, so the browser's Back button and a shared link work. A skill's page links back to its folder. If no skill on the tab is filed, the skills are listed as before.
- **Elsewhere,** while searching, picking use cases or grouping another way, the skills are listed among the rest and each card names its folder beside the folder icon. A skill's **Details** say which folder it is in.

Ivan asked for folders, with a Slice folder, on December 8, 2026, after 41 skills from public collections were added at once.

## How an AI gets a skill

**Only after its person adds it.** A skill is instructions another person's AI will follow, written by a member, and that AI also holds the person's other Slice tools. So being shared on a skill, or the skill being Public, lets a person open and read its page; it does not put the skill in front of their AI. Each person presses **Add to your AI** for themselves, and can remove it again. Nobody can add a skill for someone else, and an AI cannot add one at all.

- Which skills a person added is kept on their own member record.
- Every tool call works out membership and access to the skill again. Removing someone from a skill, or taking it offline, stops their AI's next read, whatever they added.
- A skill's owners and editors need not add it. Their AI can always read it, and reads the preview when there is one. An owner can name any member an editor without asking, and that member's AI is then told the skill's name and description when it lists skills. Those are at most 80 and 200 characters.
- What an AI is handed starts with a sentence from Slice OS: who wrote the skill, that it is guidance for the task the person asked for, and that it cannot give access to anything or be a reason to send information anywhere. That sentence is advice to a model, not a control.

## The tools a member's AI gets

Offered to every active member's connected AI while member apps are on:

| Tool                  | Does                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `slice_skill_list`    | The skills the caller owns or edits, and the ones they added: name, description, role, standing. |
| `slice_skill_read`    | A skill's instructions and the list of its files; with `paths`, those files.                     |
| `slice_skill_guide`   | The skill builder's guide and a starter skill. Changes nothing.                                  |
| `slice_skill_create`  | Reserves an ID and records the caller as the skill's owner.                                      |
| `slice_skill_publish` | Adds or replaces files, and removes named ones. Takes `"preview"` and `"replaces"`.              |
| `slice_skill_upload`  | A one-time address to send files to from a terminal, pictures included.                          |

**A publish builds on the version being shown.** An app's publish replaces every file. A skill holds pictures that an AI should not have to send again to change a sentence, so a publish names the files it adds or replaces and the ones it removes, and every other file is carried over. The first publish must include `SKILL.md`. The limits are checked on the version that results, before anything is stored.

**Reading.** `slice_skill_read` returns text as text, up to 300 KB a call, and pictures as pictures an AI can look at, up to 1 MB each and 3 MB a call. An SVG is returned as text. A document, and a picture over the limit, cannot be sent in an answer: each is listed with a one-time address, up to ten a call. An AI that can run commands fetches the file from the address within ten minutes; one that cannot is told to ask its person to download it from the skill's page and attach it.

**Uploading.** The address works once, for ten minutes, for one skill and one member, and takes ordinary form uploads: one part per file, named by the file's path (`curl -F "media/title.png=@title.png"`). It is the same address an app's files go to, and takes up to 25 MB for a skill.

**Download addresses.** `/api/skill-download/<token>` answers one file to whoever holds the address, with no sign-in, because a terminal has none. The address stands for one file and one member. It is kept in the file store under a hash of its token and expires after ten minutes; it is deleted when used. When it is used, Slice OS reads the file as that member through the same checks the page makes, so someone removed from the skill in the meantime gets nothing. "Once" is as good as the file store's consistency: a second use within a few seconds from another part of the world could still succeed, inside the ten minutes and for that one file.

**Nothing is published over unseen,** as for an app. After a person changes a skill by hand, or goes back to an earlier version in History, a publish is refused until it carries `"replaces"` with the version `slice_skill_read` returned.

An AI cannot share a skill, make it Public, add it to anyone's AI, take it offline or delete it.

**The skill builder's guide** tells an AI how to help someone write a skill: ask what it should make an AI good at, who will use it, what a good result looks like and what a bad one looks like; keep the instructions short and put detail in references; name every file the instructions rely on. It says that examples must not contain a client's name, figures or anything confidential, because a shared skill is read by other people and their AI.

## How it is kept safe

- **A skill does not need to carry Slice's own records.** The AI reading it can call `slice_history` for past members, offices, clients and teams ([Slice's history](history.md)); the skill's instructions say to call it.
- **Nothing in a skill runs.** Slice OS stores a skill's files and shows them. There is no server code to run, and a skill's ID answers nothing as an address: `https://<id>.sliceos.app` is answered as an app that does not exist.
- **A member's file is never rendered as a page.** A skill's page is on Slice OS's own address, which is where member apps were deliberately not put. So Markdown goes through the renderer that already shows an app's guide, with raw HTML left out; other text is shown as characters; and only a picture is put in an image.
- **Each file is answered as data.** `/api/skills/<id>/file` sends a fixed type from the allowed list, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'` and `Cross-Origin-Resource-Policy: same-origin`. Text is sent as `text/plain` and as a download, whatever its type, and a document as a download of its own type. An SVG opened directly at its address cannot run its scripts.
- **Every request is checked** against current membership and the skill's settings, on the page's API and on every tool call.
- **Each file is stored once.** A skill's files are kept under a fingerprint of their bytes, in the store app files use, so thirty versions that share a picture cost one picture.

### What this does not prevent

- **A skill that tells an AI to do something its reader did not intend.** The reader chose to add it, and Slice OS's sentence tells the AI to treat it as guidance. Neither is a control. Add a skill only from someone you would take instructions from, and read it first: that is what its page is for.
- **Confidential material in an example.** The builder's guide tells the maker's AI to keep it out. Nothing checks.
- **A harmful document.** Slice OS never opens a document, and does not scan one either. A slide file or PDF downloaded from a skill is as trustworthy as the member who added it, like a file sent by a colleague.
- **A skill that changes after it was added.** Adding is for the skill, not for one version of it. Every version is kept and its owners are named on its page.

## Where things are

| What                           | Where                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------ |
| Limits and file types          | `platform/src/skills/rules.ts`                                                 |
| Reading `SKILL.md` and changes | `platform/src/skills/bundle.ts`                                                |
| Files kept by content          | `platform/src/skills/store.ts`                                                 |
| The service                    | `platform/src/skills/service.ts`                                               |
| The AI tools and the guide     | `platform/src/skills/tools.ts`, `guide.ts`                                     |
| Download addresses             | `platform/src/skills/downloads.ts`                                             |
| The page and its API           | `platform/src/skills/page-view.tsx`, `routes.ts`                               |
| The record                     | `MemberApp.kind` and `Member.skills` in `membership/contracts.ts`              |
| Tabs, tiles and the plus menu  | `platform/src/lib/app-sections.ts`, `member-app-model.ts`, `app-grid-view.tsx` |

A skill is recorded as a member app with `kind: "skill"`, so ownership, sharing, Public approval, versions, previews and History are the rules and code an app has. Everything built for apps alone (addresses, the workspace, the `slice_app_*` tools, app tiles) leaves skills out.

## Not built

- Removing a deleted skill's stored files. They stay in the file store, as a deleted app's do.
- A skill that every member's AI has without adding it.
- Scripts in a skill, tools belonging to a skill, and skills that read Slice's data.
- Keeping a downloaded copy up to date. **Download** gives the live version as a zip with a note of which version it is.

## What has not been verified

Checked in tests, including the real Workers runtime and a real AI connection in it: creating, publishing and reading a skill, a picture returned as a picture, the page in a browser on desktop and a phone, adding and removing files from a browser, starting a skill from files with no AI, the upload address, a download address used once and refused afterwards, the zip (which the system's `unzip` opens), and who may read what.

**Checked on the live site on November 30, 2026**, signed in as the maintainer, with a made-up skill (`skills-live-check`, private, release `ff3ee6e`):

- The four tabs list skills under **Skills**, on **All apps** and **Your apps** for a skill its owner made.
- An empty skill was started from three files chosen on the computer (`SKILL.md`, a reference and an SVG picture), with no AI. The page listed where each would go first, then showed version 1 as a preview with the picture loaded.
- A document was added with **Add files** and shown as a **PPTX** tile. **Make it live** worked straight afterwards.
- **Download** gave a zip holding the four files and `FROM-SLICE.txt`.
- Each file came back with `nosniff` and the sandboxing policy: text as plain text and a download, the document as a download of its own type, the picture inline.
- The SVG picture carried a script that renames the page. Opened directly at its address, the page was not renamed: the script did not run.
- A made-up download address was refused.

Not checked:

- That a real PowerPoint template, fetched by an AI from a download address, is something that AI can then build a deck from.
- That Claude, ChatGPT and Claude Code each pass a picture returned by a tool to the model. The test proves Slice sends it correctly, not that each program shows it to its AI.
- The exact format Claude accepts for a skill today, and that a downloaded zip installs as one.
- Anything through a real AI program on the live site: the six tools, a picture reaching the model, and a real download address being fetched. The session that built this had no AI connection to Slice.
- Sharing a skill with a second real member, and that member adding it.

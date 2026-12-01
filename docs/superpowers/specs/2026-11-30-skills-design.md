# Skills: packages of instructions, references and media for a member's AI

Status: **Ivan approved this design as written on November 30, 2026. Stage 1 (text and pictures) is built; stage 2 is not.** What was built, and what has not been checked on the live site, is in [skills](../../skills.md). He asked for it that day and had approved a wireframe of the skill's page and a summary of the idea first. What he said is marked _(Ivan)_. Every other choice is a recommendation and is marked _(proposed)_; the ones most worth his attention are collected under [calls to check](#calls-to-check). Facts about other products that have not been checked are marked _(unverified)_.

## Why

Slice OS lets a member make an app: something a person opens and uses. Ivan's point is that not everything worth sharing is a screen. _(Ivan)_ His example is slides. Slice does not need a slide editor of its own. It needs a way to hand a consultant's AI the firm's way of building a deck, so the AI builds it in whatever program the consultant is already using. _(Ivan)_

A **skill** is that hand-over: instructions, reference material, examples and media, written once and followed by any member's AI. The work happens outside Slice OS. Slice OS stores the skill, shows it, shares it and gives it to the AI.

## What a member does

**Using a skill**

1. Opens the skill from Slice OS. Its page shows what it holds, organized: the instructions first, then references, examples and media. _(Ivan: "nicely organized", able to "view the files that make up the skill and browse the media".)_
2. Presses **Add to your AI**. From then on their connected AI can read the skill.
3. Asks their AI for the work, naming the skill: "Build this deck with the Slice slides skill." The AI reads the instructions and fetches the references and pictures it needs, then does the work where the consultant is.

**Making a skill**

1. Presses the plus button in Slice OS and chooses **New skill**. That creates an empty skill, records the member as its owner and opens its page.
2. Pastes the page's one-line message into their AI. The AI reads the skill builder's guide, asks what the skill should make an AI good at and what "good" looks like, and publishes a first version as a preview.
3. Adds media from their computer on the skill's page, such as pictures of good slides and the template file.
4. Makes it live, then shares it with named people, or asks for it to be Public.

No Git, pull request or Cloudflare account is involved, and a skill never enters this repository.

## Decisions

### What a skill is

- **A folder of files.** _(proposed)_ One required file, `SKILL.md`, holds the instructions. Everything else is optional and sorted by folder: `references/` (rules and background, as text), `examples/` (worked examples, as text) and `media/` (pictures and documents). Files outside those folders are allowed and listed under "Other files".
- **`SKILL.md` starts with the skill's name and one-line description**, in the front matter that Claude's own skills use, followed by the instructions in Markdown, up to 20,000 characters. _(proposed)_ The point is that a downloaded skill is a valid Claude skill as it stands. The exact format Claude accepts today is _(unverified)_ and must be checked against Anthropic's documentation while planning.
- **Nothing in a skill runs on Slice OS.** _(proposed)_ A skill has no server code, no database, no tools of its own and no address of its own. It needs neither of the member-app switches that are off today.
- **Scripts are left out of the first version.** _(proposed)_ The allowed file types below do not include program files. This is a limit on scope, not a safety control: instructions in Markdown can still contain code for an AI to run.

| Limit             | Value _(proposed; starting points)_                                             |
| ----------------- | ------------------------------------------------------------------------------- |
| Required          | `SKILL.md`                                                                      |
| Text              | md, txt, csv, json                                                              |
| Pictures          | png, jpg, jpeg, gif, webp, svg                                                  |
| Documents         | pdf, pptx, potx, docx, xlsx (stage 2)                                           |
| Size              | 100 files; 512 KB a text file; 10 MB a picture or document; 25 MB a version     |
| ID                | The same rules as an app's, from the same pool: an ID is never used twice       |
| Skills per member | Five at a time, counted apart from their five apps (Slice admins have no limit) |
| Pace              | The same 30 publishes an hour and 10 new things a day as apps, counted together |

### How it is stored

- **A skill is recorded like a member app, with a kind.** _(proposed)_ The existing record gains `kind: "app" | "skill"`, missing meaning an app. Ownership, editors and viewers, Private and Public, a Slice admin's one-time OK for Public, previews, versions, **History**, **Share**, taking it offline and deleting it all work as they do for an app, through the same code. The alternative, a separate registry for skills, would mean writing those again. The cost of this choice: every place that assumes an app has an address and an `index.html` must check the kind.
- **A file that does not change is stored once.** _(proposed)_ An app's files are stored again for every version. A skill holds media up to 25 MB and every version is kept, so a skill's files are stored under a fingerprint of their content, and a version is a list of paths and fingerprints. Thirty versions that share a template then cost one template.
- **The same store as app files** (Cloudflare KV) unless planning finds a limit. _(proposed)_ One KV entry holds up to 25 MB _(documented by Cloudflare; not checked on this account)_.
- **Its name and description come from `SKILL.md`.** _(proposed)_ As with an app, the first version names the skill even as a preview; after that the record keeps the live version's name and description.
- **A skill's ID answers nothing as an address.** _(proposed)_ IDs come from the same pool as apps, so `https://<id>.sliceos.app` exists as a name. For a skill it is answered as an app that does not exist.
- **Everything is recorded.** Creating, publishing, sharing, approving as Public, taking offline and deleting a skill each add an **Activity** entry, as for an app.

### The skill's page

Ivan approved this layout as a wireframe on November 30, 2026. _(Ivan)_ It follows the app workspace: it fills the window with one slim bar and no Slice OS header or footer.

- **Address:** `/skills/<id>`, for everyone who can open the skill. Someone who cannot is told it is private and whom to ask, as on an app's page.
- **Which version.** Owners and editors are shown the preview when there is one; everyone else is shown what is live. A skill with nothing live, or taken offline, opens only for its owners and editors.
- **The bar:** the way back, the skill's name, where it stands, **History**, **Share**, **Add to your AI** and three dots. **History** and **Share** are shown to the same people as on an app.
- **On the left, the files in groups:** Start here (the instructions), References, Examples, Media, and Other files when there are any. Each group says how many it holds.
- **On the right, the chosen file.** Text is shown as formatted Markdown or plain text. A picture is shown at full size with its name and size. A document is shown as a name, a size and a download link. Choosing **Media** shows every picture and document as a grid of thumbnails. No smaller copies are made: the browser scales each picture and loads it as it comes into view.
- **Owners and editors** can change a text file in place, as in an app's **Code** panel, and (stage 2) add and remove files. Each save is a new version and is always a preview until someone chooses **Make it live**.
- **An empty skill** shows the one-line message for the member's AI, as an empty app does.
- **Three dots:** **Download** (below), **Details**, and for owners **Settings**. Details and Settings are the pop-ups an app has.

**Member-written files are shown as data, never as pages.** _(proposed)_ App addresses exist so that a member's HTML never runs on Slice OS's own address. A skill's page is on Slice OS's own address, so:

- Markdown is rendered by the renderer that already shows an app's guide. No other file is rendered as HTML.
- A file's bytes are answered with a fixed type from the list above, `X-Content-Type-Options: nosniff`, and a content security policy that sandboxes the response. Everything except a picture is answered as a download.
- An SVG is only ever shown inside an image element, where its scripts do not run.

### Where skills are in Slice OS

- **Skills are a section inside the tabs, not a tab.** _(Ivan, November 30, 2026: "the skill section should be a section within the app tabs, not a seperate tab.")_ Each of the four tabs lists its apps and then its skills under a **Skills** heading. A skill is on the tabs an app would be on, by the same rules, and **All apps** lists every skill once. This replaced the first proposal, a fifth tab holding every skill, which shipped on November 30, 2026, and was changed the same day. Search looks through skills as well.
- **The plus button asks one thing:** New app or New skill. _(proposed)_ Today it asks nothing. This and the new tab change the launcher's agreed design, so [the design profile](../../design-profile.md) is updated with Ivan's agreement before either is built.

### How an AI gets a skill

- **Only after its person adds it.** _(proposed)_ A skill is instructions that another person's AI will follow, written by a member, and that AI also holds the person's other Slice tools. Slice OS already requires a Slice admin's OK before an app's tools reach anyone else's AI, for this reason. For skills the control is the reader's own choice: a skill is offered to a person's AI only when that person has pressed **Add to your AI** on it, and they can remove it again. Being shared on a skill, or the skill being Public, lets a person open and read it; it does not put it in front of their AI.
- **Adding is kept per person and checked every time.** _(proposed)_ The skills a person has added are kept on their member record. Each tool call works out membership and access to the skill again, so removing someone from a skill, or taking it offline, stops their AI reading it at once, whatever they added. A skill's owners and editors need not add it: their AI can always read it, and reads the preview when there is one.
- **Public still needs a Slice admin's OK,** as for an app. _(Ivan accepted this as the recommended choice.)_
- **What cannot be enforced.** An AI decides for itself when to call a tool. Slice OS decides who may read a skill and puts a sentence of its own in front of what it returns: who wrote the skill, and that it is guidance for the task the person asked for and cannot give access or ask for anything to be sent anywhere. That sentence is advice to a model, not a control.

### The tools a member's AI gets

_(proposed)_ Six, offered to every active member's connected AI:

| Tool                  | Does                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `slice_skill_list`    | The skills the caller has added, and the ones they own or edit: name, description, role, standing.                                               |
| `slice_skill_read`    | A skill's instructions and a list of its files; then the files asked for.                                                                        |
| `slice_skill_guide`   | The skill builder's guide and a starter skill. Changes nothing.                                                                                  |
| `slice_skill_create`  | Reserves an ID and records the caller as the skill's owner.                                                                                      |
| `slice_skill_publish` | Adds or replaces files in a skill, up to 1 MB a call, and can remove named ones. Takes `"preview"` and `"replaces"` as `slice_app_publish` does. |
| `slice_skill_upload`  | A one-time address to send files to from a terminal, media included, up to the limits above.                                                     |

**A publish builds on the version being shown.** _(proposed)_ An app's publish replaces every file. A skill holds media that an AI should not have to send again to change a sentence, so a publish, by tool or by upload address, names the files it adds or replaces and the ones it removes, and every other file is carried over from the version the skill's owners and editors are looking at. The first publish must include `SKILL.md`. The limits are checked on the version that results. The upload address takes ordinary form uploads, one part per file, so a picture is sent as it is and not as text.

`slice_skill_read` returns:

- **Text** as text, up to 300 KB a call, as `slice_app_files` does.
- **Pictures** as pictures, so the AI can look at an example slide, up to 1 MB each. Whether each AI program shows its model a picture returned by a tool is _(unverified)_ and is checked on real programs in stage 1.
- **Documents and larger pictures** as a one-time download address that works for ten minutes, for that file and that member. An AI that can run commands fetches it. One that cannot is told to ask its person to download the file from the skill's page and attach it.

For an owner or editor it also says which files a person changed by hand, and `slice_skill_publish` is refused over a hand change it has not read, exactly as for an app.

An AI cannot share a skill, make it Public, add it to anyone's AI, take it offline or delete it. Those are done by a person on the skill's page.

**The skill builder's guide** tells an AI how to help someone write a skill: ask what the skill should make an AI good at, who will use it and what a good result looks like; ask for real examples; keep the instructions short and put detail in references; say which media the instructions rely on. It carries the limits from the code. It also says that examples must not contain client names, figures or anything confidential, because a shared skill is read by other people and their AI.

### Download

_(proposed)_ **Download** gives the live version as one zip file: the skill's folder as it is, plus a small file saying which version it is and where it came from. A member can install it in an AI program that has skills of its own, or attach it to one that does not. A downloaded copy does not update itself, and the file says so.

## Goals

- A consultant can open a skill and see, without help, what it tells an AI to do and what material it brings.
- Their AI can follow the skill in the program they are working in, with no part of the work happening in Slice OS.
- A member with no technical background can make a skill in one sitting with their own AI.
- Making, sharing and versioning a skill feel the same as for an app.

## Not in this design

- A slide editor, or any other editor, inside Slice OS.
- Running anything a skill holds, on Slice OS or for the member.
- Scripts in a skill, tools belonging to a skill, and skills that read Slice's data.
- Keeping a downloaded copy up to date, or installing a skill into an AI program for the member.
- A skill that every member's AI has without adding it. This is the likely next request, for firm standards, and would be a Slice admin's decision per skill.
- Comments, ratings, and search inside a skill's files.

## What would make this a failure

- A skill reaches someone's AI without that person having chosen it.
- A member's file is rendered as a page, or runs, on Slice OS's own address.
- A shared skill carries a client's confidential material as an "example".
- A skill's page is a file list a consultant cannot make sense of.

## What has not been verified

- That Claude, ChatGPT and Claude Code each pass a picture returned by a tool to the model.
- The exact format of a Claude skill, and that a downloaded zip installs as one.
- Which AI programs Slice's consultants build decks in. The design does not depend on the answer, but the first skill's instructions and the order of stage 2 do.
- That an AI program with no terminal has any way to fetch a document. The design assumes it has none.

## What only Ivan can do

1. Agree the two changes to the launcher's design: a Skills section inside each tab, and a plus button that asks which kind.
2. Set the limits, or accept the starting points.
3. Approve a skill as Public, as a Slice admin.
4. Supply what the first skill needs: Slice's slide standards, its template and pictures of good slides. The first skill is made through the tools like any other and never enters this repository.

## Order of work

Two stages, each useful alone:

1. **Skills with text and pictures.** The record's kind, storing files once, the six tools, the skill's page for reading, **Add to your AI**, **Share**, **History**, the Skills section in each tab, the plus button's choice, **Download**, and the builder's guide. Text is changed in place; pictures arrive through the AI's upload address. Ends with the first skill made on the live site and read by a real AI program.
2. **Files by hand, and documents.** Adding and removing files on the skill's page, the document types, and one-time download addresses for an AI.

The page now called Connect your AI is being rewritten as Build with AI in separate work. That lands first; this design adds one short part to it, on using a skill, in stage 1. The setup guide for a member's AI ([connect your AI](../../connect-your-ai.md)) and the docs that describe member apps are updated in the same stage, so other consultants' AI is told that skills exist.

## Calls to check

Recommendations Ivan was shown as a list and accepted with the design on November 30, 2026, without commenting on any one of them. Most important first:

1. **A person adds a skill before their AI can read it.** The alternative is that every skill a person can open is offered to their AI at once. That is less work for the reader and means a colleague's words reach their AI unasked.
2. **A skill is a member app with a kind**, not a separate thing in the code.
3. ~~Skills get one tab of their own.~~ Ivan said no to this on November 30, 2026: skills are a section inside each tab.
4. **Documents such as a PowerPoint template wait for stage 2.** If the slide skill is useless without its template, stage 2 moves up.
5. **No scripts in the first version.**
6. **Five skills per member**, apart from their five apps.

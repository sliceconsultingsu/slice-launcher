# Skills, Stage 2 (Files by Hand and Documents) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A member can add and remove a skill's files on its page, a skill can hold documents such as a PowerPoint template, and an AI that can run commands can fetch a file too large or of the wrong kind to be sent in an answer.

**Architecture:** Everything builds on stage 1 (`docs/superpowers/plans/2026-11-30-skills-stage-1.md`). Documents are a third kind of file beside text and pictures. A change by hand goes through the same `save` as a publish and is recorded on the version as a hand change. A download address is a ticket kept in the file store (Cloudflare KV) under its hash, with a ten-minute expiry; no database table is added, because migrations on this project are applied by hand.

**Tech Stack:** As stage 1.

**Spec:** `docs/superpowers/specs/2026-11-30-skills-design.md`, and `docs/skills.md` for what stage 1 built.

## Global Constraints

- Stage 1's constraints all apply: branch from `main`, public repository, the design profile, refusals as full sentences, commits as `ichen27`, and `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:coverage` green at each task's end.
- Document types, exactly: `pdf`, `pptx`, `potx`, `docx`, `xlsx`. Up to 10 MB each, the same as a picture. The version limit stays 25 MB and 100 files.
- A document is never rendered, previewed or opened by Slice OS. It is listed, downloaded, and handed to an AI as a download address.
- No new database migration.
- A file name from a person's computer is cleaned in the browser before it becomes a path: only letters, digits, dots, hyphens and underscores.
- An AI still cannot share, make Public, add to anyone's AI, take offline or delete.

## Review Focus

1. **A file named by a person's computer** (spaces, brackets, accents, capitals in the ending, no ending at all). It is cleaned to a usable path or refused with a sentence; it never becomes a path the server would reject silently.
2. **Adding a file with the path of one that is there.** It replaces it, and the page says so before saving.
3. **Removing a file the instructions point to.** Allowed; the page does not check. `SKILL.md` itself cannot be removed.
4. **A download address used twice, late, or by someone who has since been removed from the skill.** Refused each time, and the file is not sent.
5. **A document asked for by an AI with no terminal.** It is told to ask its person to attach it, and is not sent the bytes.
6. **A document's address opened in a browser tab.** It downloads; it is never shown inline.

---

### Task 1: Documents

**Files:** modify `platform/src/skills/rules.ts`, `bundle.ts`, `service.ts`, `routes.ts`, `contracts.ts`, `page-model.ts`, `page-view.tsx`, `guide.ts`, `platform/app/globals.css`; tests beside each.

**Interfaces:**

- `skillType(path)` returns `kind: "text" | "picture" | "document"`. `MAX_PICTURE_BYTES` is renamed `MAX_FILE_BYTES` (a picture or a document). `ALLOWED_TYPES` gains the five types.
- `groupOf`: a document outside `references/`, `examples/` and `media/` is media, as a picture is.
- A document must be sent as base64 in a tool call. It is never returned in `contents` or `pictures` by `read`; it goes to `leftOut`.
- `fileRequest` answers a document with its own type and `Content-Disposition: attachment`.
- The page lists documents in their group and in the Media grid as a tile with a file mark, the name and the size. Choosing one shows its name, size and a **Download** link. The Media count and note say "N pictures and M documents".

- [ ] Tests first: `skillType` for each type; `groupOf("template.pptx") === "media"`; `checkVersion` refuses a 10 MB + 1 document; `readChanges` refuses a document sent as text; `read` puts a document in `leftOut`; `fileRequest` headers for a `.pptx`; the page renders a document as a tile with no `<img>` for it and a Download link when chosen.
- [ ] Implement, run, commit as `Let a skill hold documents`.

### Task 2: Adding and removing files on the page

**Files:** create `platform/src/skills/form.ts` (the form reader, moved out of `member-apps/upload-route.ts`); modify `service.ts`, `routes.ts`, `page-model.ts`, `page-client.ts`, `page-view.tsx`, `contracts.ts`, `platform/src/membership/contracts.ts` (`VersionRecord.edit.removed?`), `platform/src/member-apps/service.ts` (`refuseUnseen` names removed files), `platform/app/globals.css`, `platform/tests/e2e/server.ts`; tests beside each.

**Interfaces:**

- `readSkillForm(body: ArrayBuffer, contentType: string): Promise<{ changes: { files: SkillChange[]; remove: string[] }; replaces?: number; base?: number }>` in `form.ts`. A field `base` is the version a person started from.
- `Skills.change(identity, id, input: { base: number; files: SkillChange[]; remove: string[] }): Promise<{ id: string; version: number }>`: for owners and editors; refused unless `base` is the version shown; saves a preview whose `edit` is `{ base, paths, removed }` (each the union with what the version before had, a path leaving `removed` when it is added again). `SKILL.md` cannot be removed.
- `SkillRead.removedByHand: string[]` beside `changedByHand`.
- `POST /api/skills/<id>/files` accepts JSON (text edits, as now) or `multipart/form-data` (files and removals), up to 26 MB, with the same origin check and pace.
- `cleanName(name: string): string | null` in `page-model.ts`: spaces to hyphens, anything else outside letters, digits, dots, hyphens and underscores dropped, the ending lower-cased; `null` when nothing usable is left or the type is not allowed. `folderFor(name)`: `media` for a picture or document, `references` for text.
- `addFiles(id, base, files: { path: string; file: File }[])` and `removeFile(id, base, path)` in `page-client.ts`.
- On the page, owners and editors get **Add files** beside the groups: a file picker (several at once), then a list of what will be added, each with its path and whether it replaces a file, a choice of group for each (References, Examples, Media), and **Add as preview**. Each file but the instructions gets **Remove**, which asks once and saves a preview. A file too large, or of a type a skill cannot hold, is named with the reason and left out of the list.

- [ ] Tests first: `cleanName` cases from Review Focus 1; `change` adds, replaces and removes, refuses a stale `base`, a viewer, removing `SKILL.md` and a version over its limits; `removedByHand` and the "not over unseen" message naming a removed file; the route's multipart path with origin and size checks; the page's markup for the add list and the Remove button; a browser test that adds a picture and a document from disk, sees them, removes one, and makes it live.
- [ ] Implement, run all checks and the browser tests, look at a screenshot, commit as `Add and remove a skill's files on its page`.

### Task 3: Download addresses for an AI

**Files:** create `platform/src/skills/downloads.ts`, `platform/app/api/skill-download/[token]/route.ts`; modify `service.ts`, `routes.ts`, `tools.ts`, `guide.ts`, `contracts.ts`, `platform/src/member-apps/runtime.ts`; tests beside each.

**Interfaces:**

- ```ts
  export type DownloadTicket = { skillId: string; path: string; subject: string; email: string };
  export interface Downloads {
    /** A new address's token for this file and member. Only its hash is kept, for ten minutes. */
    issue(ticket: DownloadTicket): Promise<string>;
    /** What a token stands for, using it up. Null if it is unknown, used or expired. */
    take(token: string): Promise<DownloadTicket | null>;
  }
  export function kvDownloads(kv: KVNamespace): Downloads; // key `_downloads/<sha256 of token>`, expirationTtl 600
  export function memoryDownloads(now?: () => number): Downloads;
  ```
- `SkillsDeps.downloads?: Downloads`. In `read`, each `leftOut` entry gains `download?: { address: string; minutes: 10 }` when downloads are available, at most 10 a call. The address is `${origin}/api/skill-download/<token>`.
- `Skills.download(token): Promise<{ body: ArrayBuffer; type: string; name: string }>`: takes the ticket, then reads the file through the same checks `file` makes, as that member. Refused with `404 "This download address has been used or has expired. Ask for a new one with slice_skill_read."`.
- `GET /api/skill-download/<token>`: no session; answers the bytes as an attachment with the data headers; `404` otherwise.
- `leftOut[].why` becomes, for a document: `A document cannot be sent in an answer. If you can run commands, fetch it from the address beside this within 10 minutes. If you cannot, ask your person to open the skill's page, download it and attach it.` A large picture's sentence gains the same two options.

- [ ] Tests first: a ticket works once and not after ten minutes; `read` gives a document an address and `download` returns its bytes; the address is refused after the member is removed from the skill; an eleventh left-out file gets no address; the route's headers; the tool's description mentions fetching.
- [ ] Implement, run, commit as `Give an AI an address to fetch a skill's documents`.

### Task 4: Docs, merge and the live check

- [ ] Update `docs/skills.md` (limits, the page, the tools, how it is kept safe, not built, not verified), `docs/design-profile.md` (the add-files list and document tiles), the screenshots, and the design's status.
- [ ] Run every check, open the pull request, merge when green, confirm the release.
- [ ] On the live site: add a picture and a small document to a made-up skill by hand, download the skill, and fetch the document through an address from a terminal. Record the results in `docs/skills.md`.

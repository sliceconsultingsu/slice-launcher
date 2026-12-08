# Files: a place in Slice OS for what people make

Status: **Ivan approved the larger design this belongs to on December 7, 2026, and asked for this stage to be planned. The store and its addresses were built the same day and are switched off ([the guide](../../files.md)); the page is not built.** The larger design has five stages: Files, then editors for documents, sheets, slides, video, pictures and vector art that save into Files. This document is stage 1 only, written out in full. Everything marked _(proposed)_ is a recommendation he has not yet read line by line; the three questions at the end are his to answer before the work that depends on them.

## Why

Slice OS has apps and nowhere to keep a file. An app made by a member has a small database of its own, takes at most 1 MB in a request, and cannot hand anything to another app. So a member who makes a chart, a deck or a clip in one tool has to download it and carry it somewhere else, and nobody can find it afterwards.

Ivan asked on December 7, 2026: "I would like things to be saved too. Maybe create a new tab with outputs like how cloudflare has it." Cloudflare OS has a page that lists everything a person's workspaces have made, whichever workspace made it. Files is that for Slice OS, and it is also where the editors planned for later stages will open and save.

Files has to be useful with no editor at all, because it ships first: a shared drive for Slice that follows Slice's membership.

## What changes for people

- **Every active member** finds **Files** in the bar on the left, under the four tabs that narrow the apps. It lists every file they can open.
- **They upload** with a button or by dropping files on the page, up to 1 GB a file.
- **They find a file** by its kind (a chip for each kind, with a count), by whether it is theirs or shared with them, or by searching its name. Files are shown as tiles or as a list.
- **They look at a file** without downloading it when a browser can draw it: pictures, vector art, video, sound, text and tables of comma-separated values.
- **They share a file** with named members, to view or to edit, and take that back.
- **They put a newer version in its place** and can bring an earlier one back.
- **They delete a file** and have 30 days to change their mind.
- **Someone who is no longer an active member** is refused on their next request, whatever they had open.
- **Everything else in Slice OS** behaves exactly as it does today. While Files is switched off, nobody sees the link and no address under it answers.

## Decisions

### Where files live

- **Files belong to Slice OS, not to an app.** _(Ivan)_ One list for everything, whichever tool made it.
- **The tab is named Files.** _(proposed)_ He said "outputs". Uploads live here too, so Files is the more accurate word. It is one word to change.
- **The bytes go in a storage bucket of their own; the list goes in Slice's database.** _(proposed)_ The bucket is Cloudflare R2, named `slice-files`, reached only by Slice OS. The database holds each file's name, owner, kind, size, versions and who it is shared with. No page and no app is ever given the bucket.
- **One switch for all of Slice OS.** _(proposed)_ `FILES_ENABLED` in `platform/wrangler.jsonc`, like `MEMBER_APPS_ENABLED`. It ships as `"false"`.

### Who can do what

- **A file is private to the person who made it.** _(proposed)_ Nobody else is shown that it exists.
- **Its owner shares it with named active members, one at a time, as a viewer or an editor.** _(proposed)_ The same two words Slice already uses for apps.

| A person who is                     | Can                                                                    |
| ----------------------------------- | ---------------------------------------------------------------------- |
| The owner                           | Everything below, and rename it, share it, delete it and bring it back |
| An editor                           | Open it, download it, and put a newer version in its place             |
| A viewer                            | Open it and download it                                                |
| Anyone else, a Slice admin included | Nothing: they are told there is no such file                           |

- **A Slice admin cannot open a member's file that was not shared with them.** _(proposed; [Ivan to confirm](#ivans-to-answer))_ An admin is shown how much each person is storing, and nothing about what.
- **There is no link for people outside Slice, and no "everyone at Slice" setting.** _(proposed)_ Both are easy to add and hard to take back.
- **A file's owner does not change.** _(proposed)_ What happens to the files of someone who has left is [Ivan's to answer](#ivans-to-answer). Until then they stay as they are: the people they were shared with keep them, and they count in the admin's table.

### Versions, and saving over someone else

- **Putting a newer version in place keeps the older ones.** _(proposed)_ The last 10 versions are kept. A file whose newest version is over 100 MB keeps the last 2.
- **Bringing an earlier version back makes it the newest version.** Nothing in between is lost.
- **Nothing is saved over unseen.** _(proposed)_ A save names the version it started from. If someone saved in between, it is refused, and the person chooses between keeping theirs as a separate copy and opening the newer one. This is the rule the Code panel of a member app already follows.

### Deleting

- **A deleted file waits 30 days.** _(proposed)_ Its owner sees it under **Deleted** and can bring it back. Nobody else sees it.
- **After 30 days it is removed for good,** every version with it. The removal happens as people use Files, a few files at a time; there is no nightly job.

### Limits

All _(proposed)_, and all in one place in the code so they are easy to change.

| What                                                                     | Limit                                           |
| ------------------------------------------------------------------------ | ----------------------------------------------- |
| One file                                                                 | 1 GB                                            |
| Everything one person owns, every kept version and deleted file included | 5 GB                                            |
| A file's name                                                            | 200 characters, with no `/`, `\` or line breaks |
| Uploads one person may have under way at once                            | 20                                              |
| How long an unfinished upload is kept                                    | 24 hours                                        |
| Changes one person may make in a minute                                  | 600                                             |

A version an editor saves counts against the file's owner, because it is the owner's file. Changing the allowance for one person is left for later; in this stage it is one number for everyone.

### Kinds of file

A file's kind comes from the ending of its name. It decides which chip the file is under and whether Slice OS will draw it. It is never taken from what the browser that uploaded it claimed.

| Kind      | Name endings                                               | Drawn in the page                             |
| --------- | ---------------------------------------------------------- | --------------------------------------------- |
| Documents | docx, doc, odt, rtf, md, markdown, txt, tex                | md, markdown, txt and tex, as plain text      |
| Sheets    | xlsx, xls, ods, csv, tsv                                   | csv and tsv, as a table of the first 200 rows |
| Slides    | pptx, ppt, pps, odp                                        | No                                            |
| Pictures  | png, jpg, jpeg, webp, gif, avif, tif, tiff, bmp, heic, psd | png, jpg, jpeg, webp, gif, avif               |
| Vector    | svg, ai, eps                                               | svg, as a picture                             |
| Video     | mp4, m4v, mov, webm, mkv                                   | mp4, m4v, mov, webm                           |
| Sound     | mp3, wav, m4a, ogg, flac, aac                              | All six                                       |
| PDF       | pdf                                                        | No, in this stage                             |
| Other     | Everything else                                            | No                                            |

- **A picture gets a small copy of itself for its tile.** _(proposed)_ The page makes it in the browser when the picture is uploaded, at most 320 pixels on its longer side. Every other kind shows an icon for its kind.
- **Word, Excel and PowerPoint files are not drawn.** They are listed, shared, versioned and downloaded. Their editors come in later stages.
- **PDF is not drawn in this stage.** _(proposed)_ A browser's own PDF viewer does not run under the rule that keeps an uploaded file from acting as a page (below), and loosening that rule for one kind of file is not worth it before the PDF app of a later stage.

## How it is kept safe

- **Every request is checked.** Slice OS works out who is signed in, that they are an active member, and what they are on that file, on every request, a request for one piece of an upload included.
- **An uploaded file never runs as a page.** Whatever is in it, Slice OS sends it with a fixed type chosen from its name ending, tells the browser not to guess, and marks it as locked-down content that may not run script or reach anything. A file whose kind is not drawn is sent as a download. So a web page or a vector drawing with script in it, uploaded by a member, cannot act as Slice.
- **A change must come from Slice OS's own page.** A request to upload, rename, share or delete from any other site is refused.
- **A file's address is not a secret.** Having a file's address gets nobody in; the check above does.
- **The name a download is saved under** is sent so that no character in a file's name can add to or break the answer's headers.
- **Member apps are not given Files in this stage.** No app's page or server code can list, read or save a file.

## What it does not do

- **No folders.** Kind, search and "shared with you" are the ways to find a file. _(proposed)_
- **No editing.** A file changes by uploading a newer version of it.
- **No two people working in one file at once.** The unseen-save rule keeps one from silently replacing the other's work; it does not merge them.
- **No saving from an app, and nothing for a member's AI.** Both are stage 5 of the larger design.
- **No scanning.** Slice OS does not check an uploaded file for anything harmful. It makes sure the file cannot run as Slice; what a member downloads and opens on their own computer is up to them.
- **Whoever holds Slice's Cloudflare account can read any file.** That is already true of everything on Slice OS.

## What it costs

Cloudflare charges nothing for the first 10 GB stored each month, then $0.015 a GB a month, and nothing for downloads. Sixty people each filling 5 GB would be about $4.35 a month. The prices are Cloudflare's published ones, read on December 7, 2026.

## Switching it on

Three things are the maintainer's to do by hand, in this order. None is done by a release.

1. **Create the bucket** `slice-files` on Slice's Cloudflare account. It must exist before the first release that names it, or that release fails.
2. **Apply the migration** that adds the tables, through the [approved process](../../migrations.md). It adds empty tables and changes nothing else.
3. **Set `FILES_ENABLED` to `"true"`** in a pull request of its own, after trying Files on a preview.

## Ivan's to answer

1. **Can a Slice admin open a member's private file?** This design says no. The other answer is a line of code, and a different promise to members.
2. **May client material be kept in Files?** Slice OS cannot tell. It is a rule for people, and belongs in the guide members read.
3. **What happens to the files of someone who leaves Slice?** This design leaves them where they are. The other choices are handing them to a Slice admin, or deleting them after a wait.

**Answered on December 8, 2026.**

1. Yes: a Slice admin can open and download any member's file that is not deleted, and change nothing. Each such opening is noted in the log by ID. This replaces "A Slice admin cannot open a member's file" above.
2. Yes, where the engagement allows it. The guide says so.
3. They stay where they are, as this design proposed.

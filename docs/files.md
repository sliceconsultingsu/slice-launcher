# Files

Files is a place in Slice OS where a member keeps what they make and upload: a shared drive that follows Slice's membership. **It has been switched on for every active member since December 8, 2026.** This guide describes what is in the code today: the page a member uses, the store behind it and its addresses. Opening a document, a sheet or slides inside an app made for that kind of file is later work. Why it is built this way is in [the design](superpowers/specs/2026-12-07-files-design.md), and the order it was built in is in [the plan](superpowers/plans/2026-12-07-files.md).

## What it is

A file belongs to Slice OS, not to an app: there is one list for everything, whichever tool made it. Each file has an owner, a name, a kind, and up to ten kept versions.

- **A file's bytes** are in a Cloudflare R2 storage bucket named `slice-files`. Only Slice OS's own Worker reaches it. No page and no app is given the bucket.
- **The list** is in Slice's database, in four tables added by migration `0018_files.sql`: `files`, `file_versions`, `file_shares` and `file_uploads`.
- **One switch** turns all of it on: `FILES_ENABLED` in `platform/wrangler.jsonc`. It is on only while it is exactly `"true"` and the bucket is bound. It has been `"true"` since December 8, 2026. While it is off, nothing reads the bucket or the tables, every address under `/api/files` answers 503 `Files are switched off.`, and the rest of Slice OS behaves exactly as it did before.

## Using Files

Every active member has **Files** in the side bar, under the apps. The pictures are from the browser tests, with made-up people: [all of them](images/files/README.md).

![A member's files as tiles](images/files/files-tiles-desktop.png)

1. **Upload.** Choose **Upload** and pick one file or several, or drop them anywhere on the page. Each one shows how much has been sent and says **Saved** when it is done. A file that is empty, over 1 GB, or more than the room left is refused before anything is sent, with the reason. A picture gets a small copy of itself for its tile, made in the browser.
2. **Find it.** **Yours**, **Shared with you** and **Deleted** are the three lists. The chips narrow a list to one kind, and the search box matches part of a name, including accented letters regardless of case. Search treats a percent sign or underscore as an ordinary character. If a page has no matches and there are still names to check, choose **Show more** to continue. **Tiles** and **List** change how the files are shown, and the page remembers the choice. Under the list is how much of the 5 GB allowance is used.
3. **Open it.** Each file has a menu (the three dots). **Open** shows pictures, video, sound and plain text in Slice OS. A CSV or TSV opens as a table of its first 200 rows, and a large text file shows its start. Other kinds have only **Download**. A file's own markup or script is shown as text and never runs.

   ![A text file opened in Slice OS](images/files/files-preview-desktop.png)

4. **Rename, download, delete.** All three are in the file's menu. Delete asks first.
5. **Share.** **Share** in the menu lists who has the file. Type a name to add an active member as a viewer or an editor, change a role, or remove someone. Each change is saved at once. Only the owner sees **Share**.

   ![Sharing a file with an editor](images/files/files-share-desktop.png)

6. **Work on a shared file.** The person it was shared with finds it under **Shared with you**. An editor can upload a newer version from its menu. If someone else saved a newer version since they started, theirs is not saved over: they can keep what they uploaded as a separate copy, or open the newer one.

   ![A file under Shared with you](images/files/files-shared-with-you-desktop.png)

7. **Go back to an earlier version.** **Versions** lists every kept version: who saved it, its size and when. The owner or an editor can download any of them or bring one back, which makes it the newest.

   ![The versions of a file](images/files/files-versions-desktop.png)

8. **Bring back a deleted file.** It is under **Deleted** for 30 days, with how long is left, and **Bring back** in its menu puts it back.

   ![A deleted file](images/files/files-deleted-desktop.png)

On a phone the list becomes one card per file, with its menu at the top right ([picture](images/files/files-list-mobile.png)). A Slice admin also has **Storage by person**: how many files each member has and how much room they take. Choosing a name shows that member's files, which the admin can open and download but not change ([picture](images/files/files-admin-desktop.png)).

If Files is switched off again, there is no link in the side bar, and `/files` says only `Files are switched off.`

## Who can do what

A file is private to the person who made it. Its owner shares it with named, active members, one at a time, as a viewer or an editor.

| A person who is | Can                                                                    |
| --------------- | ---------------------------------------------------------------------- |
| The owner       | Everything below, and rename it, share it, delete it and bring it back |
| An editor       | Open it, download it, and put a newer version in its place             |
| A viewer        | Open it and download it                                                |
| A Slice admin   | Open and download any file that is not deleted, and change nothing     |
| Anyone else     | Nothing: they are told there is no such file                           |

- **Someone who is nothing on a file is answered 404,** never 403, so they are not told that it exists.
- **A Slice admin can open any member's file,** as a viewer: open it and download it, never rename, share, delete or replace it. Members should know this before they keep something here. A deleted file stays its owner's alone. An admin finds a member's files through **Storage by person**. Each time an admin lists a member's files, or looks at one nobody shared with them (its details, its bytes or its small picture), the log notes it with IDs only. A Slice admin is a member marked **Slice admin** in [membership](membership.md), not a membership admin.
- **There is no link for people outside Slice and no "everyone at Slice" setting.**
- **A file's owner does not change, and a leaver's files stay.** When its owner is no longer an active member, the people it was shared with keep it, a Slice admin can still open it, and it still counts in the admin's table. Nothing is handed over or deleted when someone leaves.

## Client material

Client material may be kept in Files only where the engagement allows it. Check what the client agreed to before uploading anything of theirs, and share it only with the people working on that engagement. Remember that a Slice admin can open any file. Slice OS cannot tell what a file is, so this is a rule for people, not one it enforces.

- **Every request is checked again.** Who is signed in, that they are an active member, and what they are on that file are worked out on every request, a request for one piece of an upload included. Someone whose membership ended is refused on their next request, whatever they had open.

## Versions

- **Putting a newer version in a file's place keeps the older ones:** the last 10, or the last 2 when the newest is over 100 MB.
- **Bringing an earlier version back makes it the newest.** Nothing in between is lost, and no bytes are copied.
- **Nothing is saved over unseen.** A save names the version it started from. If someone else saved in between, it is refused with 409, and what was uploaded is kept so it can be saved as a separate copy, named like `deck (copy).pptx` and owned by whoever uploaded it. Of two saves that finish at the same moment, exactly one is kept.

## Deleting

A deleted file waits 30 days under its owner's deleted files, where only its owner sees it and can bring it back. It still counts against their allowance. After 30 days it is removed for good, every version with it. There is no nightly job: each time someone lists their files, Slice OS removes up to 20 files that are past their 30 days and gives up to 20 uploads that were left for more than 24 hours. A file's bytes are removed before its record, so if the bucket refuses, the record stays and a later pass finishes the job.

## Limits

All of them are in one place, `FILE_LIMITS` in `platform/src/files/rules.ts`.

| What                                                                     | Limit                                           |
| ------------------------------------------------------------------------ | ----------------------------------------------- |
| One file                                                                 | 1 GB                                            |
| Everything one person owns, every kept version and deleted file included | 5 GB                                            |
| A file's name                                                            | 200 characters, with no `/`, `\` or line breaks |
| Uploads one person may have under way at once                            | 20                                              |
| How long an unfinished upload is kept                                    | 24 hours                                        |
| Changes one person may make in a minute                                  | 600                                             |
| One piece of an upload                                                   | 8 MB                                            |
| A picture's small copy                                                   | 200 KB                                          |

A version an editor saves counts against the file's owner. An upload's declared size is held against the allowance from the moment it starts, in the same step that notes it, so uploads started together cannot each slip past. Bytes that two versions share, because one was brought back, are counted once. A name may not hold a control character, or a character that reorders or hides the ones around it, which could make one name read as another. An empty file cannot be uploaded.

## Kinds of file

A file's kind comes from the ending of its name and from nothing else. It is never taken from what the browser that uploaded it claimed.

| Kind      | Name endings                                               | A browser is asked to draw               |
| --------- | ---------------------------------------------------------- | ---------------------------------------- |
| Documents | docx, doc, odt, rtf, md, markdown, txt, tex                | md, markdown, txt and tex, as plain text |
| Sheets    | xlsx, xls, ods, csv, tsv                                   | csv and tsv, as plain text for a table   |
| Slides    | pptx, ppt, pps, odp                                        | Nothing                                  |
| Pictures  | png, jpg, jpeg, webp, gif, avif, tif, tiff, bmp, heic, psd | png, jpg, jpeg, webp, gif, avif          |
| Vector    | svg, ai, eps                                               | svg, as a picture                        |
| Video     | mp4, m4v, mov, webm, mkv                                   | mp4, m4v, mov, webm                      |
| Sound     | mp3, wav, m4a, ogg, flac, aac                              | All six                                  |
| PDF       | pdf                                                        | Nothing                                  |
| Other     | Everything else                                            | Nothing                                  |

A picture can have a small copy of itself for its tile. The page that uploads the picture makes it; Slice OS keeps it only if it is a JPEG, PNG or WebP by its own first bytes. Saving a newer version drops the small copy, since it showed the earlier one.

## How it is kept safe

- **An uploaded file never runs as a page.** Whatever is in it, its bytes are sent with one fixed type chosen from its name ending, with `X-Content-Type-Options: nosniff`, and with `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'`, which lets it run no script and reach nothing, even opened on its own. A file that is not in the short list a browser is asked to draw is sent as a download of no particular type. So a web page, or a drawing with script in it, that a member uploaded cannot act as Slice. These headers are made in one function, `byteHeaders`, so no answer that carries a file can leave one off.
- **A change must come from Slice OS's own page.** Any request but a `GET` whose `Origin` is not Slice OS's own is refused with 403.
- **A file's address is not a secret.** Having it gets nobody in; the check on every request does.
- **A file's name cannot add to an answer's headers.** The name a download is saved under is sent in a form in which no character of the name appears as itself unless it is a letter, a digit, a space or one of `. - ( )`.
- **Member apps are not given Files.** No app's page or server code, and no member's AI, can list, read or save a file.
- **What is written to the log names no file.** A failure to clear something up, and a Slice admin looking at a member's files, are noted with IDs only.

## The addresses

For Slice OS's own pages, signed in. Every answer but a file's bytes is JSON and is not stored by the browser.

| Method and address                                                                                    | Does                                                                                                                        | Answers                                               |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `GET /api/files?scope=&kind=&search=&after=&member=`                                                  | Lists 200 files: `yours` (the default), `shared` or `deleted`; with `member`, a Slice admin gets that member's files in use | 200 `{ files, counts, used, allowance, next, admin }` |
| `GET /api/files/storage`                                                                              | How much each person stores, for a Slice admin                                                                              | 200 `{ people }`                                      |
| `POST /api/files/uploads` with `{ name, bytes, replaces? }`                                           | Starts an upload; `replaces` is `{ id, version }`                                                                           | 201 `{ upload, pieces, pieceBytes }`                  |
| `PUT /api/files/uploads/<upload>/<n>`, the piece as the body                                          | Takes piece `n`, counted from 1                                                                                             | 200 `{ piece }`                                       |
| `POST /api/files/uploads/<upload>/done` with `{ copy? }`                                              | Finishes it                                                                                                                 | 201 `{ file }`, or 409 `{ error, current, upload }`   |
| `DELETE /api/files/uploads/<upload>`                                                                  | Gives it up                                                                                                                 | 204                                                   |
| `GET /api/files/<id>`                                                                                 | One file, its versions and, for its owner, who it is shared with                                                            | 200 `{ file }`                                        |
| `PATCH /api/files/<id>` with exactly one of `{ name }`, `{ deleted: boolean }`, `{ version: number }` | Renames it, deletes or restores it, or brings a version back                                                                | 200 `{ file }`                                        |
| `GET /api/files/<id>/content?version=&download=1`                                                     | The file's bytes, or the part a `Range` header asks for                                                                     | 200, 206 or 416                                       |
| `GET`, `PUT /api/files/<id>/thumb`                                                                    | A picture's small copy                                                                                                      | 200 or 404; 204                                       |
| `PUT /api/files/<id>/shares` with `{ member, role }`                                                  | Shares it; a `null` role takes it back                                                                                      | 200 `{ shares }`                                      |

Every piece of an upload but the last is exactly 8 MB, and the last is exactly what is left. Any other method on one of these addresses is 405, and any other address under `/api/files` is 404. If the switch is on and the tables are not there, because the migration has not been applied, every address answers 503 `Files are switched off.` and the log says the tables are missing.

## What it does not do

- **No opening a document, sheet or slides inside Slice OS.** Those are downloaded. Apps made for each kind of file are later work.
- **No folders.** Kind, search and "shared with you" are the ways to find a file.
- **No editing, and no two people working in one file at once.** A file changes by uploading a newer version of it. The unseen-save rule keeps one person from silently replacing another's work; it does not merge them.
- **No saving from an app, and nothing for a member's AI.**
- **No scanning.** Slice OS does not check an uploaded file for anything harmful. It makes sure the file cannot run as Slice; what a member downloads and opens on their own computer is up to them.
- **No changing the allowance for one person.** It is one number for everyone.
- **Whoever holds Slice's Cloudflare account can read any file.** That is already true of everything on Slice OS.

## What has not been verified

Everything above is tested against a local database and a local stand-in for the bucket (`platform/src/files/*.test.ts`), and the page is tested in Chromium against the same stand-in (`platform/tests/e2e/stored-files.spec.ts`): uploading, opening, renaming, sharing, a newer version from an editor, bringing a version back, deleting and restoring, at desktop and phone widths. Nothing has run against Cloudflare's own R2, no real phone or touch screen has been used, and the largest file the tests really store is 20 MB: the 1 GB and 5 GB limits are checked with records of that size, not with that many bytes. The three questions in [the design](superpowers/specs/2026-12-07-files-design.md#ivans-to-answer) were answered on December 8, 2026: a Slice admin can open a member's file, client material may be kept where the engagement allows it, and a leaver's files stay where they are.

## Where the code is

| What                                               | Where                                                                      |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| Kinds, names, limits and the headers on bytes      | `platform/src/files/rules.ts`                                              |
| The bucket, and a stand-in for tests               | `platform/src/files/bytes.ts`                                              |
| The four tables                                    | `platform/src/files/records.ts`, `platform/migrations/0018_files.sql`      |
| Who may do what                                    | `platform/src/files/service.ts`                                            |
| The addresses                                      | `platform/src/files/api.ts`, `platform/app/api/files/[[...path]]/route.ts` |
| The switch and what production gives the addresses | `platform/src/files/runtime.ts`                                            |
| The page                                           | `platform/app/files/page.tsx`, `platform/src/files/files-workspace.tsx`    |
| What the page draws, without state                 | `platform/src/files/*-view.tsx`, `file-menu.tsx`, `preview.tsx`            |
| Uploading from the browser                         | `platform/src/files/upload.ts`                                             |

To switch it on, follow [deployment](deployment.md#switching-files-on).

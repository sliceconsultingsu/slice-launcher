# Files

Files is a place in Slice OS where a member keeps what they make and upload: a shared drive that follows Slice's membership. **It has been switched on for every active member since December 8, 2026.** This guide describes what is in the code today: the page a member uses, the store behind it and its addresses. A member can also hand a file to an app made for its kind, with **Open with**: that is built and **switched off**, and is described under [Opening a file with an app](#opening-a-file-with-an-app). The apps that edit a document, a sheet or slides are later work. Why Files is built this way is in [the design](superpowers/specs/2026-12-07-files-design.md), and the order it was built in is in [the plan](superpowers/plans/2026-12-07-files.md).

## What it is

A file belongs to Slice OS, not to an app: there is one list for everything, whichever tool made it. Each file has an owner, a name, a kind, and up to ten kept versions.

- **A file's bytes** are in a Cloudflare R2 storage bucket named `slice-files`. Only Slice OS's own Worker reaches it. No page and no app is given the bucket.
- **The list** is in Slice's database, in four tables added by migration `0018_files.sql`: `files`, `file_versions`, `file_shares` and `file_uploads`.
- **One switch** turns all of it on: `FILES_ENABLED` in `platform/wrangler.jsonc`. It is on only while it is exactly `"true"` and the bucket is bound. It has been `"true"` since December 8, 2026. While it is off, nothing reads the bucket or the tables, every address under `/api/files` answers 503 `Files are switched off.`, and the rest of Slice OS behaves exactly as it did before.
- **A second switch** turns on [Open with](#opening-a-file-with-an-app): `FILES_OPEN_WITH`, which is `"false"`. It is on only while it is exactly `"true"` and Files itself is on. Its two tables, `file_opens` and `file_app_uploads`, are added by migration `0019_file_opens.sql`, which has not been applied in production.

## Using Files

Every active member has **Files** in the side bar, under the apps. The pictures are from the browser tests, with made-up people: [all of them](images/files/README.md).

![A member's files as tiles](images/files/files-tiles-desktop.png)

1. **Upload.** Choose **Upload** and pick one file or several, or drop them anywhere on the page. Each one shows how much has been sent and says **Saved** when it is done. A file that is empty, over 1 GB, or more than the room left is refused before anything is sent, with the reason. A picture gets a small copy of itself for its tile, made in the browser.
2. **Find it.** **Yours**, **Shared with you** and **Deleted** are the three lists. The chips narrow a list to one kind, and the search box matches names. **Tiles** and **List** change how the files are shown, and the page remembers the choice. Under the list is how much of the 5 GB allowance is used.
3. **Open it.** Each file has a menu (the three dots). **Open** shows pictures, video, sound and plain text in Slice OS. A CSV or TSV opens as a table of its first 200 rows, and a large text file shows its start. Other kinds have only **Download**. A file's own markup or script is shown as text and never runs.

   ![A text file opened in Slice OS](images/files/files-preview-desktop.png)

4. **Open it with an app.** Only while Open with is switched on. A file that some app the member can use says it opens has **Open with** in its menu, under **Open**. It lists those apps; choosing one hands it this one file and opens the app with the file in it. The same list says which apps already have the file, and **Take away** takes it back. A file an app has always offers **Open with**, whatever its kind, so there is always a way to take it back. See [Opening a file with an app](#opening-a-file-with-an-app).

   ![The apps a file can be opened with](images/files/files-open-with-desktop.png)

   On a phone the list is the same, with each app's button under its name ([picture](images/files/files-open-with-phone.png)).

5. **Rename, download, delete.** All three are in the file's menu. Delete asks first.
6. **Share.** **Share** in the menu lists who has the file. Type a name to add an active member as a viewer or an editor, change a role, or remove someone. Each change is saved at once. Only the owner sees **Share**.

   ![Sharing a file with an editor](images/files/files-share-desktop.png)

7. **Work on a shared file.** The person it was shared with finds it under **Shared with you**. An editor can upload a newer version from its menu. If someone else saved a newer version since they started, theirs is not saved over: they can keep what they uploaded as a separate copy, or open the newer one.

   ![A file under Shared with you](images/files/files-shared-with-you-desktop.png)

8. **Go back to an earlier version.** **Versions** lists every kept version: who saved it, its size and when. The owner or an editor can download any of them or bring one back, which makes it the newest.

   ![The versions of a file](images/files/files-versions-desktop.png)

9. **Bring back a deleted file.** It is under **Deleted** for 30 days, with how long is left, and **Bring back** in its menu puts it back.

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

## Opening a file with an app

**Built, and switched off.** With `FILES_OPEN_WITH` off, no file's menu offers it, the addresses below are not there, and no app is told anything about any file. Why it is built this way is in [the design](superpowers/specs/2026-12-08-file-editors-design.md), and the order it was built in is in [the plan](superpowers/plans/2026-12-08-open-with.md).

A [member app](member-apps.md) is code written by the people who run it, and nobody reads it first. So an app is never given Files. It is given one file, by the person who chose it, and can do with it only what that person can.

- **An app says which kinds of file it opens.** An app in [the shape](member-apps.md#the-app-shape) lists name endings in its `app.json`: `"opens": ["csv", "tsv"]`, up to 20, each what follows the last full stop of a file's name, in small letters and digits. The list that counts is the live version's. An app from before the shape cannot say it opens anything.
- **Who is offered an app for a file.** A person is offered an app in a file's **Open with** list when all of these hold: the app is live and they may open it; it opens that ending; and either they run the app (its owners and editors, and a Slice admin, who runs every app) or a Slice admin has agreed to that ending.
- **A Slice admin agrees, app by app.** On the app's page on Slice OS, a panel named **Files** says which endings the app opens. A Slice admin chooses **Let members open files with this app**, which agrees to the list on the page at that moment, or **Stop offering this app in Files**, which takes it back. Nobody else can. An ending the app adds later is not agreed to until an admin reads the list again, and if the list changed while the admin was reading, the agreement is refused. Until an admin agrees, the people who run the app can still try it on files they can open themselves.
- **What is handed over.** One file, to one app, for one person. The app's page is told the file's ID, name, kind, size, newest version number and what that person is on it (owner, editor or viewer), and can fetch its newest bytes. It is not told who owns the file, who it is shared with or what its earlier versions were. It cannot list, search or open any other file: a file it was not handed is answered 404 `This app was not given that file. Open it from Files.`, exactly as a file that does not exist.
- **The app acts as that person, and no more.** What they are on the file is worked out again on every request. A viewer's app can read and not save. If the file is deleted, or their share or membership ends, the app is refused on its next request. A Slice admin's own reach into other members' files is never passed on: an admin can hand an app only a file they own or were given.
- **How long.** The app keeps the file for 30 days after the day it last used it. The **Open with** list shows `Can open this file until <day>` beside an app that has it, and **Take away** ends it at once. Taking a file away from one person's app touches nobody else's. An app that has a file is listed for as long as it has it, even when it could not be handed the file today: the app stopped opening that kind, a Slice admin's agreement changed, or the app made the file itself and does not open its kind. Such an app has **Take away** and no **Open in** button.
- **Saving.** For an owner or an editor, the app can save a newer version, under the same rule as everyone: [nothing is saved over unseen](#versions). When someone saved first, the save is refused with 409 and the upload is kept, and the app can keep the work as a copy that belongs to the person. An app can also make a new file, of any kind and name Files accepts; it belongs to the person using the app, is recorded as made by that app, and is handed to it. Everything an app saves counts against the file's owner's allowance, and against the same 600 changes a minute as that person's own. An upload an app's page started can be finished or given up only by that app, for that person. A save that was begun before the file was taken away is refused when it finishes.
- **Where the person lands.** Choosing an app in the list opens `/build/<app>?file=<id>`, the app's page on Slice OS. That page passes `?file=<id>` on to the app's frame and nothing else from its own address. The ID is not a secret: it opens nothing for an app that was not handed the file, or for anyone else.
- **Checked on every request.** At the app's address, Slice OS works out who is signed in, that they are an active member who may open the app, which version they are shown and that it opens something, before anything about a file is answered. A change is accepted only from the app's own page.
- **What an app builds on.** `useFile()` in the kit: see [the app shape](member-apps.md#a-persons-files-in-an-app). The builder's guide for an AI is `slice_app_guide` with `{ "about": "files" }`, which says how only while Open with is on.

### What this does not prevent

An app that was handed a file can do anything with it that the person can do through an app: read all of it, and, for an owner or an editor, save a newer version that is wrong or empty. The earlier versions are kept, up to the limit, and can be brought back. A dishonest app could also keep what it read in its own database, where the people who run the app can read it, and, like any app, could pass some of it on by sending the person's browser to another address ([what member apps do not prevent](member-apps.md#what-this-does-not-prevent)). What stands against this is that a person chooses each file, that a Slice admin chooses which apps the rest of Slice is offered, the record of every version of an app and who made it, and **Take away**. An app a person opens can also make new files in that person's Files, up to their allowance, whether or not they handed it anything. It is not a review of the app's code: a Slice admin who agrees to an app is trusting everyone who can edit it, now and later.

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
| How long an app keeps a file it was handed                               | 30 days after the day it last used it           |
| Endings one app may say it opens                                         | 20, each up to 10 small letters and digits      |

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
- **Member apps are not given Files.** No app's server code and no member's AI can list, read or save a file. While [Open with](#opening-a-file-with-an-app) is switched on, an app's page can read and save one file a person handed it, as that person; while it is off, no app's page can either.
- **A file handed to an app is still never a page.** Its bytes are answered at the app's address with the same headers as everywhere else, always as a download, and the app's own browser rules are not put in their place.
- **What is written to the log names no file.** A failure to clear something up, a Slice admin looking at a member's files, and a file being handed to an app (`files.app_handed`) are noted with IDs only.

## The addresses

For Slice OS's own pages, signed in. Every answer but a file's bytes is JSON and is not stored by the browser.

| Method and address                                                                                    | Does                                                                                                                        | Answers                                                               |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `GET /api/files?scope=&kind=&search=&after=&member=`                                                  | Lists 200 files: `yours` (the default), `shared` or `deleted`; with `member`, a Slice admin gets that member's files in use | 200 `{ files, counts, used, allowance, next, admin, openWith, held }` |
| `GET /api/files/storage`                                                                              | How much each person stores, for a Slice admin                                                                              | 200 `{ people }`                                                      |
| `POST /api/files/uploads` with `{ name, bytes, replaces? }`                                           | Starts an upload; `replaces` is `{ id, version }`                                                                           | 201 `{ upload, pieces, pieceBytes }`                                  |
| `PUT /api/files/uploads/<upload>/<n>`, the piece as the body                                          | Takes piece `n`, counted from 1                                                                                             | 200 `{ piece }`                                                       |
| `POST /api/files/uploads/<upload>/done` with `{ copy? }`                                              | Finishes it                                                                                                                 | 201 `{ file }`, or 409 `{ error, current, upload }`                   |
| `DELETE /api/files/uploads/<upload>`                                                                  | Gives it up                                                                                                                 | 204                                                                   |
| `GET /api/files/<id>`                                                                                 | One file, its versions and, for its owner, who it is shared with                                                            | 200 `{ file }`                                                        |
| `PATCH /api/files/<id>` with exactly one of `{ name }`, `{ deleted: boolean }`, `{ version: number }` | Renames it, deletes or restores it, or brings a version back                                                                | 200 `{ file }`                                                        |
| `GET /api/files/<id>/content?version=&download=1`                                                     | The file's bytes, or the part a `Range` header asks for                                                                     | 200, 206 or 416                                                       |
| `GET`, `PUT /api/files/<id>/thumb`                                                                    | A picture's small copy                                                                                                      | 200 or 404; 204                                                       |
| `PUT /api/files/<id>/shares` with `{ member, role }`                                                  | Shares it; a `null` role takes it back                                                                                      | 200 `{ shares }`                                                      |
| `GET /api/files/<id>/apps`                                                                            | The apps this person is offered for the file, and every app that has it, with until when                                    | 200 `{ apps }`, each `{ id, name, until, canOpen }`                   |
| `PUT /api/files/<id>/apps/<app>`                                                                      | Hands the file to the app                                                                                                   | 200 `{ open }`, the address to go to                                  |
| `DELETE /api/files/<id>/apps/<app>`                                                                   | Takes it back                                                                                                               | 204                                                                   |

Every piece of an upload but the last is exactly 8 MB, and the last is exactly what is left. Any other method on one of these addresses is 405, and any other address under `/api/files` is 404. If the switch is on and the tables are not there, because the migration has not been applied, every address answers 503 `Files are switched off.` and the log says the tables are missing.

`openWith` in the list's answer is the name endings for which this person is offered at least one app, and `held` is the IDs of the files listed that an app already has for them (of up to 1,000 such files). Both are empty for another member's files and while Open with is off. In `apps`, `canOpen` is whether the file can be handed to that app now. The three addresses under `/apps` are 404 `There is nothing at this address.` while Open with is off.

For a member app's own page, at the app's address, while Open with is on. `<id>` is a file this person handed to this app.

| Method and address                                               | Does                                                                   | Answers                                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| `GET /__slice/files/<id>`                                        | A little about the file                                                | 200 `{ file }`: `{ id, name, kind, bytes, version, role }` |
| `GET /__slice/files/<id>/content`                                | Its newest bytes, as a download, or the part a `Range` header asks for | 200, 206 or 416                                            |
| `POST /__slice/files/uploads` with `{ name, bytes, replaces? }`  | Starts a save: a newer version of a file it was handed, or a new file  | 201 `{ upload, pieces, pieceBytes }`                       |
| `PUT /__slice/files/uploads/<upload>/<n>`, the piece as the body | Takes piece `n`, counted from 1                                        | 200 `{ piece }`                                            |
| `POST /__slice/files/uploads/<upload>/done` with `{ copy? }`     | Finishes it                                                            | 201 `{ file }`, or 409 `{ error, current, upload }`        |
| `DELETE /__slice/files/uploads/<upload>`                         | Gives it up                                                            | 204                                                        |

There is no address that lists files, none for an earlier version, a small picture, a share or a rename, and `/__slice/files` itself is 404. An app that opens nothing, and every app while Open with is off, is answered 404 `Not found` at all of them. Someone who does not run the app, before a Slice admin has agreed to it, is answered 403 `A Slice admin has not said this app may open files.`

## What it does not do

- **No opening a document, sheet or slides inside Slice OS yet.** Those are downloaded. [Open with](#opening-a-file-with-an-app) is the way an app made for a kind of file is given one; it is switched off, and the apps themselves are later work.
- **No folders.** Kind, search and "shared with you" are the ways to find a file.
- **No editing in Files itself, and no two people working in one file at once.** A file changes by a newer version being saved: uploaded by a person, or, once Open with is on, saved from an app a person opened it with. The unseen-save rule keeps one person from silently replacing another's work; it does not merge them.
- **Nothing for an app's server code, and nothing for a member's AI.** Only an app's page, in a person's browser, is given a file, and only while Open with is on.
- **No choosing a file from inside an app.** A file reaches an app from Files, one at a time. An app has no list to choose from.
- **No scanning.** Slice OS does not check an uploaded file for anything harmful. It makes sure the file cannot run as Slice; what a member downloads and opens on their own computer is up to them.
- **No changing the allowance for one person.** It is one number for everyone.
- **Whoever holds Slice's Cloudflare account can read any file.** That is already true of everything on Slice OS.

## What has not been verified

Everything above is tested against a local database and a local stand-in for the bucket (`platform/src/files/*.test.ts`), and the page is tested in Chromium against the same stand-in (`platform/tests/e2e/stored-files.spec.ts`): uploading, opening, renaming, sharing, a newer version from an editor, bringing a version back, deleting and restoring, at desktop and phone widths. Nothing has run against Cloudflare's own R2, no real phone or touch screen has been used, and the largest file the tests really store is 20 MB: the 1 GB and 5 GB limits are checked with records of that size, not with that many bytes. **Open with has not run in production at all.** It is switched off, and migration 0019 has not been applied there. Its rules are tested against a local database (`platform/src/files/opens.test.ts`, `open-records.test.ts`, `for-apps.test.ts`, and the front door's tests in `platform/src/member-apps/front-door.test.ts`). A browser test (`platform/tests/e2e/open-with.spec.ts`) takes a person from a file's menu into an app and back, with the app's own page built by the code that builds a published app; the test stands in for the app's address, so it does not cross the real front door. That was done once by hand on December 8, 2026: the built Worker was run locally over HTTPS with app addresses and the switch on, an app was published through an upload address, a Slice admin agreed to it on its page, and a made-up member opened a file with it, saved a newer version from the app, was refused a file the app was not handed, and took the file away ([what was run](testing.md#open-with)). Not checked: Cloudflare's own R2 and D1, a real phone, a file larger than 9 MB saved from an app, and any app but the builder's guide's example. The three questions in [the design](superpowers/specs/2026-12-07-files-design.md#ivans-to-answer) were answered on December 8, 2026: a Slice admin can open a member's file, client material may be kept where the engagement allows it, and a leaver's files stay where they are.

## Where the code is

| What                                                     | Where                                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Kinds, names, limits and the headers on bytes            | `platform/src/files/rules.ts`                                                                                                        |
| The bucket, and a stand-in for tests                     | `platform/src/files/bytes.ts`                                                                                                        |
| The four tables                                          | `platform/src/files/records.ts`, `platform/migrations/0018_files.sql`                                                                |
| Who may do what                                          | `platform/src/files/service.ts`                                                                                                      |
| The addresses                                            | `platform/src/files/api.ts`, `platform/app/api/files/[[...path]]/route.ts`                                                           |
| The switch and what production gives the addresses       | `platform/src/files/runtime.ts`                                                                                                      |
| The page                                                 | `platform/app/files/page.tsx`, `platform/src/files/files-workspace.tsx`                                                              |
| Open with: who is offered, handed and allowed what       | `platform/src/files/opens.ts`                                                                                                        |
| Open with: its two tables                                | `platform/src/files/open-records.ts`, `platform/migrations/0019_file_opens.sql`                                                      |
| Open with: what an app's page may ask                    | `platform/src/files/for-apps.ts`, `platform/src/member-apps/front-door.ts`                                                           |
| Open with: the list on the Files page                    | `platform/src/files/open-with-dialog.tsx`, `file-menu.tsx`                                                                           |
| Open with: what an app says it opens, and an admin's say | `platform/src/app-shape/build.ts`, `platform/src/membership/domain.ts` (`memberapp.files`), `platform/src/lib/member-about-view.tsx` |
| Open with: `useFile()` in the kit                        | `platform/src/app-shape/kit/file.ts`                                                                                                 |
| What the page draws, without state                       | `platform/src/files/*-view.tsx`, `file-menu.tsx`, `preview.tsx`                                                                      |
| Uploading from the browser                               | `platform/src/files/upload.ts`                                                                                                       |

To switch Files on, follow [deployment](deployment.md#switching-files-on). To switch Open with on, follow [Switching Open with on](deployment.md#switching-open-with-on).

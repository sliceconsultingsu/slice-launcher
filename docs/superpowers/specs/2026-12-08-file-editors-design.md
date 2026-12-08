# Lightweight editors for the files kept in Files

Status: **Ivan approved it as written on December 8, 2026 ("Approve, plan it"), and nothing is built.** The first stage, Open with, is planned in [its plan](../plans/2026-12-08-open-with.md). [Files](../../files.md) has been on for every member since December 8, 2026. He then asked for "the apps to edit those files", and when shown the heavier route of [the larger design](2026-12-07-files-design.md) (Storytold's editors, which need a new kind of app) he answered: "I just need a lightweight editor and viewer for each." This document is that. Everything marked _(proposed)_ was a recommendation when he approved it, and the questions still open at the end are his.

## What he asked for, and what "lightweight" costs

His list on December 7, 2026 was documents, slides, CSV, vector art, images and videos. Files already shows pictures, video, sound, plain text and the first 200 rows of a CSV. It changes nothing, and Word, Excel, PowerPoint and PDF files have only **Download**.

A lightweight editor is small, opens fast, and does the common things. It is not Word, Excel, PowerPoint, Photoshop, Illustrator or a video editor. On December 7 he turned down four stand-in apps because they were "missing most of the features"; this design accepts that gap on purpose, because he has now asked for it, and each app below says in one line what it will not do so the gap is agreed before it is built rather than found afterwards.

## Six apps, and one addition to Slice OS _(proposed)_

- **Six member apps, one per kind:** Documents, Sheets, Slides, Pictures, Vector and Video. Each has its own tile, is published through the `slice_app_*` tools like any member app, and fills the window under Slice OS's slim bar. A fix to one does not need a release of Slice OS.
- **Each app is the viewer and the editor.** Someone who can only view a file gets the same screen with nothing to change. Files' own **Open** stays as the quick look.
- **One addition to Slice OS: "Open with".** A member app is not given Files today, so no editor can exist until a person can hand one file to one app. That is the only change to this repository.
- **Screens only.** No app has server code or a database. A file is read, changed and written in the person's browser, and saved back to Files as a newer version.
- **Written new, not ported.** Each app is expected to be well under 1 MB, against the 5 MB an app may be. The earlier idea of porting Cloudflare OS's editors (about 2 MB of someone else's code, and a server half to rewrite) is dropped, because saving to Files removes the part of them that was hard to bring across. Their Apache-2.0 Office reader stays available if ours reads Word, Excel or PowerPoint files badly.
- **Nothing changes in the browser rules.** No WebAssembly and nothing loaded from another site. Drawing, picture and video work use what the browser already has.

The cheaper alternative is to build the editors into the Files page itself. It needs no "Open with", but it puts six editors inside Slice OS, makes every fix to one a release of Slice OS, and goes against the maintainer's rule that each new tool is a member app. It is not recommended.

## Open with _(proposed)_

**What a person does.** A file's menu in Files gains **Open with**, listing the apps that open that kind of file. Choosing one opens the app with the file in it. In the app, **Save** puts a newer version in the file's place, and **Save a copy** makes a new file in the person's own Files. To open a different file the person goes back to Files; an app has no list of files to choose from. Opened from its own tile, an app starts a new, empty file, and the first save asks for its name.

**What an app is given.** Only the files a person opened with it, and the files it made for that person. Nothing else:

- **It acts as that person.** Their role on the file applies: a viewer's app can read and cannot save. A Slice admin's reach into other members' files is never passed to an app.
- **It cannot list, share, rename, delete or restore anything,** and it cannot read earlier versions.
- **Only the app's page is given it.** An app's server code and the tools it offers a member's AI get no files in this design.
- **It lasts 30 days from the last time the person used that file in that app,** and the **Open with** list of a file shows which apps hold it, with a way to take one away.

**How an app says what it opens.** One line in its `app.json`, by ending: `"opens": ["csv", "tsv", "xlsx"]`. An app's owners and editors are offered it in **Open with** at once. Everyone else is offered it only after a Slice admin agrees to that app opening those kinds of file, the way a Slice admin already decides, app by app, which apps may ask the outside model, be told people's details, or have pages open to people outside Slice. The reason is the same: an app's code is reviewed by nobody, and this is the first time one touches a member's files. An ending the app adds later needs the admin's say of its own. (An earlier draft compared this to approving an app's AI tools; that step was removed on December 2, 2026, so it is not the model.)

**How it works.**

- Choosing an app records _this person, this app, this file_ in a new table (migration `0019`) and opens `/build/<app>?file=<id>`, which hands the file's ID to the app's page.
- The page asks at its own address, where Slice OS answers and the app's own code never does: `GET /__slice/files/<id>` for the name, kind, size, version and the person's role; `GET /__slice/files/<id>/content` for the bytes; and `POST /__slice/files/uploads` with its pieces, exactly as [the Files addresses](../../files.md) work, to save a newer version or a new file.
- Every limit and rule of Files applies unchanged: 1 GB a file, 5 GB a person, ten kept versions, and **nothing is saved over unseen.** If someone else saved since the file was opened, the save is refused and the person keeps their work as a separate copy.
- The kit gains one hook, `useFile()`, giving the file, its bytes, `save()` and `saveCopy()`, so an app in [the shape](../../member-apps.md#the-app-shape) needs no code of its own for any of this.
- **It is switched off until tried** on a preview, by a setting like the one Files had.

## Three rules every app follows _(proposed)_

1. **Every file an app saves is an ordinary file** that opens outside Slice: Markdown, CSV, Excel, PowerPoint, Word, PNG, JPEG, WebP, SVG, MP4 or WebM. There is no Slice-only format, so nothing is trapped here.
2. **An app saves over a file only when it understood everything in it.** A Word file with tracked changes, an Excel file with a chart, or a PowerPoint file with animations opens to look at, and **Edit a copy** makes a simpler file beside it. The original is never replaced by a reduced version of itself. Files the app made itself are always understood.
3. **Saving is the person's act.** There is no autosave, because each save is one of ten kept versions. A page with unsaved changes warns before it closes.

Two people cannot work in one file at once. The second to save is told, and keeps a copy.

## The six apps _(proposed)_

| App           | Saves in place                           | Opens to look at, edits as a copy         | Also saves as               |
| ------------- | ---------------------------------------- | ----------------------------------------- | --------------------------- |
| **Documents** | Markdown, plain text, Word files it made | Other Word files, HTML                    | Word, HTML, PDF by printing |
| **Sheets**    | CSV, TSV, Excel files it made            | Other Excel files                         | Excel, CSV                  |
| **Slides**    | PowerPoint files it made                 | Other PowerPoint files                    | PDF by printing             |
| **Pictures**  | PNG, JPEG, WebP                          | GIF (to look at only)                     | Any of the three            |
| **Vector**    | SVG                                      | Nothing                                   | PNG                         |
| **Video**     | Nothing: every change is a new file      | MP4, WebM and what else the browser plays | MP4 or WebM, a frame as PNG |

**Documents.** Headings, bold, italic, underline, strike-through, lists and check lists, links, quotes, code, tables and pictures, with find and replace, a word count and undo. A picture is shrunk to 1,600 pixels on its long side and kept inside the file. _It will not do:_ comments, tracked changes, page layout (margins, headers, footers, page numbers, columns), footnotes, or fonts and styles beyond a few.

**Sheets.** Every row of a CSV, not the first 200. Change cells, add, remove and move rows and columns, sort, filter, find and replace, keep the heading row in view, and see the sum, average and count of what is selected. About 40 formulas (`SUM`, `AVERAGE`, `COUNT`, `MIN`, `MAX`, `IF`, `ROUND`, look-ups, text and dates) and several sheets in an Excel file. A CSV cannot hold a formula, so saving one as CSV writes its results and says so; saving as Excel keeps the formulas. Up to 200,000 filled cells. _It will not do:_ charts, pivot tables, conditional formatting, cell colours and fonts, merged cells, macros.

**Slides.** Add, copy, remove and reorder slides. Five layouts (title, title and text, two columns, picture, blank). Text boxes with size, weight, colour, alignment and bullets; pictures; rectangles, ellipses, lines and arrows; speaker notes. Present full screen with the keyboard. One plain style in Slice's own look to begin with. A deck it saves opens in PowerPoint, Keynote and Google Slides. _It will not do:_ animations, transitions, charts, tables, slide masters, video on a slide.

**Pictures.** Crop, rotate, flip, resize, brightness, contrast and saturation, free drawing, arrows, boxes and text on top, and blurring a region to hide it. Up to 40 megapixels. The earlier picture stays in the file's versions. _It will not do:_ layers, selections, retouching, background removal, camera raw or HEIC files.

**Vector.** Select, move, resize and rotate; rectangles, ellipses, lines, polygons and a pen with editable points and curves; text; fill, outline and opacity; order, group, align and duplicate; page size; zoom. Parts of an SVG it has no tool for (gradients, filters, masks) are drawn and kept as they were. A script or a link to another site inside an SVG is removed when it is opened, and the person is told before saving. _It will not do:_ joining or subtracting shapes, editing gradients, or opening Illustrator, EPS or PDF files.

**Video.** Play, trim the start and end, remove the sound, and save one frame as a picture. Each result is a new file. It works by playing the chosen part and recording it, so trimming two minutes takes two minutes, the result is re-encoded once, and which format comes out depends on the browser. A result is at most 10 minutes long. _It will not do:_ join clips, add titles, transitions or filters, change speed, or edit sound. This is the app least sure to work well; a one-day trial in Chrome, Safari and Firefox comes before its plan, and if the trial is poor the app ships as a player that saves frames.

## Order _(proposed)_

Each line is its own plan, its own preview and its own go-ahead.

1. **Open with, and Documents.** The addition to Slice OS, proved end to end by the smallest editor, on the kind of file a member's AI makes most.
2. **Sheets.**
3. **Pictures.**
4. **Vector.**
5. **Slides.**
6. **Video,** after its trial.

The apps live in one repository, one folder each, with the parts they share (reading and writing the zip inside Office files, the toolbar, the save bar) kept once and copied into each app when it is published.

## What this does not do

- **It is not Office.** See each app's last line. Someone who needs what is missing downloads the file, works in the full program, and uploads a newer version, which Files has done since it was switched on.
- **Not live.** No two people in one file, no cursors, no merging.
- **PDF stays download only.** Showing one needs either a large outside library or loosening the rule that keeps an uploaded file from acting as a page. It was not in his list and is left for its own decision.
- **Nothing for a member's AI yet.** An AI still cannot list, read or save a file. That is the other half of stage 5 of the larger design and needs its own rules.
- **An approved app can still misuse a file it is handed.** It can only reach its own address, so it cannot send a file anywhere, but a carelessly written one could save a damaged version. The earlier version stays in Files, and that is the protection.
- **No working offline, no folders, no comments.**

## Not verified

- That the page of a member app can read and write a file of several hundred megabytes without running out of memory; Pictures and Video set their own lower limits for that reason.
- That files written by Documents, Sheets and Slides open cleanly in Microsoft Office, Google's apps and Apple's. Each plan checks real round trips in all three.
- Video recording in Safari and Firefox.
- Migration `0017_open_changes.sql` is still not applied in production by the maintainer's choice, so `0019` would be applied on its own, the way `0018` was.

## Ivan's to decide

- _Decided on December 8, 2026:_ member apps with "Open with", not editors built into the Files page; and a Slice admin agrees to an app before other members are offered it in Open with.
- **The order,** and whether Video is worth building if its trial shows it can only play and save frames.
- **A Slice slide style,** before Slides is planned.
- **For the apps:** Slice OS only or Limelight Labs OS too; whether their repository is public or private; descriptive names (Documents, Sheets, Slides, Pictures, Vector, Video) or brand names; whether to announce them. `docs` is a reserved ID on Slice OS, so Documents needs another.

## Checking it

- **Open with:** a file an app was not handed is refused at every address; a viewer's app cannot save; an admin's reach is not passed on; an app not yet approved is offered to nobody but the people who run it; a save over a newer version is refused and kept as a copy; the 30 days run out; taking an app away from a file works at once.
- **Each app:** one made-up file of every kind it names, a file that is too large, a file that is not what its name says, and a file it does not fully understand, which must open to look at and never be saved over.
- **Round trips:** every Office file an app writes is opened in Microsoft Office, Google's apps and Apple's.
- **On a phone and by keyboard,** with the same accessibility checks as the Files page.

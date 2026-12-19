# Files: screenshots

Taken by `platform/tests/e2e/stored-files.spec.ts` on December 7, 2026, with invented people (Ana Example and Max Example) and made-up files, at a 1280 × 800 window unless the name says mobile (390px). See [Files](../../files.md).

| File                                | What it shows                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `files-tiles-desktop.png`           | **Files** in the side bar, a member's own files as tiles, the kind chips and how much room they take.        |
| `files-preview-desktop.png`         | A text file opened in Slice OS. Its markup shows as text; nothing in it runs.                                |
| `files-share-desktop.png`           | **Share**: one person as an editor, the box for adding another, and what each role allows.                   |
| `files-shared-with-you-desktop.png` | **Shared with you**, as the person a file was shared with sees it.                                           |
| `files-versions-desktop.png`        | **Versions**: the newer version the editor uploaded is current, and the owner can bring the first one back.  |
| `files-deleted-desktop.png`         | **Deleted**: a removed file and how long until it is gone for good.                                          |
| `files-list-desktop.png`            | The same files as a list, with kind, size, when they changed and who owns them.                              |
| `files-list-mobile.png`             | The list at 390px, where each file becomes a card with its menu at the top right.                            |
| `files-admin-desktop.png`           | A Slice admin looking at one member's files from **Storage by person**: they can open them, not change them. |

To retake them, run `pnpm test:e2e` and copy the files of the same names from `platform/test-results/stored-files-*/`.

The [desktop search](files-search-desktop.png) and [phone search](files-search-mobile.png) pictures were taken on December 19, 2026, at 1280 × 844 and 390 × 844. They show keyboard focus on **Show more** when the first set of names has no matches. Dana Example and the file counts are made up.

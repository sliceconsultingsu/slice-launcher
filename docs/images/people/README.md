# People pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/people.spec.ts`) on November 30, 2026, with invented people. No real member's details appear, and the owner's picture is a drawing the test supplies in place of a Google account picture.

- [Owner on a card](owner-note-desktop.png) and [on a phone](owner-note-mobile.png): an app's card with its owner's picture in the lower right corner, and the note that says who she is while the icon is pointed at or holds keyboard focus.
- [A profile, as another member sees it](profile-member-desktop.png) and [on a phone](profile-member-mobile.png): the picture, the name, the role and the apps the viewer can open. The viewer has no picture, so the link to her own account in the header shows her initial.
- [The same profile, as a Slice admin sees it](profile-admin-desktop.png): with the email address and what the person said about themselves.

To retake them, run `pnpm test:e2e` and copy the files of the same names from `platform/test-results/`.

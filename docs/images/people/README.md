# People pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/people.spec.ts`) on November 30, 2026, with invented people. No real member's details appear, and the owner's picture is a drawing the test makes and uploads as her own.

- [Owner on a card](owner-note-desktop.png) and [on a phone](owner-note-mobile.png): an app's card with its owner's picture in the lower right corner, and the note that says who she is while the icon is pointed at or holds keyboard focus.
- [A profile, as another member sees it](profile-member-desktop.png) and [on a phone](profile-member-mobile.png): the picture, the name, the role, a card for each part of what the person said about themselves (about, experience, studies, good at, LinkedIn) and the apps the viewer can open. No phone number and no email address. The viewer has no picture, so the link to her own account in the header shows her initial.
- [The same profile, as a Slice admin sees it](profile-admin-desktop.png): with the email address and the phone number as well, and a line saying other members are not shown them.

- [Choosing a picture](my-profile-picture-desktop.png) and [on a phone](my-profile-picture-mobile.png): the **Profile** screen of the account just after a person changed their picture, with **Change picture** and **Remove** under it.

To retake them, run `pnpm test:e2e` and copy the files of the same names from `platform/test-results/`.

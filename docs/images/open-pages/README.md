# Open pages, in pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/settings-member-apps.spec.ts`) on December 7, 2026. The app and the people are made up. Open pages are switched off for all of Slice OS in the test, as they are on the live site, which is why the pictures say so.

- [For a Slice admin, desktop](open-pages-admin-desktop.png) and [on a phone](open-pages-admin-mobile.png): **Open pages** on the app's page, under **Manage this app**, after the admin opened the app to people outside Slice. The button closes it again.
- [For the person who runs the app, desktop](open-pages-owner-desktop.png) and [on a phone](open-pages-owner-mobile.png): the same part for an owner who is not a Slice admin. She is told the app is open and that the choice is not hers.

An open screen, as someone outside Slice is shown it, captured by `platform/tests/e2e/open-screen.spec.ts` the same day. The app is the builder's guide's own example, built by Slice OS from source, with its server code run on a local database. The test stands in for the launcher answering the app's address.

- [The sign-up screen after it was sent, desktop](open-screen-desktop.png) and [on a phone](open-screen-mobile.png): Slice's look with no bar, and the line at the foot that Slice OS adds to every open page.
- [The same screen when the app has had its changes for the minute](open-screen-busy-desktop.png): what was typed stays, with the sentence Slice OS answered.

To retake them, run `pnpm test:e2e` and copy the files named `open-pages-*.png` and `open-screen-*.png` from the folders under `platform/test-results/`.

See [pages open to people outside Slice](../../member-apps.md#pages-open-to-people-outside-slice).

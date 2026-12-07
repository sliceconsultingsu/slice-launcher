# Open pages, in pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/settings-member-apps.spec.ts`) on December 7, 2026. The app and the people are made up. Open pages are switched off for all of Slice OS in the test, as they are on the live site, which is why the pictures say so.

- [For a Slice admin, desktop](open-pages-admin-desktop.png) and [on a phone](open-pages-admin-mobile.png): **Open pages** on the app's page, under **Manage this app**, after the admin opened the app to people outside Slice. The button closes it again.
- [For the person who runs the app, desktop](open-pages-owner-desktop.png) and [on a phone](open-pages-owner-mobile.png): the same part for an owner who is not a Slice admin. She is told the app is open and that the choice is not hers.

To retake them, run `pnpm test:e2e` and copy the files named `open-pages-*.png` from the folders under `platform/test-results/`.

See [pages open to people outside Slice](../../member-apps.md#pages-open-to-people-outside-slice).

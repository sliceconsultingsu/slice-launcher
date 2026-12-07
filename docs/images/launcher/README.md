# Slice OS layout evidence

[Desktop preview](desktop.png) shows Slice OS at 1280 × 960 with **Connect your AI** in the footer. Keyboard focus is visible on the link. Captured October 15, 2026 from the local synthetic browser harness; no private member data is included.

The full setup guide remains at `/connect-ai`. The mobile screenshot of Slice OS could not be captured because the browser connection stopped responding during the viewport change. The existing automated setup-guide tests passed at desktop and mobile sizes, but those do not establish the Slice OS footer’s mobile appearance.

To reproduce, run `pnpm --filter @slice/launcher test:e2e:server`, open `http://127.0.0.1:4173/`, and inspect Slice OS at 1280px and 390px wide. Stop that server before running `pnpm test:e2e`.

[Make an app](make-an-app-desktop.png) shows Slice OS on November 26, 2026 for a made-up member with no apps: the way in to making one under the empty state, and **Making an app** in the footer. Captured by `pnpm test:e2e` (`platform/tests/e2e/settings-member-apps.spec.ts`) with invented people.

## The tabs on the left (November 30, 2026)

Captured by `pnpm test:e2e` (`platform/tests/e2e/settings-member-apps.spec.ts`, the test that starts "the launcher sorts a person's apps into tabs") with invented people and apps. They replace the older pictures above, which show the tiles with **Open** and **Details** buttons, and the pictures of the three shelves that were here from November 29, 2026.

- [Tabs, desktop](tabs-desktop.png): one person with an app of her own, the firm's directory and an app shared with her. The list on the left narrows the tiles; she is on **All apps**, under the search box and the plus button.
- Both were retaken on November 30, 2026, when the plus button began to ask whether to start an app or a skill.
- [Tabs, phone](tabs-mobile.png): the same page at 390px, where the list is one row above the search box that scrolls sideways.
- [Card menu](card-menu-desktop.png): the three dots on a card, open, reached with the keyboard.
- [Details](details-desktop.png) and [Details, phone](details-mobile.png): the pop-up with the app's guide and what an AI needs.
- [Settings](settings-desktop.png): the pop-up for an app's owners, with a role beside each person.

The three dots do not appear in the phone picture because the test browser reports a mouse; on a touch screen they are always shown.

## App icons (December 1, 2026)

[An app's own icon](own-icon-desktop.png) shows a made-up member's app with the icon it was published with. [The tabs](tabs-desktop.png) and [the tabs on a phone](tabs-mobile.png) were retaken the same day: apps with no icon of their own are shown as tiles with their initials. Captured by `pnpm test:e2e` (`platform/tests/e2e/settings-member-apps.spec.ts`) with invented people and apps.

## Private apps a Slice admin is not on (December 7, 2026)

Captured by the same test, with invented people and apps. [The box, ticked](private-switch-desktop.png) and [on a phone](private-switch-mobile.png): a Slice admin on **All apps** after ticking **Private**, which lists the three private apps nobody shared with them. Unticked, only the example app is listed. To retake them, copy the files named `launcher-private-switch-*.png` from `platform/test-results/`.

## Use cases, grouping and sorting (December 7, 2026)

Captured by `pnpm test:e2e` (`platform/tests/e2e/settings-member-apps.spec.ts`, the test that starts "an app's owners say what it is for") with invented people and apps.

- [Grouped by use case, desktop](use-cases-desktop.png) and [on a phone](use-cases-mobile.png): the buttons for each use case under the search box, **Group by** and **Sort by** beside them, and each app's use cases on its card. An app with two use cases is under both headings.
- [Choosing them](use-cases-settings-desktop.png): **What it is for**, at the end of an app's settings, with one of the six ticked.

To retake them, copy `launcher-use-cases-*.png` and `use-cases-settings-desktop.png` from `platform/test-results/`.

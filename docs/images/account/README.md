# Account page pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/membership.spec.ts`) on November 30, 2026, with invented people. No real member's details appear.

- [Overview, desktop](overview-desktop.png) and [Overview, phone](overview-mobile.png): the tab the account opens on, for a new member who has filled in their profile.
- [My profile, desktop](profile-desktop.png) and [My profile, phone](profile-mobile.png): the form, in its four groups.
- [Connected apps](connected-desktop.png): the tab for an active member. The list of connected AI apps is not in the picture because the test harness leaves AI connections switched off; the card that leads to Build with AI is.

To retake them, run `pnpm test:e2e` and copy the files named `account-*.png` from `platform/test-results/`.

# Account page pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/membership.spec.ts`) on December 5, 2026, with invented people. No real member's details appear.

The account is one page since December 5, 2026: the overview, then the person's profile under it.

- [The account, desktop](overview-desktop.png) and [on a phone](overview-mobile.png): for a new member who has filled in their profile.
- [The account with a position and a team](overview-assigned-desktop.png) and [with its history](profile-history-desktop.png): what a person sees once Slice has assigned them.

The firm's screens are on their own pages, reached from the side bar ([membership](../../membership.md#where-the-firms-screens-are)).

- [Organization: positions and projects, for someone who assigns them](positions-admin-desktop.png), [on a phone](positions-admin-mobile.png), and [for a member who reads them](positions-member-desktop.png): one semester's positions and client teams. The people and clients are invented.
- [Platform: access levels](platform-desktop.png), for a Slice admin.

A person's AI connections are at the top of the Build with AI page ([desktop](../ai-connections/connected-apps-desktop.png), [phone](../ai-connections/connected-apps-mobile.png)).

To retake them, run `pnpm test:e2e` and copy the files named `account-*.png` and `platform-desktop.png` from `platform/test-results/`.

# Account page pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/membership.spec.ts`) on December 6, 2026, with invented people. No real member's details appear.

The account has two screens, each a tab: Overview and Profile.

- [The overview, desktop](overview-desktop.png) and [on a phone](overview-mobile.png): for a new member who has filled in their profile.
- [The overview with a month of app use](overview-use-desktop.png) and [on a phone](overview-use-mobile.png): the bar for each day, the apps used most, how many people used each app the person owns, and what they did by day. Drawn from invented numbers, without the site's frame.
- [A day's numbers over the chart](overview-chart-numbers-desktop.png) and [on a phone](overview-chart-numbers-mobile.png): what pointing at a day shows. Captured by `platform/tests/e2e/settings-member-apps.spec.ts` on December 7, 2026; the files in `platform/test-results/` have the same names.
- [The profile, desktop](profile-desktop.png) and [on a phone](profile-mobile.png): a card for each part of what a person says about themselves, each with a round button that opens it.
- [A pop-up that changes one part, desktop](profile-job-desktop.png) and [on a phone](profile-job-mobile.png): here, one job.
- [The account with a position and a team](overview-assigned-desktop.png) and [with its history](profile-history-desktop.png): what a person sees once Slice has assigned them.

The firm's screens are on their own pages, reached from the side bar ([membership](../../membership.md#where-the-firms-screens-are)).

- [Organization: positions and projects, as it opens](positions-record-desktop.png) ([on a phone](positions-record-mobile.png)), and [for a member who reads them](positions-member-desktop.png): one semester's leadership, client teams and positions, as a record. The people and clients are invented.
- The board, after **Edit placements**: [on a desktop](positions-admin-desktop.png) and [on a phone](positions-admin-mobile.png), with the people on the left to drag onto a position or a team.
- The board at work: [a person carried over a position](positions-drag-desktop.png), [the pop-up that asks for an office](positions-place-desktop.png) ([on a phone](positions-place-mobile.png)), which also places a person without dragging, [what the board says after a drop, with Undo](positions-undo-desktop.png), and [the pop-up that adds a client project](positions-add-project-desktop.png).
- [Platform: access levels](platform-desktop.png), for a Slice admin.
- [The side bar on Organization](side-bar-organization-desktop.png) and [on the launcher](side-bar-launcher-desktop.png): the same bar on both, captured by `platform/tests/e2e/settings.spec.ts`.

A person's AI connections are at the top of the Build with AI page ([desktop](../ai-connections/connected-apps-desktop.png), [phone](../ai-connections/connected-apps-mobile.png)).

To retake them, run `pnpm test:e2e` and copy the files named `account-*.png`, `side-bar-*.png` and `platform-desktop.png` from `platform/test-results/`.

# Build page screenshots

Captured from the synthetic browser test server (`pnpm test:e2e`, `platform/tests/e2e/settings-member-apps.spec.ts`) with a made-up member, Riley Example. No real member data appears. The harness stands in for Riley's AI when a preview is published.

| View                                                   | Screenshot                                        |
| ------------------------------------------------------ | ------------------------------------------------- |
| Starting an app, with the saved-data notice, desktop   | ![Starting an app](build-start-desktop.png)       |
| A draft just created, with its brief, desktop (1280px) | ![A draft and its brief](build-draft-desktop.png) |
| A preview ready to make live, mobile (390px)           | ![A preview ready](build-preview-mobile.png)      |

## An app's workspace

The app in the right-hand pane is a stand-in: the test server serves nothing at an app's address, so the test answers it with the app's own first screen.

| View                                                  | Screenshot                                                  |
| ----------------------------------------------------- | ----------------------------------------------------------- |
| Code beside the running app, desktop (1280px)         | ![The workspace](workspace-desktop.png)                     |
| After a change by hand is saved as a preview, desktop | ![A change saved as a preview](workspace-saved-desktop.png) |
| The two halves stacked, mobile (390px)                | ![The workspace on a phone](workspace-mobile.png)           |

One more, from a different source: the built Worker run locally (`wrangler dev`) with a made-up owner and a seeded app, opened in Chromium on November 28, 2026. Here the right-hand pane is the launcher really answering the app's address inside the frame, after a change was saved by hand.

![The workspace against the built Worker](workspace-built-worker.png)

See [what a member does](../../member-apps.md#what-a-member-does).

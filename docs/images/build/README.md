# An app's workspace: screenshots

Captured from the synthetic browser test server (`pnpm test:e2e`, `platform/tests/e2e/settings-member-apps.spec.ts`) with a made-up member, Riley Example. No real member data appears. The harness stands in for Riley's AI when a version is published, and for Slice OS answering the app's address: the test server serves nothing there, so the test answers it with the app's own first screen.

## A new app

What the plus button on Slice OS opens: an empty app with the message for the member's own AI.

| View                                                                            | Screenshot                                                             |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| An app nobody has built yet, desktop                                            | ![An empty app](workspace-blank-desktop.png)                           |
| An app nobody has built yet, mobile                                             | ![An empty app on a phone](workspace-blank-mobile.png)                 |
| The same app started by hand: a first screen in the code, not yet saved         | ![A first screen written by hand](workspace-start-by-hand-desktop.png) |
| A file added from a computer beside a new one, and one left out with the reason | ![Files added by hand](workspace-by-hand-desktop.png)                  |

## An app that has been built

| View                                                  | Screenshot                                                  |
| ----------------------------------------------------- | ----------------------------------------------------------- |
| The app under its bar, code closed, desktop (1280px)  | ![The app in its workspace](workspace-desktop.png)          |
| The code open in its panel, desktop                   | ![The code beside the app](workspace-code-desktop.png)      |
| After a change by hand is saved as a preview, desktop | ![A change saved as a preview](workspace-saved-desktop.png) |
| The app, mobile (390px)                               | ![The app on a phone](workspace-mobile.png)                 |
| The code in the app's place, mobile                   | ![The code on a phone](workspace-code-mobile.png)           |

## Sharing it, and an editor's view

From the test that starts "an owner makes someone an editor", with two made-up members: Riley Example, who owns the app, and Noor Example.

| View                                               | Screenshot                                                   |
| -------------------------------------------------- | ------------------------------------------------------------ |
| **Share**: Noor made an editor in her row, desktop | ![Roles in the settings](share-roles-desktop.png)            |
| The same, mobile (390px)                           | ![Roles in the settings on a phone](share-roles-mobile.png)  |
| The app as Noor, its editor, sees it: no **Share** | ![An editor's view of the app](workspace-editor-desktop.png) |

## History

From the test that starts "a member opens an app's code beside it", after three versions exist.

| View                                                     | Screenshot                                                 |
| -------------------------------------------------------- | ---------------------------------------------------------- |
| **History**: every version, desktop                      | ![An app's History](history-desktop.png)                   |
| The same, mobile (390px)                                 | ![An app's History on a phone](history-mobile.png)         |
| Looking at version 1 while everyone else keeps version 3 | ![Viewing an earlier version](history-viewing-desktop.png) |

One more, from a different source: the built Worker run locally (`wrangler dev`) with a made-up owner and a seeded app, opened in Chromium on November 29, 2026. Here the app is Slice OS really answering the app's address inside the frame, after the code's edge was dragged wider and a change was saved by hand.

![The workspace against the built Worker](workspace-built-worker.png)

## A built-in app

The same bar over a built-in app's own pages (`/apps/<id>`). Captured on November 30, 2026 from the built Worker run locally (`wrangler dev`) with the made-up Slice admin from `scripts/signed-in-smoke.mjs` and an empty database, opened in Chromium. No real member or alumni data appears.

| View                                                                | Screenshot                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| The alumni directory under the bar, desktop (1280px)                | ![A built-in app under its bar](built-in-bar-desktop.png)                 |
| The bar for someone who only opens a member app                     | ![A member app for someone it is shared with](app-bar-viewer-desktop.png) |
| The three dots, as they were before History and Code became buttons | ![The bar's three dots](built-in-bar-menu.png)                            |
| **Share**: the app's settings, opened from the bar                  | ![A built-in app's settings](built-in-bar-share.png)                      |
| The same page, mobile (390px)                                       | ![A built-in app on a phone](built-in-bar-mobile.png)                     |

`pnpm test:e2e` (`platform/tests/e2e/settings.spec.ts`) checks the bar for a member and for a Slice admin, and `pnpm smoke:launcher` fails if a built-in app's page is served without it.

See [what a member does](../../member-apps.md#what-a-member-does).

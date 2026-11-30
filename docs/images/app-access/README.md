# App access screenshots

Captured from the synthetic browser test server (`pnpm test:e2e`, `platform/tests/e2e/settings.spec.ts`) with made-up people: a Slice admin, Morgan Example and Olive Example. No real member data appears.

| View                                            | Screenshot                                               |
| ----------------------------------------------- | -------------------------------------------------------- |
| A member's Slice OS home page, desktop (1280px) | ![Slice OS home page](launcher-member-desktop.png)       |
| The app page as a Slice admin, desktop          | ![App page with settings](app-page-manage-desktop.png)   |
| The app page with people added, mobile          | ![App page with settings](app-page-manage-mobile.png)    |
| The app page as a member, mobile (390px)        | ![App page without settings](app-page-member-mobile.png) |

The settings are the **Manage this app** section at the bottom of the page, below the guide, for the app's owners and for Slice's admins. In the phone picture Morgan has been made an **Owner** in her row, and Olive is a **Viewer** with one extra power. Retaken November 29, 2026, when the separate Managers list became a role in each person's row.

## The note beside Private

Wherever an app is called **Private**, hovering the word, moving keyboard focus to it or tapping it shows a note that Slice's admins can still see and open the app. Captured on November 30, 2026 from the built launcher running locally, signed in as a made-up Slice admin ("Smoke owner") with an empty database.

| View                                      | Screenshot                                                 |
| ----------------------------------------- | ---------------------------------------------------------- |
| On an app's launcher card, desktop        | ![Note on a card](private-note-card-desktop.png)           |
| In a built-in app's bar, on a phone (390) | ![Note in the bar on a phone](private-note-bar-mobile.png) |

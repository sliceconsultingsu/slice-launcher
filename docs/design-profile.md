# Slice design profile

This is the visual and interaction standard for everything people see in Slice: Slice OS, the account workspace and every app module. Follow it so a consultant moving between apps feels they are in one product, and so the next student team can change a screen without guessing.

It records what the platform already does, names the values, and says where today's code falls short. When the code and this profile disagree, raise it in your PR instead of silently picking one.

## How to use this profile

**Contributors:** read the [principles](#principles), skim the [components](#components) you need, and run the [review checklist](#review-checklist) before opening a PR.

**AI agents:** read this file before changing anything under `platform/app/`, `platform/apps/`, `platform/src/**/*.tsx` or `packages/ui/`. Then:

1. Reuse an existing class or component from the [components](#components) table. Name the one you used in your summary.
2. Use only the colors, type sizes, radii and breakpoints listed here. If you need a new one, stop and propose it; do not add it on your own.
3. Write interface text in the [voice](#voice-and-copy) described below.
4. Before handoff, report each [review checklist](#review-checklist) item as checked, not applicable, or not verified, with the reason.

A prompt a consultant can paste:

> Read AGENTS.md and docs/design-profile.md. Build this screen with the existing Slice components and tokens. Do not introduce new colors, fonts, icon libraries or CSS frameworks. When you finish, go through the design profile's review checklist and tell me what you checked at desktop and mobile widths.

## Principles

1. **Work first, decoration second.** Slice is a tool consultants use between client tasks. Screens lead with the task or the data. No hero banners, stock imagery or ornamental illustrations.
2. **Warm and calm.** Off-white paper, charcoal ink, one orange accent. The accent marks the single most important action or the current location; it is not a fill color for decoration.
3. **One product, many apps.** Apps live inside the platform shell and use the shared styles. An app does not bring its own theme, fonts, logo or navigation chrome.
4. **Plain business language.** Labels say what happens in words a new consultant understands. Avoid internal codes, stack names and jargon.
5. **Accessible by default.** Keyboard, screen reader, contrast and mobile use are requirements, not polish. They are checked before review.
6. **Reuse before inventing.** A new pattern needs a reason another screen will also benefit from it. Then it goes into `packages/ui` or `platform/app/globals.css`, not into one app.

## Brand

- Use only the original logo at `platform/public/brand/slice-logo.png`. Its source is recorded in [brand assets](brand-assets.md). Do not recolor, redraw, stretch, crop out the tagline, or add effects. The header fits its square canvas with `object-fit: cover` at 180×100 (144×80 on narrow screens).
- The logo appears once, in the platform header, linking home with the accessible name "Slice Consulting home".
- The browser tab icon is the one place the orange slice stands without the wordmark and tagline, because the whole logo cannot be read at 16 pixels. It is cut from the original logo, not redrawn; see [brand assets](brand-assets.md). Agreed with the maintainer on November 30, 2026. Do not use the slice alone anywhere else.
- The product name in the interface is **Slice OS**, shown beside the logo in the header and as the browser tab title. The organization is still **Slice Consulting**: the logo, the footer and the sign-in approval page carry that name. Individual apps use their catalog `name` from `app.json`. Agreed with the maintainer on November 30, 2026; before that the product was the App Launcher.
- Do not add other organizations' marks, Syracuse University marks beyond what the supplied logo contains, or generated logos.

## Tokens

### Color

All interface text below meets WCAG 2.1 AA (4.5:1) on its intended background. Ratios were calculated for this profile from the hex values; recheck when you change a color.

| Role                      | Value     | CSS variable today | Use                                                         | Contrast                     |
| ------------------------- | --------- | ------------------ | ----------------------------------------------------------- | ---------------------------- |
| Page background           | `#faf9f6` | none (on `:root`)  | Whole-page background                                       | —                            |
| Surface                   | `#fffefb` | `--surface`        | App cards, empty states, secondary buttons                  | —                            |
| Ink                       | `#292c30` | `--ink`            | Body text and headings                                      | 13.3:1 on page               |
| Muted text                | `#666962` | `--muted`          | Secondary text, notes, timestamps, inactive tabs            | 5.3:1 on page, 5.5:1 surface |
| Accent                    | `#a4461c` | `--accent`         | Primary action fill, current tab, text links, focus outline | 5.8:1 on page                |
| Accent hover              | `#853915` | `--accent-hover`   | Primary button hover                                        | white text 8.1:1             |
| Accent tint               | `#fff0e3` | none               | Accent-tinted backgrounds                                   | accent text 5.4:1            |
| Line                      | `#e5e4df` | `--line`           | Dividers and card borders (decorative only)                 | 1.2:1, decorative            |
| Control border            | `#cfcec6` | none               | Text input and select borders                               | 1.6:1 — see known gaps       |
| Selected row              | `#f3efe7` | `--selected`       | Hovered or selected row, secondary-button hover, code       | —                            |
| Text selection            | `#ffd8b7` | none               | `::selection` background                                    | —                            |
| Notice                    | `#f6f3e9` | none               | Informational notice background, border `#ddd9c9`           | ink 12.6:1                   |
| Dimmed page               | ink, 40%  | none               | The page behind a pop-up (`dialog::backdrop`)               | decorative                   |
| Error notice              | `#fff0ea` | none               | Error notice background, border `#e9baa6`                   | ink 12.6:1                   |
| Status: neutral           | `#55594e` | none               | Badge text on `#eeeee8`                                     | 6.2:1                        |
| Status: active            | `#3c573b` | none               | Badge text on `#e8efe5`                                     | 6.8:1                        |
| Status: pending / invited | `#735124` | none               | Badge text on `#f5ebd9`                                     | 6.1:1                        |
| Status: suspended         | `#914833` | none               | Badge text on `#f6e6e1`                                     | 5.5:1                        |

Rules:

- Use the CSS variable where one exists (`var(--accent)`, or `text-(--accent)` in Tailwind). Do not type a new hex value in a component.
- Never communicate meaning with color alone. Status badges always carry a word ("Active", "Pending").
- There is no dark theme. The platform declares `color-scheme: light`; do not add `prefers-color-scheme` styles in one app.
- Red is not a brand color. Errors use the error notice palette and clear words, not bright red text.

### Typography

Font stack, set once on `:root`: `"Avenir Next", Avenir, "Segoe UI", ui-sans-serif, system-ui, sans-serif`. Do not load web fonts or set another family.

| Element                   | Size | Weight  | Notes                                                    |
| ------------------------- | ---- | ------- | -------------------------------------------------------- |
| Page title (`h1`)         | 28px | 600     | 25px at ≤650px; line-height 1.25; letter-spacing -0.03em |
| Card heading              | 19px | 600     | `.account-card h2`                                       |
| Form legend               | 18px | 600     |                                                          |
| Tile heading              | 18px | 600     | `text-lg font-semibold tracking-tight`                   |
| Body and form inputs      | 14px | 400     | Long-form paragraphs use line-height 1.6                 |
| Labels, buttons, tabs     | 13px | 500–600 | Buttons and the active tab are 600                       |
| Notes, timestamps, footer | 12px | 400     | Muted color                                              |
| Badges                    | 11px | 500     | Sentence case word, rendered capitalized                 |

**Code font.** Code and file names, and nothing else, use the device's own fixed-width face: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` at 13px. It is not loaded from anywhere. Added for an app's workspace, where columns have to line up, and agreed with the maintainer on November 28, 2026.

Rules: one `h1` per page, headings in order, sentence case everywhere ("Save access", not "Save Access"). Use `…` for in-progress text ("Loading activity…").

### Spacing, shape and layout

- **Spacing** uses this scale (px): 4, 8, 12, 16, 20, 24, 28, 32, 40, 56. Prefer 8, 12, 16, 20 and 24 inside components; 24–40 between sections.
- **Radii:** 6px badges · 7–8px inputs and buttons · 9px notices · 14px account cards and icon tiles · 16px app tiles and empty states · 50% avatars.
- **Borders:** 1px solid. No drop shadows, gradients or blur.
- **Shell:** content is centered with `max-width: 1440px` and 6% side margins in `.site-header`, `.workspace-main` and `.site-footer`.
- **Grids:** app cards use `repeat(auto-fill, minmax(min(100%, 280px), 1fr))` with a 20px gap, so a lone card keeps its column width instead of stretching across the page. Two-panel layouts (`.profile-grid`, `.management-grid`) collapse to one column at ≤800px.
- **Breakpoints:** 800px (two panels stack), 650px (smaller header and title), 500px (account header compacts, toolbars stack). Do not add others without a reason.
- **Touch targets:** buttons and inputs are at least 42–44px tall. Keep new interactive controls at 44px or larger.

## Page shell

Every page has the same frame:

```text
.workspace-shell
├── a.skip-link           "Skip to content" → #main
├── header.site-header    logo · divider · workspace label · AccountNav
├── main#main.workspace-main
│   └── section           h1, then content
└── footer.site-footer    "Slice Consulting" · project links
```

App modules render inside `main`. The host owns routing and the shell, so an app's `Page` returns content starting at its section, not its own header, footer or `<html>` structure. See [adding an app](adding-an-app.md).

**A built-in app's pages** (`/apps/<id>`) have the workspace's slim bar in place of `header.site-header`, across the whole window, and no footer: `div.app-page` holds the skip link, `header.build-bar.app-bar`, then `.workspace-shell` with `main#main.workspace-main` at the usual width and margins. The one route that shows built-in apps adds the bar, so every app has it and an app adds nothing. Agreed with the maintainer on November 30, 2026, so that every app, built in or made by a member, is run from the same place.

**One exception, agreed with the maintainer on November 28, 2026:** an app's workspace (`/build/<id>`) is a tool that fills the window, so it has no site header, section tabs or footer, and is not held to the 1440px width, the 6% margins or any margin at all: the app reaches the window's edges. It keeps the skip link and `main#main`, and its own slim bar leads back to Slice OS. See `.build-stage` under [components](#components). Do not use this for an ordinary page. A built-in app's pages take only the bar from it: they keep the width, the margins and the page's own scroll.

Keep Slice OS focused on Applications. **Build with AI** belongs in the footer's `.project-links` beside the contributor resources, using the same muted, underlined text and 44px touch target. It leads to one page with two parts in order, **1. Connect your AI** and **2. Build with your AI**; do not promote it with a banner above the apps. Renamed from **Connect your AI** and agreed with the maintainer on November 30, 2026.

## App icons

Every app shows its own icon on its Slice OS card and its guide page. Colour and personality live in app icons; the interface around them stays quiet. The style is up to the app's designer.

- Put exactly one `icon.svg` or `icon.png` in `platform/apps/<id>/`, replacing the grey starter from `pnpm app:create`, then run `pnpm apps:sync`.
- **Square and full-bleed.** The artwork covers the whole square; the platform rounds the corners. SVG: `viewBox` width equals height, at most 32 KiB. PNG: 512×512 RGB with no transparency, at most 150 KiB.
- **Safe.** SVG icons may use shapes, paths, groups, gradients, clip paths and masks only. Scripts, styles, event handlers, embedded images, links to other files and animation are rejected. PNG icons cannot carry text metadata or animation.
- Record how the icon was made in an `## Icon` section of the app README: original, adapted from a named source, or generated with a named tool, plus its licence and author. Only original or permissively licensed artwork (MIT, ISC, Apache-2.0, CC0, CC-BY); no real people's faces and no other organisations' logos.
- Tips: check it at 20px, make it easy to tell apart from other apps' icons, and keep important detail away from the corners.

`pnpm lint` enforces the file, size, safety and README rules and rejects the unchanged starter. Quality is judged in review.

## App guides

Every app ships `platform/apps/<id>/guide.md`, shown in the **Details** pop-up behind the three dots on its card in Slice OS, and on the app's own page at `/about/<id>` (`/guides/<id>` redirects there). **Settings**, beside Details, holds the app's settings for its owners; the page holds them too. Write it for consultants: what the app is for, its main tasks step by step, and how to get access. Start with a `# ` title; the pop-up leaves that line out because it already shows the app's name. Use Markdown only; raw HTML is rejected and never rendered. Guides are public catalog information, like `app.json`: the page shows a guide only to people who can open the app, but its text ships to every visitor's browser and is in the public repository, so it must never contain private data.

## Components

Use these before creating anything new. Classes live in `platform/app/globals.css`; React components in `packages/ui/src`.

| Need                            | Use                                                           | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Main action on a screen         | `.primary-button`                                             | One per view or form. Verb first: "Save access", "Add member".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Other actions                   | `.secondary-button`                                           | Cancel, Refresh, secondary navigation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Low-emphasis inline action      | `.text-button`                                                | "Reload latest changes", "Sign out". Underlined accent text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| App in the Slice OS grid        | `AppCard` from `@slice/ui`                                    | 40px icon, bold name, description (three lines max). The whole card opens the app: the name is the one link, stretched over the card, and the card takes the selected-row color on hover. A **Private** label when the app is open only to named people, and a muted pill (**Not built yet**, **Offline**) when one of a person's own apps is not open to others. No buttons on the card.                                                                                                                                                                                                                                                                                   |
| The word Private                | `PrivateHint`, `PrivateBadge` from `@slice/ui`                | Wherever an app is called **Private**: its card, its page, its bar and the summary line in its Details. The word is unchanged. Hovering it, moving keyboard focus to it or tapping it shows a note in the notice colors, 13px, up to 220px wide, 8px below the word: "Slice admins can still see and open this app." Escape puts the note away, and it slides sideways to stay in the window and its card. A screen reader is always read the note. An app's settings say the same beside the Private choice, so nothing depends on hovering.                                                                                                                               |
| What else to do with an app     | `AppCardMenu` in the card's `menu` slot                       | Three dots in the card's corner that open a short list (**Details**; **Settings** for the app's owners). Shown when the card is hovered or holds keyboard focus, and always where there is no hover. Escape closes the list. In a workspace's bar and a built-in app's bar the same three dots are always shown.                                                                                                                                                                                                                                                                                                                                                            |
| Apps narrowed for a person      | `div.app-browser` with `nav.app-tabs` and `.app-grid`         | Slice OS has a list on its left, 208px wide, that narrows the tiles to one tab: **All apps** (where everyone lands, with each app shown once), **Your apps**, **Slice apps** and **Shared with you**. Each is a 44px button with the number of apps it holds; the current one takes the selected-row color and `aria-current`. An app can be on more than one tab, each tab is alphabetical, and a tab with no apps says so in one line. The tiles sit in a `section` named by a visually hidden `h2`. At ≤800px the list becomes one row above the tiles that scrolls sideways. Someone with no apps at all gets no list. Agreed with the maintainer on November 30, 2026. |
| Finding one item among many     | `.app-toolbar` with `label.search-label`                      | A search box with a visually hidden label, above what it filters. It narrows as the person types and a `role="status"` line says how many were found.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| An action shown as an icon only | `a` or `button` with `.secondary-button.icon-button`          | 44px square with a 24px line icon, an `aria-label` and a `title`. Only for an action whose icon needs no words, such as plus for a new app. A button that does its work before the page changes is disabled while it does, with a `role="status"` line saying what is happening.                                                                                                                                                                                                                                                                                                                                                                                            |
| Something short over the page   | `AppDialog` (`dialog.app-dialog`)                             | A pop-up up to 680px wide for looking at or changing one thing without leaving the page: a 19px title, a **Close** button, then the content. Escape and a click outside close it, and focus goes back to what opened it. The page behind is dimmed with the ink color at 40%. No pop-up opens another.                                                                                                                                                                                                                                                                                                                                                                      |
| App still being built           | `WorkInProgressBadge` from `@slice/ui`                        | Accent-outlined pill reading **Work in progress**, shown on the card and guide page when `app.json` sets `"workInProgress": true`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| An app's icon anywhere else     | `AppIcon` from `@slice/ui`                                    | `<img alt="">` at 20, 32, 40 or 48px with rounded corners. Never inline the SVG.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Grouped content                 | `.account-card`                                               | Surface, 1px line, 14px radius, 28px padding (22px on mobile).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Section switcher                | `nav.account-tabs` with `aria-current` on current             | Accent underline on the current tab. Horizontal scroll, never wrapping. Tabs are buttons within a page. Slice OS narrows its apps with `nav.app-tabs` instead (see **Apps narrowed for a person**); the plus button beside its search starts a new app.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A tool that fills the window    | `.build-stage` with `header.build-bar`                        | For an app's workspace only. One slim bar on the surface color (a link back, the `h1` at 19px, a `.status-badge`, one line on where it stands, the actions, three dots; today the actions are **History**, **Share**, **Make it live** and **Code**, with at most one primary button) with a line under it, and the app filling the rest of the window to its edges. No page scroll.                                                                                                                                                                                                                                                                                        |
| An app's bar, on a built-in app | `header.build-bar.app-bar` in `div.app-page` (`AppPageFrame`) | The same slim bar over every built-in app's pages: the link back, the app's name at 19px as a `p.build-bar-name` (not a heading, because each of the app's pages has its own `h1`), a `.status-badge` saying **Public** or **Private**, the AI connection status, and three dots with **Details**. Whoever runs the app also gets **Share**, one line saying its code and history are on GitHub, and **Code on GitHub** and **History on GitHub** behind the three dots. There is no **History**, **Code** or **Make it live**: a built-in app has no versions or files on Slice. The app is not framed and the page scrolls.                                               |
| A panel beside the work         | `aside.build-code-panel` after `.build-splitter`              | Closed until its button in the bar (`aria-expanded`, selected-row color while open) is chosen. 420px wide on the surface color, with its own **Close**. Its edge is a `role="separator"` that drags and takes the arrow keys, Home and End. At ≤800px it takes the work's place and the edge is hidden.                                                                                                                                                                                                                                                                                                                                                                     |
| Nothing made yet, on a canvas   | `.build-blank` with `svg.build-grid`                          | A 24px grid of 1px lines in the line color over the page background, drawn as an inline SVG pattern, with one `.account-card` up to 600px wide in the middle holding what to do next. Decorative, so `aria-hidden`. For an empty workspace only; an ordinary page uses `.empty-catalog`.                                                                                                                                                                                                                                                                                                                                                                                    |
| One file among several          | `.build-file-choice` (`label` and `select`)                   | The file's name in the code font, then what it is in plain words, as each option's text. A file with unsaved changes says so there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Code a person reads or edits    | `textarea.build-editor`, `.build-file-name`                   | The code font at 13px, on white with the control border. No coloring. Never for interface text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Heading row with an action      | `.account-heading` or `.section-toolbar`                      | Toolbar stacks at ≤500px.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Forms                           | `.form-stack` with `fieldset` and `legend`                    | Label wraps the control; hints use `.field-note`. Checkboxes use `.check-label`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A choice made in a list's row   | `label.manage-role` holding a `select`, in `.manage-list`     | One person's role, changed in their row. The control matches the select that adds a person (white, control border, 44px tall). Its label is for screen readers only and names the person: "Role for Ana Example". Rows are ordered by name, so a row stays put when its choice changes.                                                                                                                                                                                                                                                                                                                                                                                     |
| What each choice means          | `dl.manage-roles` under the list                              | One line per choice at the hint size: the term in the ink color at weight 500, then one or two plain sentences. Say the consequence a person would not guess, such as what an editor can see.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Versions of one thing           | `.app-history` holding a `.manage-list`                       | One row per version, newest first: its number at weight 500 with when and by whom on a second line at the hint size, a `.status-badge` saying where it stands (**Live**, **Viewing**), then at most two buttons. The action that changes what everyone gets is the primary button; looking is a secondary one. Opens in an `AppDialog` from the bar of an app's view and closes when a choice is made, because the result is the app behind it.                                                                                                                                                                                                                             |
| Something to give an AI         | `CopyField` with `multiline`, label **Message for your AI**   | One message per app, fitted to what the person may do with it, shown on an app nobody has built yet and in the app's Details. Never a second, general message on another page. A message is a line or two that says what the person wants and where the AI reads the rest (`slice_app_guide`, or the setup guide's address): what only an AI needs to read is not put in front of the person. The word MCP and the address to connect to appear only on the Build with AI page, folded away under **Set it up yourself**.                                                                                                                                                   |
| Information the user should see | `p.notice` with `role="status"`                               | Calm background; keep it to one or two sentences.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Something went wrong            | `.notice.error-notice` with `role="alert"`                    | Say what happened and offer a next step such as a "Reload latest changes" `.text-button`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Record status                   | `.status-badge.status-<state>`                                | States: active, pending, invited, suspended; neutral otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Person                          | `.member-avatar`, `.profile-avatar`                           | Initial on `#f0e7dc`; decorative, so `aria-hidden="true"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Selectable list                 | `.member-list` with `button.member-row`                       | `aria-pressed="true"` for the selected row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Nothing to show yet             | `.empty-catalog` pattern                                      | Line icon in `.empty-icon`, one short heading.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Waiting for data                | `<p role="status">Loading your account…</p>`                  | Text, not spinners or skeletons.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Signed-out home                 | `.front-page` with `SignInCard`                               | Logo in the header only, "Slice OS" heading, the sign-in card. Screenshots in `docs/images/front-page/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| History or audit entries        | `.activity-list`                                              | `time` in muted 12px; raw detail inside `details`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Interface icons                 | Inline SVG, 24px viewBox, 1.5px `currentColor`                | Decorative icons get `aria-hidden="true"`. Do not add an icon library. Not for app icons.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

If a pattern you need is missing, build it once in the shared place, using the tokens above, and add a row to this table in the same PR.

## Voice and copy

Follow the [communication standard](../AGENTS.md#communicate-as-a-business-partner-and-teacher) in AGENTS.md: plain business language, outcome first.

- **Buttons** are verbs describing the result: "Open", "Save access", "Add member". Avoid "Submit", "OK" and "Click here".
- **Headings** name the thing: "Applications", "Organization", "Recent activity".
- **Errors** say what happened and what to do next, without technical detail or private data, for example "We couldn't save these changes. Reload latest changes and try again." Never show stack traces, IDs from the database or raw provider messages.
- **Permission messages** say who can act: "A Slice admin must make changes to this member."
- **Roles have one name each.** On an app a person is a **Viewer**, an **Editor** or an **Owner**. The person with every permission across Slice is a **Slice admin**, never an "owner", and someone given members or levels to manage is a **Membership admin**.
- **Empty states** state the fact plainly: "No apps have been shared with you yet", "No members found." On an empty workspace: "Nothing here yet", then what to do.
- Use synthetic names and emails in examples, screenshots and fixtures.

## Accessibility

Target WCAG 2.1 AA. The browser tests run axe with the `wcag2a`, `wcag2aa` and `wcag21aa` rules; passing them is required but does not cover everything below.

- Every page keeps the skip link and a single `main#main`.
- Every control has a visible label or an accessible name. Icon-only controls need `aria-label`.
- Focus is always visible: 3px `--accent` outline (offset 3px on controls, 6px on links). Do not remove outlines.
- Everything works with a keyboard in a sensible order. Use `button` for actions and `a` for navigation; no clickable `div`s.
- Announce changes: `role="status"` for progress and results, `role="alert"` for errors.
- Links that open a new tab say so to screen readers: `<span className="sr-only"> (opens in a new tab)</span>`.
- Do not rely on hover. Anything revealed on hover is also available on focus or tap.
- Keep motion to simple color transitions. Anything larger must respect `prefers-reduced-motion`.
- Decorative images and initials are `aria-hidden="true"`; meaningful images have specific `alt` text.

## Responsive behavior

- Design for 390px wide phones and 1280px laptops; check both before review.
- The page never scrolls sideways. Only tab rows and `pre` blocks may scroll horizontally inside themselves.
- Long names and emails wrap (`overflow-wrap: anywhere`) or truncate with an ellipsis where space is fixed, as in `AccountNav`.
- Two-panel screens stack at ≤800px; action rows stack at ≤500px.

## App modules

- Render inside the platform shell; do not add another header, logo, footer, theme or global stylesheet.
- **One approved exception:** the alumni directory has its own colours, typefaces and person tiles, agreed with the maintainer. Its values live in `platform/apps/alumni/ui/alumni.css` and are explained in [its README](../platform/apps/alumni/README.md#how-it-looks). Do not copy them into another app.
- Use the shared classes and `@slice/ui` components. App-specific styles stay in the app folder and use the tokens above.
- Do not add UI frameworks, component libraries, icon packs or web fonts without maintainer agreement.
- Public metadata in `app.json` (name and description) shows on the Slice OS tile. Keep the name short and the description to one plain sentence saying who it helps and how.

## Review checklist

Copy this into the PR's Validation section for any visible change, marking each item.

- [ ] Uses existing components and tokens; any new pattern is shared and added to this profile.
- [ ] No new colors, fonts, shadows, icon libraries or UI frameworks.
- [ ] Copy is plain, sentence case, verb-led on buttons; errors explain the next step and expose no private data.
- [ ] Keyboard-only walk-through done; focus is visible and in order.
- [ ] Labels, accessible names and `role="status"`/`role="alert"` are in place; `pnpm test:e2e` axe checks pass for covered screens.
- [ ] Checked at 390px and 1280px wide; no sideways page scroll.
- [ ] Screenshots at both widths attached, containing synthetic data only.

## Known gaps

These are real differences between today's code and this profile. Fix them in focused PRs; do not copy them into new work.

- **Hard-coded colors.** Most values above are typed as hex in `globals.css` and `packages/ui/src/app-tile.tsx` instead of CSS variables. New code should use variables; a follow-up should add the missing ones (for example `--page`, `--surface`, `--accent-hover`).
- **Form control borders are too faint.** `#cfcec6` on white is about 1.6:1, below the 3:1 that WCAG 2.1 asks for the boundary of an input. axe does not catch this. Darken the border in a dedicated PR and recheck screenshots.
- **App page shell is incomplete.** `platform/app/apps/[appId]/[[...path]]/page.tsx` renders a plain text header without the logo, skip link, `main` id or `AccountNav`. App modules should look like Slice OS; the platform owner should bring this shell in line.
- **No automated design check.** CI checks accessibility rules with axe but does not check tokens or copy. Reviewers and this checklist carry that today.

## Changing this profile

Propose changes in a PR that updates this file, the affected CSS or components, and screenshots together. Explain the reason (for example, a contrast fix or a pattern two apps need). Brand changes, such as the logo, accent color or font, need maintainer agreement before implementation.

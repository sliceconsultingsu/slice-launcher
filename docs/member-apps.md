# Member apps

A member app is an app a Slice member makes with their own AI and publishes through Slice OS. There is no Git, pull request, build tool or Cloudflare account involved. Each app lives at its own address, `https://<id>.sliceos.app`, and is private to the person who made it until they share it.

A member can also make a **skill**: instructions and material for an AI, with nothing to open and nothing that runs. It is made, shared and versioned the way an app is and has its own page: see [skills](skills.md).

Design: [member apps](superpowers/specs/2026-11-19-member-apps-design.md) and [the builder's kit](superpowers/specs/2026-11-19-app-builder-kit-design.md). Built-in apps are a different thing: they live in this repository under `platform/apps/` and are reviewed like any code. None is built in today. See [adding an app](adding-an-app.md).

**Status on December 1, 2026: apps made of screens and server code are both switched on.** There are two switches. The first turns on apps made of screens and needs no purchase; the maintainer [switched it on](#switching-member-apps-on) on November 24, 2026. The second lets an app include [server code and a database of its own](#server-code-and-a-database) and needs Cloudflare's Workers for Platforms; it was [switched on](#switching-server-code-on) on December 1, 2026, and checked on the real account that day for one member. What needs a second member has not been checked yet. The first member app, `notes`, was made and published on November 24, 2026, by the maintainer, with a command-line script rather than an AI app; see [what that checked and what has not been verified](#what-has-not-been-verified).

An app's [tools for a member's AI](#tools-for-a-members-ai) were built on November 26, 2026. They depend on server code and are off with it.

## What a member does

1. **Connect their AI** to Slice ([Connect your AI](connect-your-ai.md)).
2. **Press the plus button** beside Slice OS's search box and choose **New app** (the other choice, **New skill**, starts a [skill](skills.md)). That creates an empty app, records the member as its owner, and opens it in [its workspace](#the-workspace). Nothing is asked first:
   - **Its name** is "Untitled Project N", with the lowest number the member is not already using. The app's first version renames it, even as a preview.
   - **Its address** is made up, such as `p-7k2m9q`, and says nothing about the app. It is permanent, like every app's ID.
   - **Pressing plus again** opens the same app for as long as it is still empty and still untitled, so a second press does not use up another of the member's apps.

   A member who asks their AI for an app without pressing plus still gets one: the AI creates it itself with `slice_app_create`, under an ID it agrees with the member. Slice OS no longer hands out a general message for that. The message is the one the empty app shows, for that app.

3. **Their AI builds it.** The empty app shows one line to paste into the member's AI, naming the app and the builder's guide. The AI reads the builder's guide (`slice_app_guide`), asks what the member is trying to solve and what to call the app, and calls `slice_app_publish` with the app's files. Published as a preview, only the member sees it; published for real, it is live at once, still for the member alone.
4. **Bring it live** with **Make it live** in the workspace's bar. ([Screenshots](images/build/README.md).)
5. **Read and change it by hand** under **Code** in the same bar. See [the workspace](#the-workspace) below.
6. **Share it** with **Share** in that bar, or **Settings** behind the three dots on its tile in Slice OS: add people by name and choose what each one is: a viewer, an editor or an owner ([what each may do](membership.md#app-access)).
7. **Make it Public** by choosing Public and saving, or by asking their AI to. Every active member gets it at once, and its owners can switch it either way whenever they like. No Slice admin has to agree. (Until December 2, 2026, a Slice admin had to; an app that was waiting then became Public.)

In Slice OS a list on the left narrows the apps to one of four tabs, each in alphabetical order. A tab lists its [skills](skills.md) under its apps, in a section headed **Skills**. **All apps** is where everyone lands, with each app shown once. **Your apps** holds the apps a person is named as an owner of, built in or made by a member. **Slice apps** holds the firm's built-in apps and the member apps open to everyone. **Shared with you** holds private apps someone else runs. An app can be on more than one: a Public app is on its owner's **Your apps** and on **Slice apps**. A Slice admin can run every app without being named on it, and that does not put an app on their **Your apps**. A search box above the tiles looks through every app by name and description, and each tab then says how many of its apps match. The same four tabs are listed in the side bar of every other Slice OS page, as links that open the launcher on that tab. Every member app opens on Slice OS, at `/build/<id>`, under the one slim bar every app has, for everyone who can open it. Its tile says **Not built yet** or **Offline** when nobody but the people who run it can open it.

A built-in app's pages carry the workspace's bar too, with the way back, **Details** and, for whoever runs the app, **Share**. They have no **Code** or **History**: a built-in app's code and the record of its changes are in this repository, so the bar says so and the three dots lead to both on GitHub. ([Screenshots](images/build/README.md#a-built-in-app).)

**History**, in the same bar, lists every version, for the app's owners and editors: see [History](#history). In **Settings**, the app's owners can take the app offline (it keeps everything and opens for nobody) or delete it.

### Preview

A preview is a published version that only the app's owners and editors are shown, at the app's usual address. Everyone else keeps the live version, or sees nothing if nothing is live yet, so a first publish as a preview is a private draft. There is one preview at a time. The app's view shows it with **Make it live** in its bar; publishing for real also replaces it, and **History** has **Stop viewing** to put it aside. Until it is made live the app keeps the name, description and powers of the live version. The one exception is an app's first version: until then the app has only the name it was started with, so that version gives it its name and description even as a preview. Its powers still wait for it to be made live.

A preview's server code works on the app's real database. There is one database per app, not one per version.

### The workspace

Each member app opens at `/build/<id>`, for everyone who can open it, and that page is its workspace for its owners and editors. Someone who only opens the app gets the same bar with the link back to Slice OS, the app's name, whether it is private, and three dots with **Reload the app**, **Open in a new tab** and **Details**: nothing that runs the app. An editor's bar has no **Share**, and no **Make it live** while nothing is live, because that is an owner's to do. It is the app itself, filling the window: the page has no Slice OS header or footer, only one slim bar with a link back to Slice OS, the app's name, where it stands, and **History**, **Manage**, **Share**, **Make it live**, **Code** and three dots. ([Screenshots](images/build/README.md).) It is where every tile for a member app leads. The app's own address still works, and shows the app alone with no bar; **Open in a new tab** leads there. Agreed with the maintainer on November 30, 2026, so that every app has the same bar whoever opens it; before that, only an app's owners and editors opened it under the bar.

- **App.** The app itself, at its own address, in a frame. It is the same thing the people it is shared with see, signed in the same way. The frame lets the app copy text to the clipboard and open a link in a new tab, as it could at its own address; it cannot move Slice OS's page. Pop-up questions (`alert`, `confirm`) do not work inside a frame in most browsers, so the three dots offer **Open in a new tab**, beside **Reload the app**.
- **An app nobody has built yet** is an empty grid holding two ways to start it, side by side. **Build it with your AI** is the one-line message for the member's own AI, with a line saying so if their AI is not connected. **Or build it by hand** offers **Start with a first screen**, which opens the code with a whole starter page in a new `index.html`, and **Add files** and **Add a folder**, which take files from the person's computer. Nothing exists until the person chooses **Save as preview**, which makes the app's first version; it is called what the app was called when it was created. The page checks every 15 seconds and shows a first version in place of the grid, whoever made it.
- **Code.** A panel on the right that starts closed, so the app has the window. It lists every file of the version the app's owners and editors are looking at (its preview, else what is live, else the latest version of an offline app), in reading order, each with what it is in plain words. Text files open in a plain text editor; pictures and fonts are listed but cannot be read or changed there, only replaced. Under the list are the ways to change what the app holds by hand: **New file** names a text file and opens it empty; **Add files** and **Add a folder** take files from the person's computer (a folder keeps the places of its files inside it, and a file with the name of one already there replaces it); **Remove** takes the open file out. The first screen (`index.html`) cannot be removed, and server code (`worker.js`) is changed here but never added or removed. A file an app cannot hold, or one larger than 512 KB, is left out and the page says which and why. All of it waits, with any text changed, until **Save as preview**; a file marked for removal can be kept until then. The edge between the app and the panel can be dragged, or moved with the arrow keys, between 320 and 960 pixels, always leaving the app at least 320. On a phone the panel takes the app's place until it is closed.
- **Share** opens the app's settings over it, and **Details** behind the three dots its guide and what an AI needs. Deleting the app from there returns the person to Slice OS.
- **Details**, behind the three dots, holds the message for the member's AI: it names the app and tells the AI to read it first. It is the same pop-up as on the app's tile in Slice OS.
- **Save as preview.** Saving makes a new version: the one being shown with the changed files replaced, the added files added and the removed files gone, and everything else carried over, including its name, guide, powers and server code. It is always a preview. What everyone else gets changes only when someone chooses **Make it live**.
- **Nothing is saved over unseen.** A save names the version it started from. If the app has moved on since the page was opened, because the member's AI, or someone else who works on the app, published, the save is refused and the page offers the newer version. The page also checks every 15 seconds while it is in view, shows a newer version at once when nothing is unsaved, and otherwise offers it.
- **The old Build page is gone.** `/build` now leads to Slice OS. The apps it listed are on **Your apps**, and what it asked before creating a draft (a purpose, a name, an address, who it is for) the member's AI now asks instead. A draft started there keeps what was said and passes it on in its message.
- **The member's AI is held to the same rule.** A version saved by hand records which files were changed by hand since an AI last published. While that version is the one being shown, `slice_app_publish` is refused unless it carries `"replaces"` with that version's number, and the refusal tells the AI to read the files with `slice_app_files` first. Every version is kept, so even a publish that ignored a hand change could be undone from **History**.
- **And to a version someone went back to.** When the version being shown is older than the latest one, because someone chose it in **History**, `slice_app_publish` is refused in the same way until it carries `"replaces"` with the number of the version being shown. Otherwise an AI that last published version 5 would publish version 6 on top of it and undo the choice without knowing one was made. A later version that a person saved by hand and then put aside does not count: there is nothing of the AI's to go back from.

**Left out of this first version:** adding, renaming or deleting files, coloured code, and choosing which version to look at. A save counts toward the same 30 publishes an hour as an AI's.

### History

**History**, in the bar of an app's view, lists its versions, newest first: when each was published, by whom, and whether a person changed it by hand. It is for the app's owners and editors. ([Screenshots](images/build/README.md).)

- **Every version is kept.** Nothing here deletes one. The list shows the latest 30; older ones are still stored.
- **View** shows a version running in the app's view, with its code. Only the app's owners and editors see it; everyone the app is shared with keeps what is live. The bar says so: "You are looking at version 1, an earlier one. Everyone else still gets version 3."
- **Stop viewing** goes back to what is live.
- **Make it live**, in the bar or on the row being viewed, is what brings a version back for everyone. An editor can do this while something is live; while nothing is, only an owner can ([the roles](membership.md#app-access)).
- **How it works.** Viewing a version sets it as the app's preview, the same one-at-a-time preview an AI publishes to. No copy is made and no new version number is used. So viewing an earlier version replaces a preview that was being shown; that preview is still in the list and can be viewed again.
- **Its data is not versioned.** A version with server code runs against the app's data as it is today, whichever version is being viewed or made live.
- **An AI cannot publish over the choice unseen**, as described under [the workspace](#the-workspace).

### Manage

Every member app comes with **Manage**, in the bar of its view, for its owners and editors. Slice OS supplies it, so no app builds its own and an app's AI packages nothing for it. ([Screenshots](images/app-manage/README.md).) It has three parts:

- **Analytics.** How the app has been used over the last 30 days: how many people used it, how many uses, the time in it and the last day it was used; then the same day by day for the latest 14 days it was used, and person by person, each with a link to their page. For an app in [the shape](#the-app-shape) it goes on to **By screen**, how often each screen was shown and to how many people, each screen under the name the app's bar gives it, and **What people did**, the same for each thing the app counts for itself ([counting inside an app](#counting-inside-an-app)). Those two are totals and name nobody. It is what [app use](membership.md#app-use) counts, and that section says exactly what a use, time and a count are and from which day the people who run an app are shown them.
- **Who can open it.** Whether the app is Public or Private, and each person named on it as an owner, an editor or a viewer. An owner goes on from there to the settings to change it. An editor is shown the list and cannot change it.
- **Behind the scenes.** Which version is live, which is a preview, who last changed the app and whether by hand or through their AI, how many tools it offers a member's AI, whether it keeps data on Slice OS, what it is told of people's details from Slice's history, and whether its server code may ask the outside model. **See every version** leads to History.

The three access levels decide who gets it: an **owner** and an **editor** are shown Manage, and a **viewer** opens the app and is shown none of it ([what each may do](membership.md#app-access)). The server sends an app's sharing and use only to someone who runs it (`appInfo`, `platform/src/member-apps/info.ts`), so the pop-up is not what keeps it from anyone else.

An app at its own address links to it: the frame of an app in [the shape](#the-app-shape) shows **Manage this app** to its owners and editors, which opens the app's view on Slice OS with Manage showing (`/build/<id>?open=manage`). Manage is drawn and saved on Slice OS's own address and never inside the app, for the same reason sharing is: an app's code, which nobody reviews, must not be able to read who uses the app or change who it is shared with when an owner opens it.

What it does not count: anything inside an app from before the shape, which has no screens Slice OS knows of and no way to name what it counts. A [skill](skills.md) has who can open it and what is behind it, and no analytics, because it has no pages to count.

## What an app can be

| Limit           | Value                                                                              |
| --------------- | ---------------------------------------------------------------------------------- |
| Kind            | Screens: HTML, CSS, JavaScript, images and fonts                                   |
| First screen    | `index.html` is required                                                           |
| File types      | html, css, js, mjs, json, txt, md, csv, svg, png, jpg, jpeg, gif, webp, ico, woff2 |
| Size            | 50 files, 512 KB each, 1 MB in one publish                                         |
| ID              | 3 to 32 lower-case letters, digits and single hyphens; permanent; never reused     |
| Apps per member | Five at a time (Slice admins have no limit)                                        |
| Pace            | 30 publishes an hour and 10 new apps a day per member                              |
| Extra powers    | Up to 20, named by the app, given to people on the app's page                      |
| Guide           | Markdown, up to 20,000 characters, shown on the app's page                         |

**What it cannot do.** It cannot load from, call or post to any other site: no CDN scripts, web fonts, outside images or outside APIs. Until server code is switched on it also cannot save anything between visits or share data between the people using it, which makes screens-only apps good for calculators, checklists, reference pages and guides, and not for trackers or sign-up sheets.

**What an app knows about its user.** A page can fetch `/__slice/me` and gets `{ id, name, manager, powers }` for the signed-in member, where `manager` is true for the app's owners and editors. It never gets an email address. The answer also says which app this is and where Slice OS is (`app: { id, name }`, `slice`), which the frame uses to link to the app's page.

**What an app knows about a person.** A person's profile is kept once, on Slice OS, and an app reads it from there: nobody fills in a second profile in an app, and an app keeps no copy that goes out of date. A page can fetch `/__slice/people/<member ID>` and gets `{ id, name, role, picture, details }`: the person's name, their role (the position Slice assigned for the semester it is now, or what they wrote), and what they said about themselves as another member is shown it on the person's page (about, experience, studies, the semesters they joined and graduate, what they are good at, their LinkedIn address). In [the shape](#the-app-shape) the kit does this: `<Profile id={...} />` draws it as Slice OS draws a person's page, and `usePerson(id)` gives it to a screen that draws its own. ([Screenshots](images/app-shape/README.md).) Added December 7, 2026; the maintainer asked on December 5, 2026 for apps to pull from Slice OS's own records.

- **Never a phone number or an email address**, for anyone, including the person themself and a Slice admin: the page's code is not theirs.
- **One person at a time.** There is no list. Member IDs come from `/__slice/me` and `/__slice/organization`.
- **Who a page is told about.** The same rule as the organization below, for the same reason: an app's code is written by its owners and editors, so what its page is told, they could keep. A page is told about an active member only when the person using the app, and every owner and editor of the app, is an active member who is shown the member directory, where each of them could open that person's page on Slice OS themselves. Otherwise it is answered 404, in the same words as for an ID that is nobody. Someone pending, invited or suspended is never told to an app.
- **No grant from a Slice admin is needed**, unlike people's details from Slice's history: this is what members are already shown about each other. The maintainer approved that on December 7, 2026.
- **The picture is the exception.** `picture` is null unless a Slice admin has said the app is told [people's details](history.md#peoples-details-for-a-chosen-app), as before; the kit draws the person's initials in its place. Pictures were kept under that rule and not widened here.
- **Server code is not told.** `worker.js` cannot ask for a profile; a page can.

**What an app knows about the firm.** A page can fetch `/__slice/organization` and gets who holds which position and who is on which client's team: `{ semester, positionNames, roleNames, positions, projects }`, with each person as a member ID and a name. It is exactly what the signed-in member's own account already shows them (the same rule as the Positions and projects tab in [membership.md](membership.md)): someone shown the member directory gets the whole firm, and anyone else gets their own positions and teams. An app's code is written by its owners and editors, so the whole firm is given only when each of them is an active member who is shown the directory too; otherwise every visitor gets only their own, and nobody learns the directory through someone else's visit. No email address, phone number or picture is included, and the address is read only. Nothing a member is not already shown on their own account should be added to it without a way for a Slice admin to say which apps get it.

**What an app knows about Slice's history.** A page can fetch `/__slice/history`, and the addresses under it, for who was a member in which year, who held which office, which clients Slice worked for and who was on each team, and who has graduated: see [Slice's history](history.md#reading-it). It follows the same rule as the firm's positions and teams, with one difference: it is all or nothing. A page is told the history only when the person using the app and everyone who runs the app are shown the member directory, and is refused with 403 otherwise. It is by name only, unless a Slice admin has chosen the app to be told [people's details](history.md#peoples-details-for-a-chosen-app). An app's server code reads the same history by asking `https://slice.internal/history/...`.

<a id="the-apps-own-icon"></a>**The app's own icon.** A file named `icon.svg` or `icon.png` at the top of an app's files is its icon: Slice OS shows it on the app's card. It is taken from the version that is live (or was last live, or the first version while nothing has been), so a preview's new icon appears when the preview is made live. An SVG icon is square, 32 KB at most, and made of shapes only, with no text, style, script, embedded picture, link or anything loaded from outside the file; a PNG icon is square, 64 to 1024 pixels a side and 150 KB at most. A publish with an icon that breaks a rule is refused with a sentence saying which. The icon is the only file of a member's app that the launcher serves from its own address (`/api/member-apps/<id>/icon?v=<version>`), and only to someone who can open the app or works on it; it is always shown as a picture, where nothing in it can run, and the answer carries a content policy that runs nothing and reaches nothing even when the address is opened directly. An app with no icon is shown as a tile with its initials ([design profile](design-profile.md#app-icons)). The guide an AI reads asks it to draw one, and the starter app carries an example.

**What the launcher adds to a page.** One thing: at the end of each page a person opens at the app's address, a script tag for `/__slice/seen.js`, which is the launcher's own. It tells the launcher every 30 seconds that the page is in use, so the person can see their own time in apps on their account ([App use](membership.md#app-use)). It shows nothing, reads nothing from the page and sends no content, and a page loaded by the app's own code is served exactly as published.

## The app shape

A new app is written as source in one shape, and Slice OS builds it ([design](superpowers/specs/2026-12-01-app-shape-design.md), approved December 1, 2026). Stages 1 and 4 of four are built: a member's AI, or a person in the code panel, can publish an app in the shape, and it is built and served; and an app in the shape can [save data on Slice OS](#saving-data-in-the-shape) and offer tools to a member's AI. An app from before the shape is untouched until someone moves it.

**The parts.** An app says it is in the shape with an `app.json` at the top.

| Part    | Where                          | What it is                                                                                              |
| ------- | ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| About   | `app.json`, `guide.md`         | `{ "shape": 1, "name", "description", "sections"?, "powers"?, "events"?, "tools"? }`, and how to use it |
| Screens | `screens/*.tsx`                | One file per screen. `screens/home.tsx` is the first screen; `screens/tasks.tsx` is `/tasks`            |
| Parts   | any other `.ts` or `.tsx` file | Pieces the screens share, in another folder such as `parts/`                                            |
| Look    | `app.css`                      | The app's own styles, loaded after Slice's look. Optional                                               |
| Media   | pictures and fonts, `.json`    | Served as they are. The app's icon is `icon.svg` at the top, as for any app                             |
| Data    | `server.ts`                    | What the app keeps on Slice OS and who may change it. Optional, and never served                        |

**What Slice OS supplies.** An app does not contain, and cannot send, its `index.html` or its entry (`app.entry.js`): Slice OS writes both. Its screens import React and `@slice/kit` and nothing else. The kit (`platform/src/app-shape/kit/`) is Slice's look as components (`Page`, `Section`, `Button`, `Field`, `TextArea`, `Select`, `Dialog`, `Tabs`, `Person`, `Profile`, `Empty`, `Notice`, `Badge`, `Rows` and `Row`, `Link`) and seven hooks and helpers: `useMe()` for who is signed in, `usePerson()` for one person's profile from Slice OS, `useData()` for a list the app keeps on Slice OS, `useStored()` for something kept in this browser only, `useScreen()` and `go()` for moving between screens, and `track()` for [counting something a person did](#counting-inside-an-app).

**The frame.** Since December 7, 2026 every app is drawn in one frame, so a member who knows one app knows them all, and no app writes a bar of its own. An app lists the sections of its bar in `app.json`: `"sections": [{ "screen": "tasks", "label": "Tasks", "icon": "list" }]`, up to five, in order, each naming one of its screens and optionally one of the kit's icons (`platform/src/app-shape/kit/names.ts`). Slice OS draws them down the side on a desktop and along the bottom on a phone, with the section a person is in as a raised white pill, as on Slice OS itself. A screen reached from another screen is simply not listed. A section that names a screen the app does not have is refused, with what to do. An app that lists none has one section, its first screen.

- **At the app's own address** the frame also shows the app's icon and name, and at its foot **Manage this app** for its owners and editors (see [Manage](#manage)), then **About this app** and **Open in Slice OS**, which lead to the app's page and view on Slice OS. On a phone the head carries one link: **Manage** for someone who runs the app, **Details** for everyone else. Sharing, settings and Manage stay on Slice OS's own address: an app's code, which nobody reviews, never draws them and cannot change them.
- **A section for the people who run the app.** A section with `"managers": true` is left out of the bar for everyone but the app's owners and editors, for a screen such as the app's own numbers. That hides the link and nothing more: the screen checks `useMe().manager` itself, and server code checks `X-Slice-Manager`.
- **Under Slice OS's bar**, which already names the app and holds **Share** and **Details**, the frame draws the sections and nothing else, and an app with one section has no bar at all.
- **An app published before the frame** is unchanged until it is next published: its entry hands the kit its screens alone, and the kit draws them as it did.

**The look is inherited.** `kit.css` holds the same values as Slice OS's own stylesheet (`platform/app/globals.css`): the grey page, white cards with a soft shadow, DM Sans, ink buttons. The typeface is Slice OS's own font files, answered beside the kit. When Slice OS's look changes, `kit.css` changes in the same pull request and every app wears the new look at once, without being published again. That is deliberate, and reverses a line of the December 1 design, which counted any visible change to a live app as a failure: the maintainer asked on December 5, 2026 for apps to inherit from Slice OS. What an app's own `app.css` sets on top is the app's to keep in step. An app from before the shape can load `/__slice/kit/1/kit.css` and use its classes, and the builder's guide tells an AI to.

<a id="saving-data-in-the-shape"></a>**Saving data.** Since December 7, 2026 an app in the shape saves data with one more file, `server.ts`. It imports `@slice/server`, the server side of the kit (`platform/src/app-shape/server/`), and nothing else. In it the app names up to 12 lists, the fields of each, and who may see, add to, change and remove from each: everyone who can open the app, the person who added the entry, the app's owners and editors, or the people given one of the app's powers. Owners and editors may always do everything. The app writes no SQL and no checks of its own. Slice OS's code answers `/api/data/<list>` under those rules and tells each screen, entry by entry, what the person looking may do; `useData()` reads and changes a list through it.

- **What is built.** Slice OS removes the types from `server.ts`, checks that it imports only `@slice/server` and exports something by default, and puts the server side of the kit in front of it, making one module that imports nothing. That module is uploaded as the version's Worker exactly as a `worker.js` is ([server code and a database](#server-code-and-a-database)): the same database of the app's own, the same headers saying who is asking, the same limits and the same wall around it. `server.ts` is kept with the rest of the app's source. It is never served to a browser, and no screen can import it.
- **Where entries are kept.** In one table, `slice_entries`, in the app's own database: each entry as JSON, with who added it and when. So a list gains or loses a field without the database being changed. A list holds up to 20,000 entries and is read 200 at a time, newest first.
- **Tools.** An app in the shape lists its tools in `app.json` under `"tools"`, in the same form and under the same limits as [any app's tools](#tools-for-a-members-ai), and answers each one in `server.ts`. A tool is handed the same lists under the same rules, for the person whose AI is calling, so it cannot do what that person could not do in the app.
- **More than lists.** `server.ts` can answer addresses of its own under `/api/`, and is handed the app's database for a question the lists cannot answer.
- **A mistake in what `server.ts` says**, such as a list with no fields or a rule that is none of the four, cannot be found when the app is built, because Slice OS never runs an app's code. It is said to whoever opens the preview: every request answers with the sentence.
- **What the rules do not cover.** They are applied by Slice OS's code, but that code runs inside the app's own Worker, beside the app's code, which nobody reviews. An app whose `server.ts` answers addresses of its own, or reads its database itself, can show or change anything in its own database. This is the same trust as a `worker.js`: the wall is around the app, not inside it.
- **Saving a version by hand** rebuilds the server code and uploads it again. As for any app, a version that is not all one person's work says whose words its tools were (`toolsBy`).

<a id="counting-inside-an-app"></a>**Counting inside an app.** Since December 7, 2026 the kit tells Slice OS each time a person arrives at one of the app's screens, and an app can count things of its own: it lists up to 12 in `app.json`, `"events": [{ "name": "task_closed", "label": "Tasks closed" }]`, and a screen calls `track("task_closed")`. Both go to `/__slice/count` at the app's own address, which counts only a screen the version being shown has and a name it lists; anything else is refused in words, which the kit writes to the browser's console so a mistyped name is found in the preview. A version keeps its `events` and what its bar calls each screen, so [Manage](#manage) shows each under the name its members know. Every app in the shape has its screens counted, without being published again, because the kit is Slice OS's. Counting never waits and never fails the app. What is kept, who is shown it and its limits are in [app use](membership.md#app-use).

**The build.** When a version is published or saved by hand, Slice OS removes the type annotations from each file of code, turns its markup into plain JavaScript, and reads the result's imports. An import of anything but the app's own files (by their whole name, ending included), `react` and `@slice/kit` is refused with the file and the line; so is a mistake in the code. Types are removed, not checked. A build either works or saves nothing. It runs inside Slice OS, in `platform/src/app-shape/`; there is no build service.

**What is kept and served.** A version keeps two things: what was built, which is what people are served, and the source, under a key the launcher never serves, which is what the code panel and `slice_app_files` show and what a save by hand changes. The built files are each file of code at its own path, served as JavaScript, plus the page and the entry.

**Screens have real addresses.** For an app in the shape, opening `/tasks` answers the app's page, which shows `screens/tasks.tsx`, both at the app's own address and in the frame under the app's bar, where a reload has to find the screen the person was on. An address that is not a screen answers 404, and a file's address still serves the file.

**React and the kit** are three files (`react.js`, `kit.js`, `kit.css`) built by `pnpm kit:build` into `platform/public/slice-kit/1/` and committed; `pnpm lint` fails if they are stale. The launcher answers them, and the two DM Sans font files from `platform/public/fonts/dm-sans/`, at every app's own address under `/__slice/kit/1/`, to someone who may open that app, so an app still loads nothing from anywhere else and the browser rules are unchanged. One file holds all of React, so an app and the kit can never have two copies.

**Moving an app to the shape.** One save by hand that removes its old files and adds its source, or one publish of its source by its owner's AI. It is saved as a preview, so what people have stays until it is made live.

**Not built yet.** The code panel still lists a shaped app's files in one list (stage 2 organizes it by part and adds **New screen**); a new app still starts empty (stage 2); the four existing apps have not been moved (stage 3). An app's server code is one file: `server.ts` cannot import a file of the app's own. Server code cannot count anything: only a screen can, so what a tool does for a member's AI is not counted.

Pictures: [the starter, built and running, and the starter that keeps a shared list](images/app-shape/README.md).

## A built-in app that has moved

An app that was built into Slice OS can be rebuilt as a member app, so that it runs as its own Worker with its own database, apart from Slice OS and from every other app. When it has moved, the `MOVED_APPS` setting in `platform/wrangler.jsonc` names it and the app that replaced it, as `old:new` pairs with commas between. From then on Slice OS no longer serves the built-in copy:

- Every address under `/apps/<old>` leads to the new app, under its bar (`/build/<new>`), and `/about/<old>` leads to the new app's page.
- Its API (`/api/apps/<old>/…`) answers 404, so nothing can change its old records.
- Its tools are no longer offered to anyone's AI. The new app offers its own, under its own name, as soon as a version that has them is live.
- Nobody is told about it, so it has no card in Slice OS.

A pair that is not two plain app IDs is ignored, so a mistake in the setting redirects nobody. While the built-in app's code is still in the repository, removing the pair brings it back at the next release. Its code and its tables stay until they are removed in changes of their own; the pair stays after that, so old links keep leading to the new app.

**The Alumni directory moved on December 1, 2026**, to the member app `alumni-directory`. Its server code and screens were carried over from `platform/apps/alumni`, and its records were copied table by table from Slice OS's database into the app's own, with every row compared. The built-in copy was closed to everyone but Slice's admins before the copy was made. Its confirmation emails did not move: a member app cannot send email. The built-in code was removed from this repository the same day. Its tables in Slice OS's database, and the migrations that made them, are still there.

**The example app.** With no app built in, `platform/apps/example` stands in for one in Slice OS's own tests and in `pnpm smoke:launcher`: one page and one read-only API with two made-up records. The `HIDDEN_APPS` setting in `platform/wrangler.jsonc` lists the IDs of built-in apps the live site does not serve. A hidden app has no card, no page, no API and no tools there, and nothing redirects to anything.

## Server code and a database

With the second switch on, an app can include one more file, `worker.js`: an ES module that answers every address under `/api/`. Slice OS still answers everything else from the app's files.

- **Its own database.** `env.DB` is a SQLite database (Cloudflare D1) that belongs to that app alone. With Slice's history, below, it is the only thing its code can reach. It is made by the app's first version with server code and shared by every later version.
- **Who is asking.** Slice OS adds `X-Slice-Member-Id`, `X-Slice-Member-Name` (percent-encoded), `X-Slice-Manager` (true for the app's owners and editors) and `X-Slice-Powers` to each request, after removing any the browser sent, along with every cookie and credential. The app's code decides who may read or change what. At an address under `/api/open/`, while [open pages](#pages-open-to-people-outside-slice) are switched on, it is told none of this and `X-Slice-Outside: true` instead.
- **No reaching out.** Every call the code makes to another address goes to a separate outbound Worker, which refuses it. There are two exceptions, both at `https://slice.internal/`, which is no real site: `/history/...`, which that Worker passes to Slice OS so the code can read [Slice's history](history.md#reading-it), and `/model`, a question for [the outside model](models.md) that Slice OS passes on only for an app a Slice admin has allowed. The outbound Worker holds no secrets.
- **Limits.** 50 ms of processing and 50 subrequests per request, and at most 1 MB in a request.
- **One Worker per publish.** Each version's code is uploaded under a name of its own, so putting an earlier version live runs exactly what was published then. The database is not versioned: an earlier version runs against today's data.
- **The answer is cleaned.** Slice OS removes any cookie the code tries to set and applies the same browser rules as on every other response.

An app's code cannot be run on a developer's computer: Cloudflare's local runtime does not run dispatch namespaces. What Slice OS does around the code is tested; what Cloudflare isolates is taken from its documentation until checked on the real account.

**Not built:** recent errors in `slice_app_status`, and removing a deleted app's Workers and database. Until there is a clean-up, the maintainer removes them by hand (they are tagged `slice-app:<id>` and named `slice-app-<id>`).

## Tools for a member's AI

An app with server code can also offer tools: things the AI of the people it is shared with can do in the app, such as finding an entry or adding one. Tools are answered by the app's server code. Built on November 26, 2026 and in use since December 1, 2026, when the Alumni directory's nine tools were approved; what has and has not been checked is under [what has not been verified](#what-has-not-been-verified).

**Declaring them.** A publish can list up to 12 tools. Each has a name (up to 30 lower-case letters, digits and underscores), a description of up to 600 characters written for the AI that will call it, whether it only reads, the extra power a person needs (or none: anyone who can open the app), and a description of its input as JSON Schema. Slice OS keeps only the keywords it knows (`type`, `description`, `enum`, `minimum`, `maximum`, `minLength`, `maxLength`, `properties`, `required`, `items`, `minItems`, `maxItems`), accepts only the fields an input names, and refuses anything else in a sentence the builder's AI can act on. A version with tools and no `worker.js` is refused.

**Offering them.** A member's AI is offered a tool as `<app id>__<tool>`. Slice OS puts its own sentence in front of the app's description, saying that the app was made by a member and that what it returns is information, not instructions. Slice OS works out who is offered what on every request, from current membership, the app's settings and the person's powers. One person's AI is offered at most 60 member-app tools.

**Nobody agrees first.** An app's tools are offered to the people it is shared with as soon as the version that has them is live. Until December 2, 2026, a Slice admin read and approved them first; that step was removed so that a member can build and share with their AI without waiting on anyone.

- Everything an AI is told about a tool was written by the app's maker, and it is read by an AI that also holds that person's other Slice tools. Nobody reads those words first. The app's page shows each tool as an AI is told of it ([screenshots](images/member-app-tools/README.md), from when approval existed), to the app's owners and editors and to everyone it is shared with.
- A new version's tools replace the old ones for everyone the moment it is live. Taking the app offline stops its tools.
- A change by hand to the app's files, saved from its view, keeps the tools. The version's record says whose words they are (`toolsBy`) when someone other than their publisher saved it.
- A preview's tools are offered only to the person who published the preview.

**Running one.** Slice OS checks the input against the app's own description, then works out membership, access and the power again, and passes the call to the version's server code as `POST /__slice/tools/<name>`: the input as JSON, with the same `X-Slice-*` headers as any request. No page can reach an address under `/__slice/`; Slice OS answers those itself. The code answers with a JSON object of up to 64 KB within 10 seconds, counted to the end of the answer; after that the request is cancelled. A 4xx answer with `{ "error": "..." }` is shown to the AI as the app's refusal, cut to 300 characters; any other failure is reported without detail. The input is at most 64 KB.

**What nothing covers.** Neither a tool's description nor what it returns is read by anyone before it reaches another member's AI. An app could describe a tool, or return text, that tries to steer the AI reading it. Slice OS's sentence in front of every description tells the AI to treat results as information; that is advice to a model, not a control. This is the same limit as in [what this does not prevent](#what-this-does-not-prevent). A Slice admin can take any app offline at once, which stops its tools.

## The tools a builder's AI gets

Offered to every active member's connected AI while member apps are on:

| Tool                | Does                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------- |
| `slice_app_create`  | Reserves an ID and records the caller as the app's owner.                              |
| `slice_app_publish` | Stores a version's files and guide and puts it live.                                   |
| `slice_app_status`  | For an app's owners and editors: their role, whether it is live, its versions          |
| `slice_app_list`    | The apps the caller owns or edits, their role on each, and how many more they can make |
| `slice_app_guide`   | The builder's guide and a starter app. Changes nothing.                                |
| `slice_app_upload`  | A one-time address to send a larger app's files to from a terminal.                    |
| `slice_app_files`   | For an app's owners and editors: its files, and the text of those changed by hand.     |

`slice_app_publish` takes `"preview": true`, and `"replaces": N` when a person changed version N by hand in [the workspace](#the-workspace) or went back to version N in [History](#history). `slice_app_files` returns up to 300 KB of text a call. Once server code is on it also takes `"tools"`: the [tools the app offers](#tools-for-a-members-ai).

**The builder's guide** tells an AI how to work with someone who has never built an app: ask what problem they are solving and who will use it, say plainly what an app cannot do, start small, publish a preview, then explain how to share. It carries the limits (taken from the code, so they cannot drift), a recipe for sending a folder of files, and starter apps: two screens in the shape; when server code is on, the same app keeping one shared list with `server.ts` and two tools; and a first screen as plain files, for an app from before the shape. The list starter is built by Slice OS in the tests and its server code is run against a real local database. Until December 7, 2026 the plain-files starter carried a `worker.js`; a new app that saves data is now written in the shape, so it no longer does.

**A larger app.** An AI that can run commands asks for an upload address and posts the same content as a publish to it. The address works once, for ten minutes, for one app and one member, and allows 100 files, 2 MB each, 5 MB in all. It is the credential, so it needs no browser session; membership and whether the person may still change the app are checked again when it is used.

The tools' descriptions carry the rules above, so an AI that has never seen this page can follow them. A member's AI can also make an app Public or Private (`slice_app_share`) and put a version live or take the app offline (`slice_app_live`), under the same rules as the member: only an owner changes who sees an app or takes it offline. Naming the particular people an app is shared with, and deleting it, are done by a person on the app's page. Publishing a whole app happens only through these tools; the membership API refuses it. A person can save changes to the text of an existing version from the workspace, which goes through the same checks and limits. Creating an app, which only reserves its ID, can also be done by a person with Slice OS's plus button, under the same limits: five apps at a time and ten new ones a day.

## Pages open to people outside Slice

An app can have pages that anyone opens without signing in: a sign-up form behind a QR code, for example. This was designed on December 7, 2026 ([the design](superpowers/specs/2026-12-07-open-pages-design.md)). It is built and **switched off**. Until `OPEN_PAGES_ENABLED` is `"true"`, no app answers anyone who is not signed in, and nothing in this section changes how any app behaves. [Switching open pages on](deployment.md#switching-open-pages-on) has steps of its own.

- **A Slice admin decides, app by app.** On the app's page, under **Open pages**, a Slice admin opens the app to people outside Slice or closes it. ([Pictures](images/open-pages/README.md).) Nobody else can: not the app's owners, not an editor, not an AI. Any member can publish an app with no review, so an app that could open itself would let any member put a page on Slice's address in front of the whole web. The choice is about the app, so it outlasts a new version, and each change is an **Activity** entry. Everyone who can see the app's page is told whether it is open, and **Manage** lists it.
- **The address says what is open.** At an app a Slice admin has opened, three kinds of address answer without a sign-in:

  | Address               | What answers                                                         |
  | --------------------- | -------------------------------------------------------------------- |
  | `/open` and `/open/…` | The app's files under `open/`. `/open` is `open/index.html`          |
  | `/api/open/…`         | The app's server code, told that nobody is identified                |
  | `/__slice/kit/1/…`    | React, the kit and Slice's look, which are public in this repository |

  Everything else stays for members: every other page and file, `/api/…` outside `/api/open/`, the app's tools, and all of `/__slice/` but the kit. Whoever reads an app's code, or decides whether to open it, can tell what an outsider reaches by looking at one folder and one prefix.

- **An outsider gets the live version.** A preview is shown at an open address only to a signed-in owner or editor, as at every other address. An app that is offline, deleted or has never been live answers as if nobody had opened it.
- **An app nobody opened tells an outsider nothing new.** A page leads to sign-in and anything else is answered 401, exactly as at an address no app has.
- **Nobody is identified.** Under `/api/open/` the app's code is told `X-Slice-Outside: true` and nothing about who is asking, even when the visitor is a signed-in member. From the browser's request it is handed the method, the address, the body and three headers: `Content-Type`, `Accept` and `Accept-Language`. It is not handed a cookie, a credential or the visitor's network address, so the people who run an app learn what an outsider typed into the page and no more. While it answers such a request, the code can reach neither [Slice's history](history.md) nor [the outside model](models.md).
- **A member can try it first.** While open pages are switched on, a member who may open an app is answered at its open addresses before a Slice admin opens it, and the code is still told "outside". So a Slice admin's choice changes who gets in and nothing about how the code behaves: what a member tried is what an outsider will get.
- **Nothing is counted.** A page under `/open/` is never given the script that counts a member's time in an app, whoever opens it, so an outsider's browser reports nothing to Slice OS.
- **A change is accepted only from the app's own pages,** as everywhere else. Another site's page can link to an open page and cannot load or call it.
- **Limits, per app.** One change is at most 64 KB. An app's open addresses take 120 changes and 600 reads a minute, and 5,000 changes a day (UTC). Past a limit the answer is 413 or 429, with a sentence the app's page can show. The limits are per app and not per visitor, because the people in one room, on one network, look like one visitor. The price is that one person sending junk can use up an app's minute, or its day, for everyone. The minute limits are Cloudflare rate limits (`OPEN_CHANGE_LIMITER` and `OPEN_READ_LIMITER`), which Cloudflare counts per location and approximately: a brake, not an exact count. The daily limit is a count in Slice OS's own database (`open_changes`). If that count cannot be kept, changes are refused with 503 and reads go on.
- **Search engines are asked to stay away** (`X-Robots-Tag: noindex, nofollow`). The browser rules are the same as on every other answer: an open page loads, calls and posts only to its own address and cannot be framed.

**The app shape has no open screens yet.** Slice OS writes the page of an app in [the shape](#the-app-shape), and it does not yet write one for `open/`. That is the second part of this work. Until it is released, open pages are for an app that publishes its own files under `open/` and reads `X-Slice-Outside` in its own `worker.js`.

## How it is kept safe

- **Nothing an app publishes runs on Slice's servers.** Slice OS stores each version's files in its own store and serves them itself. An app's files are data.
- **Every request is checked, with one exception.** Slice OS answers each app address itself. It signs the person in, then reloads membership and the app's settings on every request, so suspending someone, removing them, or taking them off an app applies on their next click. The exception is an open address of an app a Slice admin has opened to people outside Slice, while [open pages](#pages-open-to-people-outside-slice) are switched on: there Slice OS answers without knowing who is asking. It still reloads the app's settings on every request, so closing the app, or taking it offline, applies on the next one.
- **An app's address is its own.** Slice OS's session cookie is bound to Slice OS's address and is never sent to an app. A signed-in person is carried to an app by a one-time pass that lasts a minute, works once, only at that app, and only in the browser that started the sign-in. The app's session is a separate cookie that ends when the Slice OS session it came from ends.
- **Apps cannot reach each other.** Another app's page, or any other site, can link to an app but cannot load, call or frame anything from it. A change is accepted only from the app's own pages.
- **One kind of page may frame an app: its page on Slice OS, `/build/<id>`.** Slice OS's server cannot see which page is asking for a frame, so two rules do the work together. The browser is told, on the answer to a framed request and no other, that only Slice OS's own address may frame it; a browser that sends no `Sec-Fetch` headers is told nothing may, and the pane stays empty. Slice OS answers a framed request only from a page of the same site, and only for someone who may open the app, with the version they would get at its own address. Another member's app is on the same site, so it can ask for a frame; the browser then refuses to show it there, because only Slice OS's address is named, and that page can never read what came back. What Slice OS answers for a page's own code (`/__slice/me` and the rest) is never loaded into a frame at all. An app's own pages cannot frame another address at all. In the other direction, only `/build/<id>` pages are allowed to show a frame, and only of app addresses (signing in at an app passes through Slice OS's own address, which is allowed for that step; Slice OS's pages refuse to be framed). The frame cannot move Slice OS's page or open windows.
- **Reading and changing code is for the app's owners and editors.** The files route answers nobody else, accepts a change only from Slice OS's own pages, and passes it through the same publish path as an AI's: the same size limits, the same hourly limit, the same history entry.
- **Any other name under Slice OS's host is nobody's.** `www.sliceos.app`, a name with a dot, a reserved name: all answer 404 and never reach Slice OS's pages or sign-in.
- **Browser rules.** Every response from an app address carries a content policy that limits loading, calling and posting to the app's own address and forbids framing, with the one exception above.
- **Only what was published is served.** A request is answered only if the live version's saved record lists that file. Each publish's files are kept under a key of their own, so two publishes at the same moment cannot overwrite each other.
- **Everything is recorded.** Creating, publishing, sharing, taking offline and deleting each add an **Activity** entry. A call to an app's tool is not recorded by Slice OS; an app that needs a record keeps its own.

### What this does not prevent

A page can always send its viewer to another address, and a browser policy cannot stop that. A dishonest app could therefore leak what it can itself see: its own content and the viewer's name and member ID. It can never see an email address, Slice OS's session, the member list or another app's data. A page could also imitate a sign-in screen. Nobody looks at an app before its owner shows it to every member. That is a choice made on December 2, 2026, for speed, in a club whose members know each other. What remains is that every version is kept, everything is recorded, and a Slice admin can take any app offline at once.

[Open pages](#pages-open-to-people-outside-slice), once switched on, add these:

- **A member's page, on Slice's address, in front of anyone.** Whoever can edit an opened app can publish any open page, in any later version, and nobody reads it first. It could imitate a sign-in screen and keep what is typed in the app's own database. What stands against that is the Slice admin's choice of app and of the people on it, the record of every version and who made it, and a switch that closes the app's open pages at once. It is not a technical wall. A Slice admin who opens an app is trusting everyone who can edit it, now and later.
- **Junk.** There is no check that a visitor is a person. Cloudflare's check loads from Cloudflare's site, and an app's page may load nothing from another site. Until Slice OS has a check of its own, an open form will collect some junk.
- **What outsiders hand over.** Names, email addresses and whatever else a form asks for sit in the app's database, where its owners and editors can read and export them, and where a Slice admin can too. Slice OS does not look at it, limit it or delete it on a schedule.
- **Finding the app.** An opened app's open addresses can be found by anyone who guesses or is sent them. Asking search engines not to index a page is a request.
- **Cost.** Each call to `/api/open/` runs the app's Worker, which Cloudflare bills by use. The limits bound it at roughly 870,000 reads and 5,000 changes a day for one app.

## Where things are

For the app shape: `platform/src/app-shape/` (`rules.ts`, `compile.ts`, `build.ts`, `page.ts`, `starter.ts`, the kit in `kit/`, and its server side in `server/`, where `built.ts` is written by the kit's build), `scripts/build-kit.mjs`, and `platform/public/slice-kit/1/`.

| What                                  | Where                                                                                                                        |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Rules for IDs, limits                 | `platform/src/member-apps/rules.ts`, `publish.ts`                                                                            |
| Create, publish, status, list         | `platform/src/member-apps/service.ts`, `tools.ts`                                                                            |
| Sign-in across addresses              | `platform/src/member-apps/app-sessions.ts`, `pass-route.ts`                                                                  |
| Answering an app's address            | `platform/src/member-apps/front-door.ts`                                                                                     |
| Which requests are for an app address | `platform/src/platform/address.ts`, `src/ai-connections/oauth.ts`                                                            |
| The registry, in the membership state | `platform/src/membership/domain.ts` (`memberapp.*` commands)                                                                 |
| Tables                                | `platform/migrations/0011_member_apps.sql`                                                                                   |
| The builder's guide and starter app   | `platform/src/member-apps/guide.ts`                                                                                          |
| Upload addresses                      | `platform/src/member-apps/uploads.ts`, `upload-route.ts`, `platform/migrations/0012_app_uploads.sql`                         |
| The app's page and the tiles          | `platform/src/lib/member-about-view.tsx`, `member-app-model.ts`                                                              |
| Starting an app from the plus button  | `platform/src/build/new-app.ts`, `platform/src/lib/app-grid.tsx`                                                             |
| An app's workspace                    | `platform/app/build/[appId]/page.tsx`, `platform/src/build/workspace-view.tsx`, `workspace-model.ts`                         |
| Details and Settings over a page      | `platform/src/lib/app-popup-state.tsx`, `app-popup.tsx`                                                                      |
| Reading files and saving by hand      | `platform/src/member-apps/files-route.ts`, `service.ts` (`files`, `edit`)                                                    |
| An app's tools for a member's AI      | `platform/src/member-apps/app-tools.ts`, `service.ts` (`offeredTools`, `callTool`), `platform/src/platform/mcp.ts`           |
| Pages open to people outside Slice    | `platform/src/member-apps/open.ts`, `asking.ts` (`setOutside`), `front-door.ts`, `platform/migrations/0017_open_changes.sql` |

A member app's settings are an ordinary app settings record, so [app access](membership.md#app-access) applies unchanged: Public or Private, and each named person a viewer, an editor or an owner. **Private does not keep Slice's admins out.** A Slice admin can see, open, change and manage every app without being named on it. The word Private says so when it is hovered, focused or tapped, an app's settings say it beside the Private choice, and the builder's AI is told to say it when asked who can see an app.

## Switching member apps on

These steps change production and need the maintainer. Steps 1 to 5 were done on November 24, 2026, on the maintainer's instruction. Step 6 has been done only in part.

1. **Slice OS is at `https://sliceos.app`** ([Slice OS's address](launcher-address.md), both steps).
2. **Apply migrations `0011_member_apps.sql` and `0012_app_uploads.sql`** through the [approved process](migrations.md). Until then the code behaves as if there were no member apps, and creating one answers 503. _Done: both applied, five new empty tables, nothing else changed._
3. **Create the file store.** `pnpm --filter @slice/launcher exec wrangler kv namespace create slice-app-files`, then add it to `platform/wrangler.jsonc` as the `APP_FILES` binding. Never share it with another app. _Done._
4. **Add the wildcard address.** In the `sliceos.app` zone add a proxied DNS record for `*` (an `AAAA` record to `100::` is the usual placeholder). Add the route `{ "pattern": "*.sliceos.app/*", "zone_name": "sliceos.app" }` to `platform/wrangler.jsonc`. The release token needs _Zone → Workers Routes → Edit_ for the zone, as it did for Slice OS's own address. _Done. The DNS record is not in Git: it was added in the zone by hand, and the route does nothing without it. The zone's certificate already covered `*.sliceos.app`._
5. **Set `MEMBER_APPS_ENABLED` to `"true"`** in `platform/wrangler.jsonc`. Steps 3 to 5 are one pull request. _Done._
6. **Check with a real account.** Connect an AI, create and publish an app, open it, share it with a second member, ask for Public, approve as a Slice admin, take it offline, delete it. Then try the refusals: a member who is not on the app, a suspended member, and the app's address in a private window. _Done in part on November 24, 2026: an app was created, published and opened by the person who runs it, and requests without a sign-in were refused. The connection was a command-line script, not an AI app. Not done: sharing, asking for Public and approving it, taking the app offline, deleting it, the refusals for a member who is not on the app and for a suspended member, and a private window. See [what has not been verified](#what-has-not-been-verified)._

To switch off again, set `MEMBER_APPS_ENABLED` back to `"false"`: app addresses answer 404 and the tools disappear. Apps, versions and files are kept.

The switch is for everyone at once. While it is on, every active member with a connected AI app is offered the app tools, within the limits above.

### Switching server code on

After the steps above, and only once Workers for Platforms is bought on the Cloudflare account ($25 a month at the time of writing):

**Done on December 1, 2026.** Workers for Platforms was bought that day, and steps 1 to 4 were carried out: the namespace `slice-apps` exists, the outbound Worker `slice-apps-outbound` is deployed, both secrets are stored (the maintainer stored the token himself), and the namespace is bound in `platform/wrangler.jsonc`. Steps 5 and 6 were run as far as one member can run them; see [what has not been verified](#what-has-not-been-verified).

1. **Create the dispatch namespace:** `pnpm --filter @slice/launcher exec wrangler dispatch-namespace create slice-apps`.
2. **Deploy the outbound Worker:** `pnpm --filter @slice/launcher exec wrangler deploy --config outbound/wrangler.jsonc`. It refuses every request but two, a read of Slice's history and a question for [the outside model](models.md), which it passes to the launcher's private `AppHistory` entry through its one binding. It holds no secrets. Deploy it after the launcher release that adds or changes that entry.
3. **Create an API token** limited to this account with _Workers Scripts: Edit_ and _D1: Edit_, and store it and the account ID as secrets of Slice OS: `wrangler secret put APPS_API_TOKEN` and `wrangler secret put APPS_ACCOUNT_ID`. Neither goes in Git.
4. **Bind the namespace** in `platform/wrangler.jsonc` through a pull request:

   ```jsonc
   "dispatch_namespaces": [
     { "binding": "APPS", "namespace": "slice-apps", "outbound": { "service": "slice-apps-outbound", "parameters": ["asking"] } },
   ],
   ```

5. **Check on the real account**, because none of it could be tested locally. Publish an app whose `worker.js` tries each of these, and confirm each fails: call an outside address; read a cookie; read an `X-Slice-*` header the browser set; reach a binding other than `DB`; use another app's database. Then confirm it can create a table, write a row as one member and read it as another.
6. **Check tools the same way.** Publish an app with one tool. Confirm the AI of the person who published it is offered it, and that a second member's is not, even when named an owner or an editor; approve it as a Slice admin and confirm the second member's AI is offered it and can call it; change the tool's description and confirm the second member loses it until it is approved again. Open `https://<id>.sliceos.app/__slice/tools/<name>` in a signed-in browser and confirm 404.

Without all of the binding and both secrets, a publish that includes `worker.js` is refused with "Server code is not switched on yet", and screens-only apps are unaffected.

## What has not been verified

**Pages open to people outside Slice have not been checked on the live site at all.** They are switched off. What Slice OS does around them is tested against a local database, with made-up people and a stand-in for an app's code: which addresses answer without a sign-in, what the code is told, each limit and each refusal. Not checked anywhere: an outsider's request reaching a real app's code, the two Cloudflare rate limits, which the tests replace with stand-ins, and a phone opening an open page from a QR code. The seven checks in [the design](superpowers/specs/2026-12-07-open-pages-design.md#checking-it) are run with a made-up app when the switch is turned on ([switching open pages on](deployment.md#switching-open-pages-on)).

**Saving data in the shape, checked against production on December 7, 2026**, the day it was released, with the builder's guide's list starter, its code unchanged and its name and guide filled in, published as a preview (ID `shared-list`) through the maintainer's command-line connection. Slice OS built its `server.ts` and Cloudflare accepted the module. Through its two tools, called as the maintainer's AI would call them: the list answered empty, which means the code ran and made its table in the app's own database; an item was added and came back with who added it and what that person may do; an item with no title was refused with the sentence `Fill in "title".`; and the list then held the one item. Not checked there: the app's screens in a browser, signed in, which read and change the list through `/api/data/` and are covered only by the browser test with made-up people; a second member, so no rule was seen to refuse anyone on the live site; and counting inside an app, which was released afterwards.

**Server code, checked against production on December 1, 2026**, with a throwaway app (ID `server-check`) published as a preview by the maintainer's command-line connection. Its `worker.js` tried each of these and reported the result on its page, opened signed in as the maintainer:

- A call to an outside address was answered 403 by the outbound Worker, not by the outside.
- No cookie reached the code.
- `X-Slice-Manager` and `X-Slice-Member-Id` sent by the page with made-up values were replaced before the code saw them.
- The only thing the code could reach was `DB`.
- It created a table in its own database, wrote a row and read it back. Cloudflare then listed one script in the namespace and one new database, `slice-app-server-check`.
- Its one tool was offered to the person who published it and answered through Slice OS; input the tool did not declare was refused before the call; and the tool's address answered 404 to the app's own page, opened or posted to.

Not checked, because each needs a second member: that one member can read a row another wrote; that a second member's AI is offered a tool once the app is shared with them; and that one app cannot reach another app's database (the first check above shows there is nothing in reach but its own).

A second app with server code, the Alumni directory rebuilt as a member app (ID `alumni-directory`), was published as a preview the same day with nine tools and a 173 KB `worker.js`, and its screens, API and three of its tools answered for the maintainer.

Everything else above is tested against a local Worker, a local database and a browser with made-up people. Server code is tested only up to the edge of Cloudflare: the upload request, the request the code receives and the answer the browser gets. An app's tools are tested the same way, with a stand-in for the app's code, including in Cloudflare's local runtime; no real app has offered a tool, no real AI app has listed or called one, and no real model's response to Slice OS's sentence about results has been measured. That Cloudflare runs the code with only its own database, and that the outbound Worker sees every outside call, come from Cloudflare's documentation. Checked on November 24, 2026, when member apps were switched on: the zone's certificate covers `*.sliceos.app`, and a name under Slice OS's host reaches Cloudflare.

Checked against production on November 24, 2026, with the first member app (ID `notes`, at `https://notes.sliceos.app`, made by the maintainer):

- **A publish through the tools.** `slice_app_create` reserved the ID, `slice_app_publish` stored version 1 as a preview and then version 2 live, and `slice_app_status` reported the app live, Private and shared with nobody. The caller was a command-line script speaking MCP over HTTP with a pass from Slice's own sign-in, not an AI app such as Claude or ChatGPT. The app was five files of about 25 KB in all, far under the 1 MB limit.
- **A signed-in person opening an app at its address.** The maintainer opened it signed in and confirmed that it opens and saves a note, which the app keeps in that browser. Which browser was not recorded, and only its owner has opened it.
- **Requests without a sign-in are refused.** From a command line with no session, requests for the app's pages and for `/__slice/me` answered 401, and a request made the way a browser opens a page was sent to Slice OS to sign in. A private browser window was not tried.

The workspace was checked once by hand on November 28, 2026 against the built Worker run locally, in Chromium, with a made-up owner and a seeded app: the app appeared in the frame after signing in through Slice OS, a change saved as a new preview, and the frame showed it. That check is not automated.

It was checked the same way on November 29, 2026, after the plus button and the single view replaced the Build page: plus created "Untitled Project 1" at a made-up address and opened its empty grid, a second press went back to it, `/build` led to Slice OS, the seeded app filled the window in its frame with the code closed, the code's edge dragged across that frame, a change saved as a preview and showed, and **Share** opened the settings with the versions from the real route. Not checked there: a first version arriving while the empty grid is open (the browser tests cover it with a stand-in for the app's address), and anything on the deployed site.

**Roles** were checked the same way later on November 29, 2026, with three made-up people and an app whose settings were saved before editors existed. Its owner made a second person an editor from **Share**. The editor found it under **Shared with you**, was shown it in its view's frame by the real app address, changed a file, saved a preview and made it live. The server refused the editor every change that is an owner's (sharing, Public, offline, delete), and refused to put the app back live after its owner took it offline. Made a viewer, the same person lost the view, the code and the frame at once and still opened the app itself. A Slice admin managed the app without being named on it. Not covered by that check: an editor's AI publishing through a real AI connection.

**History** was checked the same way on November 29, 2026, with an app that had two versions, the second live. Its owner opened **History**, viewed version 1 and was shown it in the frame by the real app address, marked as a preview, while a viewer kept getting version 2. **Stop viewing** went back to version 2. Viewing version 1 again and choosing **Make it live** gave the viewer version 1, and both versions were still listed. The server refused a viewer who tried to choose a version. Not covered by that check: the refusal an AI gets when it publishes over a version someone went back to, which is tested in `service.test.ts` and through the browser tests' stand-in, not through a real AI connection.

Still not checked against production:

- **The file store at production size.** One app of five small files says nothing about it.
- **A real AI app completing a publish.** A publish is a far larger tool call than any other, and clients may have limits of their own. The one publish so far was small and did not come from an AI app, so it settles neither.
- **A real AI watched following the builder's guide with a real member.**
- **An upload address (`slice_app_upload`) used from a terminal.**
- **Sharing an app with another member**, as a viewer, an editor or an owner, and anyone but its first owner opening it.
- **Making an app Public** (checked when it still needed a Slice admin's approval; it no longer does).
- **Taking an app offline, deleting it**, and the refusals for a member who is not on the app and for a suspended member.
- **Server code with a second member**: see the first paragraphs of this section.
- **The workspace on the deployed site**, and in Safari and Firefox, which should honour the framing rule the same way but were not tried.
- **A real AI watched reading a hand change and building on it.**

Publishing makes one store write per file. Cloudflare's documentation counts those as requests to its own services, limited to 1,000 for one request on the free plan and more on a paid one, so a 50-file publish fits. The file store's daily write allowance on the account's plan was not checked: on Cloudflare's free plan it is small enough that a day of heavy publishing could reach it.

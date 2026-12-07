# The app shape: every app is a React project that Slice OS builds

Status: **Ivan approved this design as written on December 1, 2026, including the limit that an app uses only React and the kit. Stage 1 of four is built** ([what is built](../../member-apps.md#the-app-shape)). He set the direction and made three of the decisions below that day; everything marked _(proposed)_ was a recommendation he approved with the rest.

**Stage 4 was built on December 7, 2026**, before stages 2 and 3: an app in the shape saves data with `server.ts` and offers tools to a member's AI ([what is built](../../member-apps.md#saving-data-in-the-shape)). The design below says only "`server.ts`, `useData()` and the server side of the kit"; how an app says what it keeps and who may change it was decided when it was built, without a design of its own, and tools in the shape, which this design left out, were built with it.

**Since it was approved.** Two things in the text below went out of date the same day, and it is left as approved: server code was switched on for the live site, so stage 4 no longer waits for that; and the Alumni directory was moved out of Slice OS into a member app from before the shape. So there are five apps to move, not four. The fifth has server code and nine tools, and moves with stage 4, when an app in the shape can have them.

## Why

Slice OS stores, shares and serves apps, but it does not build them. An app today is "any files, plus an optional server file", written and built somewhere else. Two things follow, and Ivan named both.

- **Apps share nothing but sign-in and sharing.** Notes is hand-written JavaScript; a React app published as a proof on December 1 carried its own copy of React in a 224 KB file nobody can read. Each app invents its own structure, look and way of moving between pages.
- **Slice OS is not where an app is written.** The code panel shows whatever was uploaded. For a built app that is machine output, so there is nothing a person can change.

Ivan's direction: "this platform should be a app builder", with "a builder pattern that all apps inherit the app shape and skills inherit the skills shape", so that each app "allows someone to write an app fully". _(Ivan)_

Skills already work this way: a skill is a `SKILL.md` with a name and a description, then references, examples and media, and its page is organized by those parts ([skills](2026-11-30-skills-design.md)). This design gives apps the same thing: one shape every app has, the parts Slice OS supplies so nobody writes them twice, and Slice OS doing the building.

## What a member does

1. Presses the plus button and chooses **New app**. The app opens already running: a first screen in Slice's look that greets them by name, saved as a preview only they see. _(proposed; today it opens empty)_
2. Pastes the page's message into their AI, or opens **Code** and writes. Either way they are changing the app's source: its screens, one file each.
3. Saves. Slice OS builds the app from its source and shows the result beside the code. A mistake in the code is reported with the file and the line, and nothing is saved.
4. Makes it live and shares it, as today.

No build tool, no `npm` and no computer of their own is involved.

## Decisions

### What every app is

- **Every app is written in React.** _(Ivan, choosing "React, one shape" over several kinds and over "anything, as today")_ One way of writing screens is what lets apps inherit their frame, their look and their data helpers.
- **An app is a small project with fixed places for things.** _(proposed)_

  | Part    | Where                          | Written by             | What it is                                                                                      |
  | ------- | ------------------------------ | ---------------------- | ----------------------------------------------------------------------------------------------- |
  | About   | `app.json`, `guide.md`         | the member or their AI | Name, description, powers and (later) tools; how to use the app                                 |
  | Screens | `screens/*.tsx`                | the member or their AI | One file per screen. `screens/home.tsx` is the first screen; `screens/tasks.tsx` is at `/tasks` |
  | Parts   | any other `.ts` or `.tsx` file | the member or their AI | Pieces the screens share                                                                        |
  | Look    | `app.css`                      | the member or their AI | The app's own styles, on top of Slice's look. Optional                                          |
  | Media   | `media/*`                      | the member             | Pictures and fonts                                                                              |
  | Data    | `server.ts`                    | the member or their AI | What is saved and who may change it. Only once server code is switched on                       |

- **Everything else is inherited from Slice OS.** _(proposed)_ An app does not contain, and cannot replace: its `index.html`; React itself; the page frame and Slice's look; moving between screens; who is signed in and what they may do; the build; and everything an app has today (its address, sign-in, sharing, versions, preview and live, history, use counting).
- **The kit.** _(proposed)_ What an app's screens import from Slice OS is one small library, `@slice/kit`: the components of Slice's look (a page, a section, buttons, fields, lists, tables, notices, badges), `useMe()` for who is signed in, links between screens, `useStored()` for something kept in this browser only (which is all an app can keep while server code is off, and what Notes does today), and, once server code is on, `useData()` for the app's own data. It is drawn from the same source as the components Slice OS's own pages use, so apps look like Slice OS without copying it.
- **An app imports only its own files, React and the kit.** _(proposed)_ No other library, and nothing from another address. This is the main limit of the design: see [the limit that matters most](#the-limit-that-matters-most).
- **`app.json` is where an app says what it is.** _(proposed)_ Its name, description and powers are read from it when a version is built, in place of being sent beside the files. `guide.md` is the guide the app's page already shows.
- **The shape has a number.** _(proposed)_ `app.json` says `"shape": 1`. An app without it is an app from before the shape and keeps working exactly as it does now. Within a shape number the kit only gains things and has faults fixed; anything that would change how an existing app looks or behaves is a new shape number.
- **Today's limits on an app's files apply to its source.** _(proposed)_ The same number of files and the same sizes, counted on what the member wrote, not on what was built.

### Slice OS builds the app

- **The source lives on Slice OS, and Slice OS builds it.** _(Ivan, choosing "On Slice OS" over "by the person's AI")_
- **What a version holds.** _(proposed)_ The source, which is what the code panel and a member's AI read and write, and the built files, which are what people are served. Both are kept with the version, so going back to an earlier version needs no rebuild.
- **What building is.** _(proposed)_ For each `.ts` and `.tsx` file, Slice OS removes the type annotations and turns the screen markup into plain JavaScript, checks that the file imports only what an app may import, and writes the app's `index.html` itself. The browser then loads the app's files and Slice OS's copy of React and the kit, each from the app's own address. Nothing is fetched from anywhere else, so today's browser rules for apps are unchanged.
- **Where it runs.** _(proposed)_ Inside Slice OS itself, when a version is saved or published. There is no separate build service, no queue and nothing to pay for. A trial on December 1 in the runtime Slice OS runs on built 50 screen files in 11 milliseconds; the code that does it adds about 100 KB to Slice OS.
- **A build either works or saves nothing.** _(proposed)_ An error names the file and line, in words a member's AI can act on.
- **Types are removed, not checked.** _(proposed)_ A wrong type does not stop a save. It shows up when the app runs. Checking types needs a much heavier build; see what is left out.
- **Screens get real addresses.** _(proposed)_ Because Slice OS knows an app's screens, `/tasks` opens `screens/tasks.tsx` directly and survives a reload. The `#` addresses the React proof needed go away for apps in the shape.

### Writing an app on Slice OS

- **The code panel shows source, organized by part.** _(proposed)_ About, Screens, Parts, Media and Data, as a skill's page shows Start here, References, Examples and Media. **New screen** asks for a name and starts the file from a working screen.
- **A new app is never empty.** _(proposed)_ Creating one saves the starter as a preview: one screen, built and running. The empty grid, and the choice between "with your AI" and "by hand", are replaced by an app that already works and two ways to change it.
- **A member's AI writes source too.** _(proposed)_ `slice_app_publish` takes an app's source in the shape and Slice OS builds it; `slice_app_files` returns source. The builder's guide and its starter are rewritten for the shape. An AI no longer needs a build tool, so any AI that can call tools can build a full app.

### Apps that exist today

- **They are moved to the shape.** _(Ivan, choosing this over leaving them as they are)_ There are four: Notes, Status reports, Connection check and Organization. All are small hand-written pages (the largest is 40 KB), none has server code, powers or tools, and all are in Ivan's account. Each is rebuilt in the shape as a preview, compared with what is live, and made live by its owner. The React proof in "Untitled Project 1" is deleted or rebuilt the same way.
- **Until an app is moved, nothing about it changes.** _(proposed)_ Old apps and shaped apps run side by side. Publishing an app that is not in the shape keeps working until every app has been moved; then it is switched off, and that is a separate decision.
- **The Alumni directory stays where it is.** _(proposed)_ It is built into Slice OS and already written in React on the same components. Making it a shaped app waits for server code and is not part of this design.

### Skills

- **A skill's shape is unchanged.** _(proposed)_ It already has one: `SKILL.md`, then `references/`, `examples/` and `media/`. What this design adds is the name for it, and the same rule as for apps: a new skill starts from a working `SKILL.md`, not from nothing.

## The limit that matters most

**An app cannot use a library Slice OS does not supply.** No chart library, no date library, no component library from `npm`. It has React, the kit and what browsers provide.

This is what makes the rest possible: building is instant and happens inside Slice OS, every app can be read by a person, and nothing an app runs came from somewhere nobody looked at. The cost is real. An app that needs a chart has to wait until the kit has one.

The alternative is a full build in a container that installs any library an app names. It removes the limit and gives up the rest: builds take tens of seconds and cost money, apps go back to being machine output, and every library becomes something to trust. _(proposed: start with the limit, and add libraries to the kit when an app needs one)_

## Stages

Each stage is useful on its own and is checked on the live site before the next starts. _(proposed)_

1. **The shape and the build.** The shape's rules, the kit, building on save, real addresses for screens, and the starter. A member's AI can publish a shaped app.
2. **The builder.** The code panel organized by part, **New screen**, build errors shown beside the code, and a new app that starts running.
3. **Moving the four apps.**
4. **Data.** `server.ts`, `useData()` and the server side of the kit. It needs server code switched on, which it is not today.

## What this adds to the risks

- **One mistake reaches every app.** A fault in the kit or the build breaks all shaped apps together. The kit is served by its shape number, so a change that could break apps becomes shape 2 and existing apps stay on 1; and every version is still a preview before it is live.
- **Slice OS does more work per save.** Building is fast, but it is new code on the path that saves an app. A build that fails must leave no half-saved version.
- **The import check is the wall.** If an app can import something other than its own files, React and the kit, the limit above is not real. It is checked on the built files, not by reading source.
- **More, smaller files per app.** An app is served as its separate files, not one bundle. For apps of this size that is not slower in practice; it has not been measured.

## Not in this design

- Libraries beyond React and the kit, and a build in a container.
- Checking types.
- React rendered on the server.
- Tools an app offers to an AI, in the shape. They need server code and keep working as they do today.
- Languages other than TypeScript and JavaScript.

## What would make this a failure

- A shaped app loads or imports anything that is not its own file, React or the kit.
- A failed build leaves a version behind, or changes what is live.
- An app from before the shape stops working, or looks different, before someone moves it.
- A change to the kit changes a live app that nobody republished, in a way its owner can see. _(Reversed for the look on December 7, 2026: the maintainer asked for apps to inherit Slice OS's look, so `kit.css` follows Slice OS's stylesheet and a live app changes with it. It still holds for how the kit's parts behave.)_
- What the code panel shows is not what was built.
- A person still needs a tool on their own computer to make an app.

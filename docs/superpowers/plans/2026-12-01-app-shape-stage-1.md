# The app shape, stage 1: the shape and the build

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task, in this session. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A member's AI can publish an app as source in the shape, and Slice OS builds it and serves it with real addresses for its screens.

**Architecture:** A new module, `platform/src/app-shape/`, turns the files of a shaped app into what the launcher already knows how to store and serve: built files, plus the source kept beside them. Publishing, reading and saving by hand go through it when a version is shaped, and are untouched when it is not. React and the kit are built once into static files of the launcher and answered at every app's address under `/__slice/kit/1/`.

**Tech stack:** TypeScript, React 19.3.1, `sucrase` (removes types, turns JSX into calls), `acorn` (reads the built file's imports), `esbuild` (builds the kit, at development time only), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-app-shape-design.md`

## Global constraints

- An app imports only its own files, `react` and `@slice/kit`. Nothing else, and nothing from another address.
- A build either works or saves nothing. An error names the file and the line.
- An app without `"shape": 1` in an `app.json` is untouched by every change here.
- Today's limits apply to source: 50 files, 512 KB a file, 1 MB in all through a tool call; 100, 2 MB and 5 MB through an upload address.
- The browser rules for an app's address (`appPolicy`) do not change.
- Types are removed, not checked.
- Nothing here needs server code; `server.ts` is refused with a sentence saying it comes later.
- Interface text follows `docs/design-profile.md`; this is a public repository, so tests use invented apps and people.

## Review focus

1. An import the browser cannot resolve (a library, a misspelt file, a file with no ending) is refused at build with the file and line, not left to fail in the browser.
2. A shaped app saved by hand in the code panel is rebuilt from its source; the panel never shows built files.
3. A screen address that is not a screen (`/nope`) answers 404, and a file address (`/media/a.png`) still serves the file.
4. A publish that fails to build leaves no version, no stored files and no change to what is live.
5. An app from before the shape is listed, read, saved by hand and served exactly as before.

## File structure

| File                                                                                         | Responsibility                                                                                                        |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `platform/src/app-shape/rules.ts`                                                            | The shape's constants: its number, the kit's address, what a source file may be, how a screen file maps to an address |
| `platform/src/app-shape/compile.ts`                                                          | One source file in, one built file out; the imports a built file has                                                  |
| `platform/src/app-shape/page.ts`                                                             | The `index.html` and entry file Slice OS writes for an app                                                            |
| `platform/src/app-shape/build.ts`                                                            | A whole app's source in; its built files, source, name, description, powers and guide out                             |
| `packages/kit/src/*`                                                                         | `@slice/kit`: the components, `useMe`, `useStored`, links and the app's start-up                                      |
| `scripts/build-kit.mjs`                                                                      | Builds React and the kit into `platform/public/slice-kit/1/`; `--check` fails if they are stale                       |
| `platform/src/member-apps/service.ts`, `front-door.ts`, `runtime.ts`, `tools.ts`, `guide.ts` | Use the above for a shaped app                                                                                        |

## Tasks

### Task 1: Compile one file

**Files:** create `platform/src/app-shape/rules.ts`, `compile.ts`, `compile.test.ts`; add `sucrase` and `acorn` to `platform/package.json`.

**Interfaces (produced):**

- `class ShapeError extends MembershipError` with status 400.
- `compileSource(path: string, text: string): string`. Throws `ShapeError("screens/a.tsx, line 1: Unexpected token")`.
- `importsOf(path: string, built: string): { specifier: string | null; line: number }[]`. `null` is an `import()` whose address is not a plain string.
- `checkImports(path: string, built: string, files: ReadonlySet<string>): void`. Refuses, naming file and line: a library other than `react` and `@slice/kit` ("An app can use React and @slice/kit, and nothing else."); a path to a file the app does not have ("…has no file…; write the whole name, ending included"); an `import()` of anything but a plain string.
- In `rules.ts`: `SHAPE = 1`, `KIT = "/__slice/kit/1"`, `CODE = ["ts","tsx","js","jsx"]`, `resolve(from: string, specifier: string): string | null` (a relative path inside the app, or null when it climbs out).

- [ ] Tests: a `.tsx` screen with types and markup builds to plain JavaScript importing `react/jsx-runtime`; a syntax error names file and line; each refusal above; `../` out of the app is refused; an import of the app's own file with its ending passes.
- [ ] Implement, run `pnpm exec vitest run src/app-shape`, commit.

### Task 2: Build a whole app

**Files:** create `page.ts`, `build.ts`, `build.test.ts`.

**Interfaces (produced):**

- `isShaped(files: readonly SentFile[]): boolean`: there is an `app.json`.
- `buildApp(files: readonly SentFile[], most: { files: number; fileBytes: number; bundleBytes: number }): Built` where `Built = { name; description; powers; guide; built: StoredFile[]; source: StoredFile[]; screens: string[] }`.
- `screenAddress(path)`: `screens/home.tsx` is `/`, `screens/tasks.tsx` is `/tasks`. A screen's name is lower-case letters, digits and hyphens; screens are not nested.

**Rules it enforces, each with a refusal that says what to do:** `app.json` is `{ "shape": 1, "name", "description", "powers"? }` and nothing else; `guide.md` is required; `screens/home.tsx` (or `.jsx`) is required; allowed source is code files, `app.css`, `media/*` in the existing picture and font types, and `.json` files; `server.ts` and `worker.js` are refused as "comes later"; `index.html` and anything under `__app/` or `__slice/` are refused as Slice OS's own; the limits count source bytes.

**What it writes:** each code file built at its own path with the JavaScript type; `app.css`, media and `.json` as they are; `index.html` (title from the name, the import map for `react`, `react/jsx-runtime`, `react-dom/client` and `@slice/kit` under `KIT`, the kit's stylesheet, `app.css` if there is one, and the entry); `__app/main.js`, which imports every screen and calls the kit's `start`.

- [ ] Tests: the starter builds; every refusal; the page's import map and entry; source is kept byte for byte; limits.
- [ ] Implement, run, commit.

### Task 3: The kit

**Files:** create `packages/kit/package.json`, `src/index.tsx`, `src/start.tsx`, `src/kit.css`, `src/kit.test.tsx`; create `scripts/build-kit.mjs`, `scripts/build-kit.test.mjs`; generated `platform/public/slice-kit/1/{react.js,jsx-runtime.js,react-dom-client.js,kit.js,kit.css}`; add `esbuild` as a development dependency and `kit:build` / `kit:check` scripts, with `kit:check` run by `pnpm lint`.

**Interfaces (produced):** from `@slice/kit`: `Page`, `Section`, `Button`, `Field`, `Notice`, `Badge`, `Rows`, `Link`, `useMe()`, `useStored(key, start)`, `useScreen()`, `go(address)`, and `start(screens: Record<string, { default: ComponentType }>)`, which `__app/main.js` calls. `start` shows the screen for the address, and "There is no page here." for one that is not a screen.

- [ ] Tests: components render Slice's classes; `useStored` keeps a value under a key of the app's own; `start` picks the screen for `/` and `/tasks`; the build script's output exports what the import map promises, and `--check` fails on a stale file.
- [ ] Implement, build, commit the generated files.

### Task 4: Publish, read, save by hand and serve a shaped app

**Files:** modify `platform/src/membership/contracts.ts` (`VersionRecord.shape?: 1`, `source?: { path; type; size }[]`), `member-apps/service.ts`, `front-door.ts`, `runtime.ts`; tests in `service.test.ts`, `front-door.test.ts`.

- `publish`: when `isShaped(files)`, build with `buildApp`, take name, description, powers and guide from it (the ones sent beside the files are ignored), and store the built files with the source under `__source/<path>`, a key the launcher never serves.
- `files`: for a shaped version, list and return the source.
- `edit`: for a shaped version, apply the changes, additions and removals to the source, rebuild, and store both. Saving by hand an app that is not shaped is unchanged; saving a first version by hand (`base: 0`) with an `app.json` is shaped.
- Front door: `GET /__slice/kit/1/<file>` is answered from `deps.kit(file)` for someone who may open the app; for a shaped version, a page opened at a screen's address is answered with `index.html`.
- `runtime.ts`: `kit` reads the launcher's own static files (`ASSETS`) under `/slice-kit/1/`.

- [ ] Tests: Review focus 2 to 5, and the kit address refuses anyone not signed in.
- [ ] Implement, run `pnpm test:coverage`, commit.

### Task 5: What a member's AI is told

**Files:** modify `member-apps/tools.ts`, `guide.ts`; tests in `tools.test.ts`, `guide.test.ts`.

- `slice_app_publish`: `name`, `description` and `guide` become optional in the schema; they are required, as now, when there is no `app.json`.
- The guide leads with the shape: the parts, the kit's components by name with one line each, the rules, and a starter of `app.json`, `guide.md`, `screens/home.tsx` and `screens/about.tsx` that builds. The old way stays in the guide under "an app from before the shape".

- [ ] Tests: the starter in the guide builds with `buildApp`; a shaped publish through the tool works without `name`; an unshaped one without `name` is refused as now.
- [ ] Implement, run, commit.

### Task 6: Prove it in a browser, and document it

**Files:** create `platform/tests/e2e/app-shape.spec.ts`; modify `docs/member-apps.md`, `docs/design-profile.md`, `docs/repository-map.md`.

- [ ] A browser test that builds the starter with `buildApp`, serves the built files and the kit to Chromium at a made-up address under `appPolicy`, and checks: the first screen renders in Slice's look and greets the person; a link moves to the second screen without a reload; that address survives a reload; a value kept with `useStored` survives a reload; the console has no errors; the accessibility check passes at desktop and phone widths.
- [ ] Docs: "The app shape" in `docs/member-apps.md`, with what is built and what is not; the kit's components in the design profile.
- [ ] Run every check, open the pull request.

# Adding a built-in app

**Most apps are not added this way.** A new app on Slice is a member app, made with your own AI and never added to this repository: start with [making an app](building-an-app.md). This page is for a built-in app, which the maintainer agrees to before the work starts.

Built-in apps inherit login, permissions and deployment from one platform. Add a module, not a new Worker or login system.

## Create and register

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm app:create my-tool "My tool"
pnpm dev
```

The command creates `platform/apps/my-tool/server.tsx`, its `app.json` settings, README, a grey starter `icon.svg` and a starter `guide.md`, and updates the generated catalog, server registry, published icons and guides. The app is served at `/apps/my-tool`; its optional API is `/api/apps/my-tool/...`. All URLs stay on the platform origin and use the existing sign-in session. The catalog includes `example`, a small app with made-up records that Slice OS's own checks use. The `HIDDEN_APPS` setting in `platform/wrangler.jsonc` keeps it off the live site.

Build the UI in the module's `Page` and any API in `api`. Import `AppModule` and context types from `../../src/platform/contracts`. Client components can be colocated; keep data reads and writes in guarded server handlers. The host owns routing and the page shell: every built-in app's pages are shown under the same slim bar as a member app's workspace (the way back, the app's name, **Share** for whoever runs it, and **Details**), with nothing for the module to add. Don't give the app a header or a way back of its own. Don't add server actions or unguarded Next route handlers for a module.

## Icon and guide

Slice OS shows each app as a card with its icon, name and description. Clicking the card opens the app. Three dots on the card lead to **Details**, which shows its guide, and to **Settings** for its owners. Built-in apps are on the **Slice apps** tab, and on **Your apps** as well for the people named as their owners. Before opening a PR:

1. Replace `icon.svg` with the app's own square icon (or use `icon.png`), following [app icons](design-profile.md#app-icons).
2. Fill in the README's `## Icon` section: who made it, how, and its licence.
3. Rewrite `guide.md` for consultants, following [app guides](design-profile.md#app-guides).
4. Run `pnpm apps:sync` to publish the icon and guide, then `pnpm lint`.

`pnpm lint` fails while the starter icon, starter guide or README placeholder remain, so a half-finished app cannot ship unnoticed.

## Permissions

Registration creates `app.my-tool.open` plus the actions the app declares. A new app is private with nobody added: an active Slice admin can open every registered app, and names the app's owners in its Settings. Owners then make it Public (every active member) or add people by name; see [app access](membership.md#app-access). Mark a declared permission `"withAccess": true` if everyone who can open the app should hold it (ordinary use); leave it out for an extra power that managers give to named people (administration). `pnpm check:platform` accepts only `true`. New sign-ins still follow the existing enrollment/approval flow.

Both page and API dispatch verify the Access token, load current membership from D1, and enforce the app capability before calling module code. Pending/suspended members are denied, including with an old valid session. Context exposes only the current member's ID/name/email and app-scoped permissions. App modules are trusted code in the same Worker, not a sandbox: server code could still import platform internals and read the membership database directly, and no automated check currently stops that. Use only the context and your app's own storage, and reviewers should reject any app that reaches into membership or platform internals. API responses are sent as `private, no-store`, and any `Set-Cookie` or `Clear-Site-Data` header an app sets is removed, because apps share the platform's origin and sign-in cookie.

Declare additional actions in that app's `app.json`:

```json
{
  "id": "my-tool",
  "name": "My tool",
  "description": "An internal team tool",
  "permissions": [{ "id": "records.edit", "label": "Edit records" }]
}
```

While an app is still being built, add `"workInProgress": true`. The Slice OS card and guide page then show a **Work in progress** label; say the same inside the app itself. Remove the line when the app is ready. `true` is the only accepted value.

Keep `app.json` as an ordinary file of at most 64 KiB; symbolic links are rejected. Run `pnpm apps:sync` after app settings changes. In a write handler, call `context.requirePermission("records.edit")` before changing records. This checks the full permission `app.my-tool.records.edit`. Unknown or ungranted actions fail closed. Each app must also validate business inputs and enforce resource ownership; the platform cannot infer those rules.

## API contract

`api` receives `{ context, path, searchParams, method, input }` and returns a `Response`. GET and HEAD have no input. POST, PUT, PATCH and DELETE require same-origin `application/json`, limited to 16 KiB; parsed input remains `unknown` until the app validates its schema. `path` is the decoded suffix after the app ID. Use safe identifiers and parameterized queries rather than treating paths as filesystem locations. API output is always private/no-store. Use the shared `MembershipError` for expected HTTP errors; unexpected errors return a generic response.

Do not mutate on GET/HEAD. Large uploads, webhooks and other special transports need a separately reviewed platform extension. Public metadata and client assets must contain no private records or secrets.

## MCP tools

Add optional `tools` to the same server module using `defineAppTool`. Each tool declares its schema and an action from the app catalog; the platform owns `/mcp` and verifies the consultant's current membership, app access and action before dispatch. Use the same business functions and record-level authorization as the app's API. Follow the [MCP recipe and constraints](mcp.md); app modules do not import the MCP SDK or create their own server/authentication flow.

## Validation and release

Add meaningful `*.test.ts` tests beside module code; the host's suite discovers them. Run:

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm test:e2e
pnpm build
pnpm smoke:launcher
```

`check:platform` rejects stale registries, catalogs, guides and published icons, unsafe or starter icons, starter guides, unknown modules, duplicate IDs/permissions, per-module deployment files, and server actions bypassing the platform API. The architecture checker blocks client imports of server entry points. CI still requires app-specific tests and reviewer judgment; these checks are not a sandbox.

Open a PR. Once approved and merged, the existing pipeline builds one artifact containing all apps, validates it, and deploys it using the platform's production environment. All modules share release and rollback. No app-specific cloud credentials or deployment workflow is needed. Schema changes and private storage remain explicitly reviewed platform resources.

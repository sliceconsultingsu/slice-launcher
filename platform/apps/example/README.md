# Example app

A small built-in app that Slice OS's own checks use: the browser tests, the smoke check and the unit tests open it, share it and call it. It keeps nothing and shows two invented rows. It is switched off on the live site by the `HIDDEN_APPS` setting in `platform/wrangler.jsonc`.

## Files

- `server.tsx`: screens, optional API and MCP tool handlers.
- `app.json`: public name, description and action permissions. Run `pnpm apps:sync` after editing it.
- `icon.svg` or `icon.png`: the launcher icon. Replace the grey starter; see [app icons](../../../docs/design-profile.md#app-icons).
- `guide.md`: the consultant guide on the app's page, behind the launcher's **Details** button. Replace the starter text.
- Add tests beside the code as `*.test.ts`.

## Access and data

A new app is private: only owners can open it until an owner names its managers on the app's page. Managers make it Public (every active member) or add people by name. Mark a permission `"withAccess": true` in `app.json` if everyone who can open the app should hold it; managers give the rest to named people. Document action permissions, record-level rules and private storage before adding business data. Login, MCP and deployment come from the platform.

## Icon

Original, drawn by hand as plain shapes for this repository by Ivan Chen. Released under the repository's licence.

## Design

Use the shared components, tokens and copy rules in the [design profile](../../../docs/design-profile.md). The platform provides the page header and footer.

## Develop and verify

From the repository root, run `pnpm dev`; this app is at `/apps/example`. Run the checks in [CONTRIBUTING.md](../../../CONTRIBUTING.md) before a PR.

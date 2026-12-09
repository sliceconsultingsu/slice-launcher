# Coding and architecture standards

## Boundaries

Apps are modules in `platform/apps/<id>`, bundled into one platform Worker. They inherit its Slice session (Google sign-in), permission enforcement, release artifact, credentials and rollback. Public metadata lives in `platform/apps/<id>/app.json`; a generated static server registry connects modules to guarded catch-all routes. Shared packages cannot import the host application. `scripts/check-architecture.mjs` parses TypeScript/JavaScript imports and re-exports, resolves aliases, checks workspace dependencies, and walks client import graphs. It rejects client paths reaching server-only modules, Cloudflare/Node server bindings, environment access, and nonliteral dynamic imports. Type-only contracts are allowed. Keep server modules marked with `server-only`; membership auth/API/repository are also recognized explicitly. This check supplements review and bundler isolation; it cannot prove arbitrary runtime code safe.

Common components and design tokens belong in `packages/ui`. Follow the [design profile](design-profile.md) for Slice's logo, typography, colors and accessible form conventions. App libraries belong in the host manifest; reusable libraries can become workspace packages. Avoid copy-pasting a design system into new apps.

Apps members make themselves are a separate kind: they are not modules in this repository, run no code inside the platform's Worker, and are served by the platform from its own file store at `https://<id>.sliceos.app`. When server code is switched on, an app's `worker.js` runs as its own sandboxed Worker with only that app's database attached, behind the platform's checks. They share the same membership, settings and history. See [member apps](member-apps.md).

[Files](files.md) is part of the platform, not an app: one folder, `platform/src/files/`, behind the addresses under `/api/files`. A file's bytes are in an R2 bucket of their own (`slice-files`, bound as `FILES`) and the list of files, versions, shares and unfinished uploads is in four tables of the membership database (migration 0018). One class holds every rule about who may do what with a file, and it is asked only after the platform has checked the signed-in person's current membership. Files is on while `FILES_ENABLED` is `"true"`, as it has been since December 8, 2026; no app is given it. A second switch, `FILES_OPEN_WITH`, is off: with it on, a person hands one file to one member app, and the front door that answers an app's address passes that app's requests under `/__slice/files` to `platform/src/files/for-apps.ts`, which asks `opens.ts` and then the same class of rules as that person (two more tables, migration 0019). Files knows about member apps only through the membership state; member apps know about Files only through that one hand-off in the front door.

## Server and data contracts

Validate external input at the boundary with explicit schemas and bounded payloads. Verify issuer, audience, signature, expiry, and human identity before resolving membership. Use the current database membership state on every protected request. A valid Syracuse identity alone is insufficient authorization. Never trust permissions from a client or stale session. Enforce same-origin writes and return private/no-store member responses. Parameterize database queries and atomically persist changes with audit history.

## Maintainability

Keep TypeScript strict; do not hide errors with blanket lint disables, any, unchecked casts, or catch-and-ignore. Explain unusual assumptions near the code. Keep modules focused by behavior. Tests should prove user-visible behavior or a security/reliability invariant, including rejection paths. A named test script is a minimum contract, not useful coverage by itself.

The host declares lint/typecheck/test/build commands and operational documentation for all modules. New app tests live beside their module and run in the host suite. `check:platform` verifies the catalog/registry and rejects per-app deployment configs, MCP SDK imports and server actions that bypass guarded dispatch. Module endpoints must use the platform page/API/tool contract; add action authorization and domain validation inside those handlers. Add shared checks to the reusable validation workflow to keep PR and release validation aligned.

## One platform request path

```mermaid
flowchart TD
  Browser --> SignIn[Slice Google sign-in + session cookie]
  Client[Remote MCP client] --> OAuth[Slice OAuth: /oauth/*, /authorize, /mcp]
  OAuth --> Host
  SignIn --> Host[Slice platform Worker]
  Host --> Gate[Verify signed identity and current D1 membership]
  Gate --> Capability[Require app.id.open]
  Capability --> Page[App page module]
  Capability --> API[App API module]
  Capability --> MCP[Shared MCP adapter]
  MCP --> Tool[Declared tool action, fresh membership, app tool]
  API --> Action[Declared action permission and domain rules]
  D1[(Private membership D1)] --> Gate
  CI[Shared CI and release artifact] --> Host
```

`/apps/<id>/...` and `/api/apps/<id>/...` are platform-owned routes. App pages are dynamic; APIs always return private/no-store. Mutations require same-origin JSON bounded to 16 KiB before app code runs. Unknown apps do not resolve to external URLs. There are no app-owned OAuth clients, Workers, deployment secrets or release jobs. A release and code rollback affect the whole platform; data migrations remain a separate operator responsibility.

Modules share a trusted runtime and origin. This architecture does not sandbox malicious code, isolate an XSS vulnerability between apps, or replace app-specific record-level authorization. Review module changes accordingly.

`/mcp` is the platform-owned remote client transport. AI apps reach it with passes from Slice's own OAuth server (`platform/worker/index.ts`), which wraps vinext. Each pass's grant carries the member's identity (subject and email) from the `/authorize` approval page, so `/mcp` uses the same current D1 permission model as pages/APIs, filters discovery and rechecks authorization before calls. Remote requests may omit Origin; any supplied Origin must match. Browser APIs retain their stricter same-origin mutation requirement. See [MCP](mcp.md) for the tool contract, transport limits and AI sign-in activation.

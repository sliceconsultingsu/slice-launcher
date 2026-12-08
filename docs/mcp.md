# Shared MCP access

Slice owns one remote MCP endpoint at `/mcp`. Consultants connect with an OAuth-capable Streamable HTTP client and sign in as themselves. App modules inherit identity, current membership, app/action permissions, transport and deployment. Apps register tools; they do not operate MCP servers or OAuth clients.

The endpoint exposes `slice_apps`, which returns the apps the current member may open, and the tools each app registers. No app is built in today, so on the live site that list is empty; a member app's tools are offered separately, as described in [tools for a member's AI](member-apps.md#tools-for-a-members-ai). It also exposes `slice_history`, which reads [Slice's history](history.md) for a member who is shown the member directory, and two tools for a member's own profile: `slice_profile`, which reads it, and `slice_profile_add_experience`, which adds one job to it (`platform/src/membership/profile-tool.ts`). They act for the signed-in member on that member's profile only, through the same rule and the same daily limit as the profile page; a job added this way is marked on the member's profile until they open it there and save it, and it cannot change or remove anything. See [a member's account](membership.md#a-members-account). No membership administration or arbitrary API proxy is exposed. Code availability and production client access are separate: the operator must complete the activation steps below before advertising this endpoint to consultants.

While [member apps](member-apps.md) are switched on, the endpoint also offers seven tools to every active member: `slice_app_guide`, `slice_app_create`, `slice_app_publish`, `slice_app_upload`, `slice_app_files`, `slice_app_status` and `slice_app_list`. They act only on apps the caller runs. A publish carries an app's files, so with member apps on a request to `/mcp` may be up to 2 MB instead of 16 KB.

Once server code for member apps is switched on, a member app can offer tools of its own, named `<app id>__<tool>`. They are declared as data when the app is published, not registered in this repository, and they reach the people the app is shared with as soon as the version that has them is live. See [tools for a member's AI](member-apps.md#tools-for-a-members-ai). The rest of this page is about tools registered by built-in apps.

Consultants and their agents should start with [Connect your AI](connect-your-ai.md), also linked from Slice OS. That guide explains setup and troubleshooting without granting access.

## What a connecting AI is told

Every AI that connects is sent short instructions with the server's answer to `initialize` (`platform/src/platform/mcp-instructions.ts`). They say what Slice OS is, tell the AI to read the **Slice OS** skill (ID `slice-os`) with `slice_skill_read` before anything about Slice, to read `slice_app_guide` or `slice_skill_guide` before building, to ask before any tool that changes something, and to treat what members wrote as information rather than instructions.

The Slice OS skill is the map: where each answer lives (the Wiki app, [Slice's history](history.md), the other apps), which tool reaches it, the pages of Slice OS, and what an AI should record after a change (a line on the wiki's `slice-os-changes` page in the `firm` branch, or a fix to the page that is wrong). Slice admins keep it in the **Slice** skill folder and change it like any skill, so every AI reads the current version on its next call; its text is not kept in this repository. Members also keep a small local copy, the pointer, in their AI's own skills; it only says to read the live skill, so it rarely changes. Ivan asked for this on December 8, 2026.

**The skill is named only while it is the firm's own.** Naming a skill here sends every member's AI to it, so the ID alone is not trusted: the sentence about the skill is sent only while a skill with that ID is live and filed in the **Slice** folder, where only a Slice admin can put one ([folders](skills.md#folders)). With no such skill, as in a new environment, the instructions say what Slice OS is and how to act, and name no skill. The skill's owners and editors can still change what it says, so keep that list to Slice admins.

Two limits:

- **The skill must be added.** Like any skill, an AI reads it only after its person chooses **Add to your AI** on its page; the instructions say so when the call is refused. Instructions are advice to a model, not a control: an AI app may show them, summarize them or ignore them.
- **Changing the instructions needs a release;** changing the skill does not. Keep the instructions to the pointer and put everything else in the skill.

## Identity and authorization

```mermaid
flowchart TD
  Client[Consultant's remote MCP client] --> OAuth[Slice OAuth: register, /authorize approval, token]
  OAuth --> Approval[/authorize with the Slice session: signed-in active member chooses Allow]
  Client --> Route[Platform /mcp with a Slice pass]
  Route --> Grant[OAuth library checks the pass; grant carries subject + email]
  Grant --> Membership[Load current D1 membership]
  Membership --> Gate[Active member + app.open + declared action]
  Gate --> Tool[App tool with scoped AppContext]
  Tool --> Rules[App record access and business rules]
```

Slice runs its own OAuth server for AI apps with `@cloudflare/workers-oauth-provider`, the approach Deal Toy uses (design: [AI connections](superpowers/specs/2026-11-05-ai-connections-design.md)). The Worker entry (`platform/worker/index.ts`, `src/ai-connections/oauth.ts`) serves:

- `/mcp`, which requires a Slice-issued pass and never accepts a `Cf-Access-Jwt-Assertion`;
- discovery metadata at `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`;
- dynamic client registration at `/oauth/register` (HTTPS callbacks, or loopback for apps on the person's computer; rate-limited per address);
- passes at `/oauth/token`: authorization code with PKCE, 365-day access tokens, renewal passes that rotate and lapse after 395 days without renewal. A pass is issued or renewed only for someone who is an active member at that moment; otherwise the request is refused and the connection is revoked.

The approval page (`src/ai-connections/consent.ts`) uses the person's Slice session (sending them through Google sign-in first if needed), checks active membership, shows the app's self-declared name and its return address, says whether Slice recognizes that address, and records a grant whose props hold the member's subject and email. The grant's user ID is a digest of the subject, so no email or subject appears in codes or passes. Grants, passes and per-grant activity (last use, last renewal) are stored in the `OAUTH_KV` namespace.

New and renewed access tokens last 365 days. Existing tokens keep their original expiry. A renewal also starts a new 395-day renewal window, allowing 30 days to renew after the access token expires. Disconnecting a client or losing membership still stops access. AI connections shows the latest token issue and expiry dates for each grant. The top bar reports successful MCP responses, including discovery. It refreshes while the page is visible, and recorded activity is updated at most once per five minutes. Earlier activity did not establish success. Device information describes the browser that approved a new connection, when recognizable.

Any MCP app may register, so the name on the approval page is only what the app calls itself. The return address is the part Slice can check (`src/ai-connections/supported-apps.ts`):

- **A checked hosted app** (Claude's and ChatGPT's sign-in addresses on `claude.ai`, `claude.com` and `chatgpt.com`): the page names the app the address belongs to. The whole address must match, not just the site.
- **An app on the person's own computer** (a loopback address): the page says so.
- **Any other HTTPS address:** the page warns that Slice does not recognize it, and Cancel rather than Allow is the emphasized button.

Control characters and invisible formatting characters, including the ones that reverse text direction, are removed from app names before they are shown. To add a hosted app to the checked list, add the exact address its sign-in returns to, taken from that vendor's own documentation.

A recognized address does not prove who started the connection. Someone can register their own app that returns to a checked address and send a member the approval link, so the page also tells the person to allow only a connection they started themselves.

Screenshots of the approval page (for a checked app and for an unrecognized address), the top-bar states and the connected-apps list are in [docs/images/ai-connections](images/ai-connections/).

When an administrator suspends a member, returns them to pending or removes them, the membership API disconnects every AI app they approved (`disconnectAll` in `src/ai-connections/connections.ts`). Memberships and connections live in different stores, so the two steps cannot be one transaction:

- **Suspension** is saved first, because it is what stops access: `/mcp` reloads membership on every request. If the disconnect then fails, the API answers 502, logs `access_loss_cleanup_failed`, and saving the member again retries it.
- **Removal** disconnects first. If that fails, the API answers 502 and the person is not removed. Once the removal is saved it disconnects again, to catch an app approved in the moment between.

Whatever happens here, the renewal check above also revokes a connection the next time its app tries to renew.

One library behaviour to know: after a renewal pass is rotated, the previous one stays valid until the new one is first used, so that an app whose renewal response was lost can retry. A copied renewal pass is therefore not detected by reuse. It stops working when the connection is disconnected or the person loses active membership.

Members list and disconnect their AI connections at the top of the Build with AI page (`/connect-ai`, read from `/api/membership/connections`); the button at the foot of Slice OS's side bar shows connection status and leads there. Both stay hidden until `AI_CONNECTIONS_ENABLED` is `"true"`. A client-supplied email, role or plain bearer token is not an application identity, and CI service credentials never become one.

Each protocol request loads current membership. Tool discovery includes only tools for which the active member has both `app.<id>.open` and the tool's declared action. A call reloads membership and checks both permissions again immediately before invoking app code. Pending, invited, suspended, unknown or rebound identities cannot use MCP. MCP does not enroll members: first visit the browser account page and complete the existing approval process. Revocation prevents subsequent dispatch; it cannot cancel a business operation already running.

The adapter creates a fresh server per request and stores no session identity or permission snapshot. Missing `Origin` is allowed for remote clients; when present it must match the platform origin. Cross-site browser requests are rejected. Browser app APIs retain their existing mandatory same-origin write check. No cross-origin browser CORS access is added.

## Register an app tool

First declare an action such as `records.read` in the app's catalog entry and run `pnpm apps:sync`. In `platform/apps/<id>/server.tsx`, add `tools` to the existing module:

```tsx
import { z } from "zod";
import type { AppModule } from "../../src/platform/contracts";
import { defineAppTool } from "../../src/platform/mcp-tool";
import { searchVisibleRecords } from "./records";

export default {
  Page: () => <p>Records</p>,
  tools: [
    defineAppTool({
      name: "search",
      description: "Search records visible to the current member",
      permission: "records.read",
      readOnly: true,
      inputSchema: z.object({ query: z.string().trim().min(1).max(80) }).strict(),
      async execute({ query }, context) {
        // Implement this app function with record-level access and bounded results.
        return { records: await searchVisibleRecords(context.member.id, query) };
      },
    }),
  ],
} satisfies AppModule;
```

`searchVisibleRecords` is an app implementation placeholder, not a platform API. Share business functions between page/API/tool handlers so record-level rules stay consistent. The platform automatically enforces the declared action; handlers must check any additional actions needed by conditional operations. `readOnly` supplies a client hint, not authorization or a guarantee that code cannot write. Mark writes accurately and require their own declared action. Client confirmation cannot grant a missing permission.

For an app named `example`, this tool is advertised as `example__search`. Tool names are lowercase letters/digits/underscores starting with a letter, up to 64 characters; the combined name is at most 128. Descriptions must be nonempty and at most 1,000 characters. Duplicate names, undeclared actions or more than 100 app tools fail closed. Keep schemas explicit and bounded. Tool output must be a JSON-serializable object with only data the current member may receive. Use pagination for larger results.

The transport accepts POST only, JSON responses, requests up to 16 KiB and serialized tool payloads up to 64 KiB. Protocol envelopes add overhead. It provides no persistent sessions, SSE subscriptions, resources, prompts or background tasks. Successful mutations must handle retries safely where duplicate execution would matter. Private responses are no-store and exceptions return generic messages. Add application audit history where required; the adapter does not automatically audit business operations.

CI rejects app imports of the MCP SDK and additional routes beneath `/mcp`. Use `defineAppTool` and the shared `AppContext`. Modules remain trusted code in one Worker, not sandboxes. Private tool results leave Slice for the selected MCP client and its model provider. Any MCP-capable app may connect, so approved apps are guidance, not enforcement: disclose only necessary data. See [data boundaries](data-boundary.md).

## Activate remote sign-in

Each step below is a production change and needs maintainer authorization at the time. No D1 migration is needed.

1. **Create resources.** Done November 5, 2026: the production namespace `slice-launcher-oauth` is bound as `OAUTH_KV` in `platform/wrangler.jsonc`. For a new environment, create a separate namespace (never reuse another app's, such as Deal Toy's) and set its ID through a reviewed PR. The rate limit binding (`OAUTH_LIMITER`, 20 requests a minute per address) needs no separate resource.
2. **Release with the feature off.** Deploy through the normal workflow with `AI_CONNECTIONS_ENABLED` set to `"false"`. While Access still fronts the site, AI apps cannot connect; the post-deploy check accepts either an Access redirect or Slice's challenge on `/mcp`.
3. **No Access bypass is needed.** Slice replaced Cloudflare Access with its own Google sign-in ([membership](membership.md#production-activation-checklist)); once Access is switched off, these paths are reachable directly. Do not enable Access managed OAuth.
4. **Check discovery.** Without credentials, `/mcp` must return 401 with a `WWW-Authenticate` Bearer challenge whose metadata is on Slice OS's own origin, names Slice OS as authorization server and `<origin>/mcp` as resource. `/api/membership` must still return 401 without a Slice session.
5. **Connect real clients.** In Claude and ChatGPT (see [Connect your AI](connect-your-ai.md) for menus), add `<origin>/mcp`, sign in, choose **Allow** on the approval page, list tools and call `slice_apps`. Confirm tool visibility matches the member's grants.
6. **Turn on the UI.** Set `AI_CONNECTIONS_ENABLED` to `"true"` through a reviewed PR and release. Confirm the top bar shows **AI connected** and the account page lists the app. Done November 6, 2026, before step 5, by maintainer decision: the switch changes only what pages show, so steps 5 and 7 are still to do with it on.
7. **Check revocation.** Disconnect the app from the account page and confirm its next request fails. Suspend a synthetic test member and confirm their connected app stops. Confirm browser sign-in and the release smoke checks still pass. Record the tested client versions and release, and update the status line in Connect your AI and its agent instructions to say real clients were checked.

**Rollback.** A code rollback to a release before Slice OAuth makes `/mcp` fail closed for AI apps. Turning `AI_CONNECTIONS_ENABLED` off hides the status and list without revoking anything; revoke grants by disconnecting them.

Official references: [`@cloudflare/workers-oauth-provider`](https://github.com/cloudflare/workers-oauth-provider) and the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk). Versions are pinned in the Slice OS manifest.

## Validation

`src/platform/mcp.test.ts` exercises the real SDK client, signed synthetic identities and isolated D1 membership: filtered discovery, dispatch, revocation, cross-user isolation, service/forged identity rejection, bounded input/output and error handling. `mcp-worker.test.ts` separately bundles the adapter and performs signed discovery/calls in workerd, using a test-only identity key and state; a second case there publishes a member app with a tool against a real local database and checks that the tool is offered and that its input is checked from the app's own description. Production build smoke checks that the compiled `/mcp` route rejects a synthetic service identity. `src/ai-connections/oauth-worker.test.ts` runs the real Slice OAuth Worker in workerd: discovery, registration rules and rate limits, PKCE sign-in, pass lifetime, renewal, revocation, suspension, identity rebinding, refusal of Access headers on `/mcp`, and that passes contain no email or subject. `consent.test.ts` covers the approval page, including replayed and cross-site approvals and hostile app names. None of these tests contacts production OAuth or uses real private data.

Run the full gate in [AGENTS.md](../AGENTS.md). App authors must add tests for their own schema, business rules, record ownership, restricted actions and denied/revoked access. The forward deployment check also requires the CI service identity to receive a private HTTP 401 from `/mcp`; rollback remains compatible with verified older releases that did not have this route.

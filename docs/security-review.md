# Security checks and review

## Automated gates

Secret scanning, push protection and private vulnerability reporting are on (re-enabled 2026-10-16 after the org transfer). Dependabot alerts and security updates have now been enabled; version-update configuration is in `.github/dependabot.yml`. CodeQL advanced analysis scans JavaScript/TypeScript and Actions without building contributor code in its write-permission job. High/critical security findings (score >=7) and error-level findings fail the SARIF gate; failed/missing scanner output fails. PR dependency review rejects newly introduced high/critical vulnerabilities. Lower-severity findings remain visible for triage. All external Actions are pinned to verified upstream commit SHAs and updated by Dependabot.

The stable required `validate` check aggregates quality and security. A cancelled, failed, skipped, or missing required prerequisite is not success. GitHub-hosted runners have no dependency on the Mac mini. PR code execution jobs receive no production/model credentials. CodeQL's write token is limited to security events; it performs no install/build of contributor code. Do not execute PR code from pull_request_target or download executable PR artifacts in privileged review jobs.

## Exceptions

No exceptions are currently configured. Never globally disable scanning or lower severity thresholds to land a change. An exception requires a separate owner-reviewed PR recording the exact advisory/rule, affected dependency/version/path, reason, mitigation, owner, expiry (maximum 14 days), and removal issue. The PR must implement a matching scoped allow entry plus a date-expiry check and tests that an expired/unrelated exception still fails. Until those mechanics are reviewed and merged the gate remains blocked. Suppressions in SARIF do not bypass the severity gate. This deliberate process prevents an undocumented permanent bypass.

## Human review

Authentication changes: trace issuer/audience/signature validation, expiry, service rejection, identity linking, and failure behavior. Authorization changes: trace current membership, pending/suspended restrictions, deny overrides, delegation, last owner, direct APIs and private directory data. Schema changes: test empty and prior-state upgrades, constraints, audit atomicity, and backward compatibility. Workflow changes: inspect every trigger, checked-out ref, credential scope, cache/artifact source, shell interpolation, cancellation, and publishing permission. Review the actual diff even when automated checks pass.

Sign-in changes (`src/membership/google.ts`, `session.ts`, `current.ts`): check state, PKCE and nonce handling; ID token signature, issuer, audience and expiry; `email_verified`; that email-based claims (invitations, the owner seat, legacy re-linking) are refused unless Google manages the address (Gmail, or `hd` equal to the address's domain), enforced in `enroll` from the session's stored `email_managed` flag, not only at sign-in; that legacy Access identities are re-linked only once and only from the legacy issuer prefix; HttpOnly/Secure/SameSite=Lax `__Host-` cookies with only hashes stored; a fixed 30-day session that use does not extend; sessions deleted when a member is suspended or removed; same-origin sign-out; and the `next` return path limited to `/authorize?…`.

AI sign-in changes (`platform/worker/index.ts`, `src/ai-connections/`): confirm that `/mcp` accepts only Slice passes, never a session cookie or Access header. Check that grants carry only the member's subject and email and that membership is reloaded on every call. Check that a pass is issued or renewed only for an active member, and that suspending or removing a member disconnects their apps. Check registration rules (HTTPS or loopback callbacks), rate limits, that the approval page always shows the app's return address, and that codes and passes contain no email or subject. Registration is open to any MCP app, so the approval page and Disconnect are the safeguards: check that an address outside `supported-apps.ts` always gets the warning, that the checked list holds only exact sign-in addresses taken from the vendor's own documentation, never a whole site, and that app names are cleaned of control and text-direction characters wherever they are shown. Grants, passes and activity live in the `OAUTH_KV` namespace.

Open page changes (`platform/src/member-apps/front-door.ts`, `open.ts`, `asking.ts`; [pages open to people outside Slice](member-apps.md#pages-open-to-people-outside-slice)): this is the one place a request is answered without knowing who sent it. Check that it is reached only while `OPEN_PAGES_ENABLED` is exactly `"true"`, only for an app whose `openPages` a Slice admin set, only while that app is live, and only at `/open`, `/open/…`, `/api/open/…` and the kit's files; that every other address, and every other app, takes the path it took before; that an outsider is given the live version and never a preview; that the headers for an app's code are built from nothing (`setOutside`), so no cookie, credential, identity header or network address is passed on; that the code is called with no member, so it can reach neither Slice's history nor the outside model; that a change still needs the app's own `Origin`; and that the body limit, the two minute limits and the daily count are asked before the code runs. Only a Slice admin may send `memberapp.open`. For an app in the shape (`platform/src/app-shape/`), check also that a file under `open/` can import nothing outside that folder but React and the kit (`compile.ts`), so the open entry carries no member screen; that the kit asks Slice OS nothing once `startOpen()` has run (`kit/where.ts`); and that `server/index.ts` reads the outside mark first, answers an outside request only at a route under `/api/open/`, and refuses a request there that names a member.

Ivan is the sole maintainer and the only code owner. A `main` ruleset requires a code-owner approval on PRs. Every repository admin can bypass it when merging a PR, so admins merge their own PRs without independent approval; required checks still apply. Revisit this before adding admins. Only admins can run rollback. No AI check can approve, merge, deploy, mutate the database, or waive deterministic checks.

## What the Worker logs

Sign-in and connection events go to the Worker's logs (Cloudflare Workers Logs; `observability` is on in `platform/wrangler.jsonc`) as one JSON line each:

| Event                        | When                                                                                  | Fields                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `sign_in_succeeded`          | A Google sign-in completed and a session started                                      | `subject`, `emailManaged`, `known` (false for someone Slice had not seen before)              |
| `sign_in_failed`             | A sign-in attempt was refused                                                         | `reason`: `state`, `google`, `unverified`, `email`, `rate` or `unavailable`                   |
| `ai_connection_approved`     | A member chose Allow on the approval page                                             | `subject`, `clientId`, `returnsTo` (the origin the app returns to)                            |
| `membership_request_failed`  | The membership API, an app or an AI tool hit an unexpected error                      | `error` (the error's name); `message` (first 300 characters) only when the database raised it |
| `access_loss_cleanup_failed` | A suspended or removed person's AI apps could not be disconnected                     | `action` (`member.update` or `member.remove`), `error` (the error's name)                     |
| `open_changes_not_counted`   | The day's count of an app's outside changes could not be kept; the change was refused | `error` (the error's name)                                                                    |
| `open_pace_not_asked`        | A rate limit for an app's open addresses could not be asked; the request was refused  | `error` (the error's name)                                                                    |

Lines carry a person's sign-in account ID, never their email address, and nothing from Google's reply. Apps and AI tools report failures through the same path and their messages may quote the records they were handling, so only database messages, which name a statement or constraint, are logged. Cloudflare attaches the request's time, address and ray ID to each line. Membership changes themselves are in access history, not here. How long these logs are kept is a Cloudflare account setting; check it before relying on them after an incident.

Completed sign-ins are limited to 60 a minute per network address (`AUTH_LIMITER`). Starting a sign-in is not counted, because it does no work on Slice's side. The limit is per address, so someone on the same network as other members can still use up that network's allowance; people already signed in are unaffected.

What an app's [open addresses](member-apps.md#pages-open-to-people-outside-slice) take from people who are not signed in is limited per app, not per address: 120 changes and 600 reads a minute (`OPEN_CHANGE_LIMITER`, `OPEN_READ_LIMITER`) and 5,000 changes a day. One person can therefore use up an app's allowance for everyone; no other app, and nothing of Slice OS's own, is affected.

## Browser security headers

The Worker adds these to every response it produces (`platform/src/platform/security-headers.ts`), unless a route already set its own value:

- `Strict-Transport-Security` and `X-Content-Type-Options: nosniff` on everything.
- On pages: a `Content-Security-Policy` that loads scripts, styles, images and data only from Slice's own origin and forbids framing, plus `X-Frame-Options: DENY` and `Referrer-Policy: same-origin`. [People's pictures](membership.md#profiles) are copies answered from Slice's own origin, so no page loads an image from anywhere else.

The AI approval page keeps its own stricter policy. Static files are served by Cloudflare before the Worker runs, so their headers are in `platform/public/_headers`.

Limits to keep in mind:

- The page framework writes page data into inline scripts, so the policy allows inline scripts. It limits where a page can load from, send data to and be framed by. It does not stop script that has been injected into a page; that would need per-request nonces from the framework.
- zod tests whether it may compile code at runtime. The policy refuses, zod falls back, and the browser console shows one policy report on pages that validate data in the browser. Nothing is broken.
- `pnpm smoke:launcher` requires these headers on the compiled Worker. The post-deploy check does not, so that it still accepts older releases as rollback targets.

## Requests the Worker answers itself

Before sign-in or any page runs, the Worker entry (`createSliceWorker` in `platform/src/ai-connections/oauth.ts`) answers two kinds of request:

- **Plain HTTP** is redirected to the same address over HTTPS (308). Loopback addresses are exempt so local development works.
- **The page framework's image endpoint** (`/_next/image`, `/_vinext/image`) returns 404. Slice serves its images as static files and has no image optimizer or Cloudflare Images binding. Left open, the framework's own answer on that path redirects to the address it is given. `pnpm smoke:launcher` checks that the compiled Worker keeps it closed; review that check when upgrading the framework, which may add or rename such paths.

The membership API never sends a person's sign-in account ID (`subject`) to a browser. Member lists and history entries carry `signedIn: true` or `false` instead (`memberRecord` and `auditView` in `platform/src/membership/domain.ts`). The stored records are unchanged.

## Existing dependency risk observed 2026-10-04

Dependabot alert #1, [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm), flags stack-exhaustion denial of service in `braces <=3.0.3`; GitHub currently reports no patched version. The locked path is vinext → vite-plugin-commonjs → vite-plugin-dynamic-import → fast-glob → micromatch → braces 3.0.3. It is build tooling, but the package is transitively classified as a runtime dependency by GitHub. This task does not claim the vulnerability fixed or conclusively unreachable. Time-limited isolated CI limits a build denial of service; it is not a vulnerability patch. Keep the alert open and monitor an upstream fix or replacement. Dependency review gates newly introduced vulnerable dependencies; existing alerts remain visible and require triage.

## Workflow syntax validation

Shared validation runs official actionlint 1.7.12, downloading the fixed Linux release and verifying its SHA-256 before execution. Local verification used the corresponding checksum-verified Mac arm64 release. It caught and corrected use of `runner.temp` in an unsupported job-level environment expression; isolated recovery paths are now initialized within a runner step. The sole ignored diagnostic is actionlint's unrecognized `concurrency.queue` key: GitHub supports [`queue: max`](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), which this linter version has not implemented. Remove that narrow compatibility exception when updating actionlint. ShellCheck is disabled in actionlint; CodeQL Actions analysis remains enabled. This does not disable expression/type validation.

## CodeQL result metadata and final review corrections

CodeQL query-pack rules are emitted in SARIF `tool.extensions`, with result-level
component references. The required severity gate resolves that metadata and fails on
missing or ambiguous rules; regression tests cover both extension rules and missing
metadata. The initial driver-only parser incorrectly passed a report containing high
findings. Running the corrected gate against that same downloaded report rejected all
four high findings before the source fixes.

Release/provenance file reads now open with `O_NOFOLLOW | O_NONBLOCK`, validate
the open descriptor, read through that same descriptor, and enforce byte limits
(64 MiB per release file; 2 MiB per provenance JSON). Isolated runner directories
and no concurrent untrusted processes remain part of the release trust boundary.
The HTML smoke probe recognizes case-insensitive asset tags, and architecture
test-directory matching is separate from the filename suffix expression.

The outbound-request alert traced to the GitHub event file's PR number used in a
GitHub API path, not a credential file. That field is now explicitly converted to
a number and validated as a positive safe integer before publishing. No scanner
rule was disabled or finding suppressed to pass these checks.

## PR 11 medium-severity conversation triage — 2026-10-15

Reviewed the remaining CodeQL conversations against the final source, separately from the required high-severity gate. No rule, severity threshold, or alert was suppressed or dismissed.

- `js/prototype-polluting-assignment` in `scripts/check-launcher.test.mjs`: the fixture selected a route from an ordinary object using a request URL and later changed its body for an uppercase-tag test. Replaced the lookup with a `Map`, so prototype properties cannot resolve as routes. Existing smoke tests verify the route fixture still behaves correctly. This is defense-in-depth test-server hardening, not a demonstrated production exploit; the production router is unaffected.
- `js/file-access-to-http` in `scripts/ai-review/github.mjs`: the source is GitHub's event file, not a credential file. PR numbers are converted to positive safe integers, refs are validated 40-character SHAs, and the repository is validated before API calls. The endpoint is fixed to `api.github.com`, redirects are forbidden, and request count/body/time are bounded. Sending those identifiers and validated advisory findings to this repository's GitHub API is intended functionality.
- `js/file-access-to-http` in `scripts/ai-review/core.mjs` from `evaluate-jev.mjs`: the source is the checked-in synthetic fixture corpus explicitly submitted for optional evaluation. Provider endpoints are fixed, account IDs are validated, credentials are injected separately, and the corpus does not contain private records or keys. Sending those public synthetic source examples is intentional. The PR review workflow does not enable Jev or inject its credential.

These two outbound-data conversations are resolved by tracing the intended data flow and its boundaries, not by claiming CodeQL found no data flow. The scanner and ordinary review continue to apply to future changes.

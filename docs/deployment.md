# Slice OS releases and recovery

Slice OS and every registered app module ship together as one Cloudflare Worker built with vinext. The current configured Worker is `slice-launcher`, with membership data in D1. Slice's own Google sign-in (sessions in D1) identifies people; it replaced Cloudflare Access on November 5, 2026 (see [membership](membership.md#production-activation-checklist)). Application authorization remains responsible for current membership and permissions.

## Pipeline

```mermaid
flowchart LR
  PR[Pull request] --> Checks[Reusable validation]
  PR --> Security[CodeQL and dependency review]
  Checks --> Gate[Required validate]
  Security --> Gate
  Main[Protected main] --> Tested{Same files as a pull request that passed?}
  Tested -->|yes| Artifact[Immutable artifact plus content digest]
  Tested -->|no| ReleaseChecks[Same validation and security checks]
  ReleaseChecks --> Artifact
  Artifact --> Production[Serialized production job]
  Production --> Smoke[release SHA, HTML, assets, sign-in boundary, membership/MCP denial]
  Smoke --> Provenance[Verified release record]
  Provenance --> Manual[Explicit rollback workflow]
```

The exact job name `validate` remains the branch protection context. It runs even when prerequisites fail or skip and fails unless every expected job succeeded. PR validation receives no production or model secrets. It runs formatting, architecture/lint checks, TypeScript, unit/integration tests, critical-module coverage, migration tests, synthetic browser tests, production build, and a local Worker smoke check. Browser diagnostics contain synthetic identities and are retained for seven days on failures.

Tests must leave the checkout unchanged; validation fails if they modify or add repository files. Release validation then builds once, in a separate job from a fresh checkout and install, so files written by tests (including git-ignored ones such as `.env` files) cannot reach the release. It embeds `SLICE_RELEASE_SHA` in the health endpoint. It inspects every deployable file for synthetic harness markers, forbidden environment files, and symlinks, then records SHA-256 file hashes and a combined content digest. GitHub stores the immutable release artifact for 30 days. The production job downloads the exact artifact ID from its own validation job and compares its source, files, and digest against the separate validation output before invoking the locked Wrangler version with `--no-bundle`. It does not rebuild.

**The checks run side by side.** Shared validation is three jobs that start together: format, lint, types and build; unit tests; and browser tests. A pull request waits for the slowest of them, where one job running them in a row took eight minutes. The unit tests of Slice OS itself run once, with coverage; they used to run a second time without it.

**The release tests only what was not tested.** Main accepts a pull request only when `validate` passed on a branch that was up to date, so a squash merge gives main the same files the pull request's last commit had. Before anything else, the release asks GitHub whether that is true of this commit (`scripts/tested-tree.mjs`): a merged pull request made it, the two commits have the same Git tree, and `validate` from GitHub Actions passed on that tree. If so, it builds from a clean checkout and deploys, and the security checks run beside it for main's code-scanning result without holding it up. If not, or if GitHub cannot say, it runs every check and the security checks first, as it always did. Until November 30, 2026 the release repeated all of them every time, and CI ran them a third time on the push to main; a merge commit that differs from what was checked is still the case the full run exists for. This departs from the CI standard's "trigger on default-branch pushes" for tests, on the maintainer's decision, to cut about fifteen minutes from each change.

## Production configuration

Retain the protected GitHub `production` environment, restrict it to protected main, and keep these secrets there:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`, scoped to the intended account and Worker with the permissions needed by deploy, deployment status, and rollback.

Repository variable `SLICE_LAUNCHER_URL` identifies the protected production origin. It has been `https://sliceos.app` since [Slice OS moved there](launcher-address.md) on November 20, 2026. `SLICE_LAUNCHER_DEPLOY_ENABLED=true` enables forward deployment. Production checks run without any credential: Slice's own sign-in has replaced Cloudflare Access (retired November 5, 2026). No production settings are changed by these files alone.

Both deploy and rollback share `slice-launcher-production` concurrency, preserve queued jobs, and do not cancel an in-flight production change. Immediately before forward deployment, the job checks whether its commit is still main; superseded commits skip upload. A main update during deployment is handled by the next queued release. Manual rollback intentionally restores the operator-selected prior release even if it is not current main; operators should pause forward deployment during incident recovery when a queued new release would supersede recovery.

Dependencies install without lifecycle scripts in production jobs. Production credentials are available only to the actual deployment/recovery step, not installation, artifact download, or contributor validation.

### Switching open pages on

[Pages open to people outside Slice](member-apps.md#pages-open-to-people-outside-slice) ship switched off: `OPEN_PAGES_ENABLED` is `"false"` in `platform/wrangler.jsonc`. While it is off, the code that answers outsiders is never reached and nothing reads the table from migration 0017, so the release that adds it needs no migration first. These steps change production and need the maintainer.

1. **Release both parts first.** The first release had no open screens for an app in [the shape](member-apps.md#the-app-shape); the second added them. The switch stays off until both are in.
2. **Confirm that no live app already uses the open addresses.** Once the switch is on, a member's requests under `/api/open/` are passed to the app's code as an outsider's, with no member named, and a page under `/open/` is no longer counted as a use of the app. Look at the files of every live version for anything under `open/`, and at every app with server code for a route under `/api/open/`. One app had server code when this was designed.
3. **Apply migration `0017_open_changes.sql`** through the [approved process](migrations.md). It adds one empty table and changes nothing else. With the switch on and the table missing, every change at an open address is refused with 503.
4. **Set `OPEN_PAGES_ENABLED` to `"true"`** in a pull request. Two of the design's checks can be done before this, on the live site: an app nobody opened sends a browser that is not signed in to sign in at `/open/…` and answers 401 at `/api/open/…`, and a member who is not a Slice admin cannot open an app.
5. **Run the [seven checks](superpowers/specs/2026-12-07-open-pages-design.md#checking-it) with a made-up app** straight after that release, and record what was and was not seen in [member apps](member-apps.md#what-has-not-been-verified). If one fails, set the switch back.

To switch off again, set `OPEN_PAGES_ENABLED` back to `"false"`. From that release no app answers anyone who is not signed in. Each app's setting is kept, and so is what its forms collected.

### Switching Files on

[Files](files.md) was switched on on December 8, 2026: the bucket was created, migration 0018 applied, and `FILES_ENABLED` set to `"true"` in `platform/wrangler.jsonc`. The steps are kept here for a new environment. While the switch is off, nothing reads the bucket or the tables from migration 0018, and every address under `/api/files` answers 503. Three things are the maintainer's to do by hand, in this order. None is done by a release. On December 8 the page was tried on the built Worker run locally with the switch on, since Slice OS has no preview deployments.

1. **Create the bucket `slice-files`** on Slice's Cloudflare account (`wrangler r2 bucket create slice-files`). The Worker's configuration names it, so it must exist before the first release that includes Files, switched on or not. If it is skipped, that release fails and the earlier one keeps serving.
2. **Apply migration `0018_files.sql`** through the [approved process](migrations.md). It adds four empty tables and changes nothing else. If it is skipped and the switch is turned on, every address under `/api/files` still answers 503 `Files are switched off.`, and the log says `files_tables_missing`.
3. **Set `FILES_ENABLED` to `"true"`** in a pull request of its own, after the page for Files is built and has been tried on a preview. If it is skipped, nothing changes for anyone.

To switch off again, set `FILES_ENABLED` back to `"false"`. Every file and every record is kept, and nothing reads them until it is switched back on.

### Switching Open with on

[Open with](files.md#opening-a-file-with-an-app) ships switched off: `FILES_OPEN_WITH` is `"false"` in `platform/wrangler.jsonc`. While it is off, nothing reads the two tables from migration 0019, no file's menu offers it and no app's address answers under `/__slice/files`, so the release that adds it needs no migration first. These steps change production and need the maintainer.

1. **Apply migration `0019_file_opens.sql` by hand, on its own,** after noting a restore point for the database. It adds two empty tables and two indexes and changes nothing else. Do not run every outstanding migration: `0017_open_changes.sql` is deliberately not applied while open pages are off, and `0018` was applied on its own for the same reason. Record what was run as the [approved process](migrations.md) asks.
2. **Set `FILES_OPEN_WITH` to `"true"`** in a pull request of its own. If step 1 was skipped, the addresses under `/api/files/<id>/apps` and `/__slice/files` answer 503 `Files are switched off.`, the log says `files_tables_missing`, and the rest of Files works as before.
3. **Try one file** straight after that release, with a made-up file and an app in the shape that lists its ending under `"opens"`: as someone who runs the app, choose **Open with**, see the file in the app, save, and find the new version in Files; as a Slice admin, agree to the app on its page; as a member who does not run it, see it offered only after that; then **Take away**, and see the app refused. Record what was and was not seen in [Files](files.md#what-has-not-been-verified). If anything is wrong, set the switch back.

To switch off again, set `FILES_OPEN_WITH` back to `"false"`. From that release no app is answered about any file. What was handed over, each Slice admin's agreement and every file an app saved are kept.

## Verification and provenance

Health returns `{ "status": "ok", "release": "<40-character source SHA>" }` with `Cache-Control: no-store`. Local development defaults to `development`. Production verification requires:

1. Health serves the intended source SHA, and the Slice OS HTML and its CSS/JavaScript assets load from the same origin.
2. Requests without credentials must not reach private data: the Slice OS shell is public, the membership API returns a private 401 (JSON, no-store), and `/mcp` returns Slice's OAuth challenge with bounded same-origin metadata naming Slice OS as authorization server and `<origin>/mcp` as resource. Any redirect fails the check.
3. An anonymous request to membership receives HTTP 401 and JSON with no-store. Forward deployments also require this denial from a `tools/list` call to `/mcp` (`SLICE_MCP_REQUIRED=true`).
4. Wrangler reports the uploaded Worker version serving 100 percent of traffic.

A release takes a few seconds to switch over, and during that time the old and the new version both answer. Three things are therefore tried again, each for up to 30 seconds:

- **Health:** a 404, 502, 503 or 504, a refused connection at local startup, or the previous release's identity.
- **The page and its files:** when a stylesheet or script the page names answers 404, the check reads the page again and checks the files that read names. This covers a page written by one version naming a file that only the other version has. The check passes only when a single read of the page has every file it names, and the log says which file was missing.
- **The membership and MCP probes:** a 404 while the route is not there yet.

Everything else fails at once: any other sign-in response, exposed membership data, a malformed response, a file with the wrong type or no content, a file that answers anything other than 200 or 404, or a failed sign-in boundary. A file that is still missing when its 30 seconds end fails then. Checks never follow redirects or leave the Slice OS origin.

The page retry was added after the release of `0c4ee9c` on 2026-11-29 failed on a missing script while the new version was already serving, and passed when run again seconds later. That explanation was read from the log; it has not been reproduced against a real release.

After all verification succeeds, the workflow stores `verified-release.json`, the manifest, and deployment status for 90 days. Together they link source SHA, GitHub run, immutable artifact ID/service digest, content digest, Worker version, deployment ID, and verification time. Failed smoke checks remain failed runs and cannot create verified provenance. GitHub Actions job failures are the notification mechanism; no external messaging integration is used.

Local verification, using the project's Node/pnpm environment:

```sh
SLICE_RELEASE_SHA=$(git rev-parse HEAD) pnpm build
SLICE_RELEASE_SHA=$(git rev-parse HEAD) pnpm smoke:launcher
node --test scripts/check-launcher.test.mjs scripts/release.test.mjs
```

Synthetic application tests do not establish real Google sign-in. Production verification requires actual credentials and the deployed perimeter.

## Explicit rollback

Only repository administrators can roll back: the job stops before using production credentials if the person who started or re-ran it is not an administrator. Use **Actions → Roll back launcher → Run workflow**, select `main`, supply the successful **Deploy launcher** run ID for the desired previously verified release, and give a non-sensitive reason. Before execution, review the selected release's migration compatibility and the current incident. Releases before the in-app sign-in release (`a3e3a4f`, PR #62) expect Cloudflare Access, which is off; they fail closed and also fail the rollback's sign-in boundary check, so they are not usable rollback targets.

The workflow validates run metadata before downloading any artifact. It downloads the exact named provenance artifact into an isolated runner temporary directory, never over the trusted checkout. It then accepts only the three expected bounded ordinary JSON files, rejects symlinks and extra entries, and cross-checks their source and deployed version. It rejects failed/in-progress runs, other workflows, non-main branches, PR events, source mismatches, unverified records, malformed digests, and invalid Worker/deployment IDs. No arbitrary Worker version input is accepted. It invokes `wrangler rollback <verified-version> --name slice-launcher --message <reason>`, verifies the original source SHA and security checks again, and confirms that version has 100 percent traffic. Successful recovery evidence is retained for 90 days.

There is no automatic rollback. A failed rollback verification remains failed and requires investigation. Artifact expiration/deletion or Cloudflare version/resource limitations can prevent rollback. Keep a suitable verified record before retiring old releases; do not forge a record for a pre-pipeline version. Successful shared releases were verified on 2026-10-15, including PR #21. Rollback eligibility still depends on the selected release record and retained Worker version.

Worker rollback does **not** restore D1 data or undo migrations. Follow [the migration policy](migrations.md). Rollback mechanics are tested with local artifact and API-response fixtures; shared production deployment has succeeded, but a live rollback exercise has not been verified.

Official command references: [Wrangler Worker commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/) and [rollback limitations](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/). Command flags and deployment JSON shape were checked against this repository's installed Wrangler.

## Ownership transition

When Slice takes ownership, migrate repository/environment administration, account-scoped credentials, target Worker/D1 bindings, hostname, and the Google OAuth client (redirect URI and `GOOGLE_CLIENT_SECRET`) together. Verify identity, current membership authorization, and rollback eligibility before enabling automated releases in the new account. Account membership is not application membership.

## Inherited app deployment

Apps under `platform/apps` are compiled into `platform/dist` by the existing build. `check:platform` runs before both lint and build: no additional Worker configuration, cloud token, hostname, workflow or upload step is needed. The verified release artifact and rollback contain all modules. The deployment switch, concurrency, main-revision guard, protected environment, and post-deploy smoke remain shared. Rollback affects every app together and does not revert database contents.

## Remote MCP sign-in

The platform owns `/mcp` and shares its deployment and security checks with all modules. AI apps sign in through Slice's own OAuth. Follow [MCP activation and rollback](mcp.md#activate-remote-sign-in). Worker rollback does not restore stored connections or sessions. Release smoke checks the perimeter and service denial; it does not establish that a human client can finish OAuth.

## Repository layout changes

The deployable package is now in `platform/` (previously `apps/launcher/`); its pnpm name stays `@slice/launcher`. Validation, artifact upload/download, deployment, smoke checks and browser diagnostics all use the current path. This is a source-layout change, not a new Worker, database, hostname or Access audience. Older verified rollback targets use their recorded Worker version and do not depend on the old source folder.

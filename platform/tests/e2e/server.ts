// slice-e2e-only: this file is never an application/Worker entry point.
import { createServer } from "node:http";
import { rm } from "node:fs/promises";
import { createServer as createViteServer } from "vite";
import react from "@vitejs/plugin-react";
import { createLocalJWKSet, exportJWK } from "jose";
import { filesPath, filesRequest as fileStoreRequest } from "../../src/files/api";
import { memoryBytes } from "../../src/files/bytes";
import { appFilesRequest } from "../../src/files/for-apps";
import { OpenRecords } from "../../src/files/open-records";
import { FileOpens } from "../../src/files/opens";
import { FileRecords } from "../../src/files/records";
import { Files } from "../../src/files/service";
import { verifyIdentity } from "../../src/membership/auth";
import { errorResponse, membershipRequest } from "../../src/membership/api";
import { memoryPhotos } from "../../src/membership/photo";
import { photoChange, photoFile } from "../../src/membership/photo-api";
import { Repository } from "../../src/membership/repository";
import { filesRequest } from "../../src/member-apps/files-route";
import { iconRequest } from "../../src/member-apps/icon-route";
import { appInfo } from "../../src/member-apps/info";
import { appsOnly, memberAppDescriptor, shownVersion } from "../../src/member-apps/registry";
import { MemberApps } from "../../src/member-apps/service";
import { editsApp } from "../../src/membership/app-access";
import { effectivePermissions } from "../../src/membership/domain";
import { downloadRequest, fileRequest, infoRequest, saveRequest } from "../../src/skills/routes";
import { Skills } from "../../src/skills/service";
import { memorySkillStore } from "../../src/skills/store";
import { memoryFiles } from "../member-apps/memory-files";
import { database, migrate, reset } from "../database";
import { APP_ANALYTICS_FROM, appUsage, ownUsage, ownUsageByDay } from "../../src/usage/usage";
import { authConfig, keyPair, createIdentityKey } from "./identity";

import { workspacePort } from "../../workspace-ports";
const port = workspacePort(100, 4173);

const fixture = await database();
await migrate(fixture.db);
await reset(fixture.db);
const repo = new Repository(fixture.db);
// Member apps in the harness live under a made-up host; nothing is served there. Their files go
// to an in-memory store.
const APP_HOST = "apps.slice-e2e-only.test";
const memberApps = new MemberApps({
  repository: repo,
  files: memoryFiles(),
  origin: `https://${APP_HOST}`,
  // slice-e2e-only: stands in for Cloudflare, so an app can be published with server code and
  // tools. Nothing is uploaded and no server code ever runs here.
  cloud: { ensureDatabase: async () => "e2e-only", uploadServer: async () => {} },
});
// Skills (docs/skills.md) in the harness: the real service over an in-memory file store.
const skills = new Skills({
  repository: repo,
  store: memorySkillStore(),
  origin: `http://127.0.0.1:${port}`,
});
// Files (docs/files.md) in the harness: the real service and addresses over the test database and
// an in-memory bucket that keeps the real one's rules for pieces. Switched on unless a test
// switches it off through /__e2e/files.
const fileStore = new Files({ records: new FileRecords(fixture.db), bytes: memoryBytes() });
let filesOn = true;
// Open with (docs/files.md) in the harness: off, as it is where Slice OS runs, until a test
// switches it on through /__e2e/files.
const fileOpens = new FileOpens({ files: fileStore, records: new OpenRecords(fixture.db) });
let openWithOn = false;
const isFiles = (url = "") => url === "/api/files" || /^\/api\/files[/?]/.test(url);
// slice-e2e-only: what an app's own page asks about a file it was handed, which in production
// is asked at the app's address under /__slice/files. The harness serves nothing at an app's
// address, so a test passes those requests on to here.
const APP_FILES = /^\/__e2e\/app-files\/([a-z][a-z0-9-]{2,31})((?:\/[\w-]+)*)(?:\?.*)?$/;
// People's pictures in the harness: the real endpoints over an in-memory store.
const photos = memoryPhotos();
await createIdentityKey();
const pair = await keyPair();
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(pair.publicKey)), kid: "slice-e2e-only" }],
});
const vite = await createViteServer({
  configFile: false,
  root: process.cwd(),
  plugins: [react()],
  server: { middlewareMode: true, fs: { deny: ["**/.e2e/**", "**/.env*", "**/*.{crt,pem}"] } },
  appType: "custom",
});
const server = createServer(async (req, res) => {
  try {
    if (
      req.url?.startsWith("/api/membership") ||
      req.url?.startsWith("/api/member-apps/") ||
      req.url?.startsWith("/api/skills/") ||
      req.url?.startsWith("/api/photos") ||
      isFiles(req.url) ||
      APP_FILES.test(req.url ?? "") ||
      req.url === "/__e2e/files" ||
      req.url === "/__e2e/member-app" ||
      req.url === "/__e2e/app-use" ||
      req.url === "/__e2e/skill"
    ) {
      // A piece of a file uploaded to Files can be 8 MB; everything else here is far smaller.
      const most =
        isFiles(req.url) || APP_FILES.test(req.url ?? "") ? 9 * 1024 * 1024 : 4 * 1024 * 1024;
      const body =
        req.method !== "GET" && req.method !== "HEAD"
          ? // As bytes: files added to a skill from a browser arrive as a form, not as text.
            await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              let size = 0;
              req.on("data", (chunk: Buffer) => {
                chunks.push(chunk);
                size += chunk.length;
                if (size > most) req.destroy(new Error("oversized test request"));
              });
              req.on("end", () => resolve(Buffer.concat(chunks)));
              req.on("error", reject);
            })
          : undefined;
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers))
        if (value) headers.set(name, Array.isArray(value) ? value.join(",") : value);
      const request = new Request(`http://127.0.0.1:${port}${req.url}`, {
        method: req.method,
        headers,
        body: body as unknown as BodyInit | undefined,
      });
      let response: Response;
      try {
        // Exactly the production cryptographic verifier; no email/header/unsigned bypass.
        const identity = await verifyIdentity(request, authConfig, keys);
        const info = /^\/api\/member-apps\/([a-z][a-z0-9-]{2,31})$/.exec(req.url ?? "");
        const files = /^\/api\/member-apps\/([a-z][a-z0-9-]{2,31})\/files(?:\?.*)?$/.exec(
          req.url ?? "",
        );
        const icon = /^\/api\/member-apps\/([a-z][a-z0-9-]{2,31})\/icon(?:\?.*)?$/.exec(
          req.url ?? "",
        );
        const skill =
          /^\/api\/skills\/([a-z][a-z0-9-]{2,31})(\/file|\/files|\/download)?(?:\?.*)?$/.exec(
            req.url ?? "",
          );
        const photo = /^\/api\/photos(?:\/([0-9a-f]{32}))?$/.exec(req.url ?? "");
        if (isFiles(req.url))
          response = await fileStoreRequest(request, filesPath(request), identity, {
            load: () => repo.load(),
            files: filesOn ? fileStore : undefined,
            opens: filesOn && openWithOn ? fileOpens : undefined,
          });
        else if (APP_FILES.test(req.url ?? "")) {
          // slice-e2e-only: stands in for the front door (src/member-apps/front-door.ts), whose
          // own checks have their own tests: an active member who may open the app, at a
          // version that says it opens something, while Open with is on. What is answered is
          // production's, for that person.
          const [, appId, rest] = APP_FILES.exec(req.url ?? "")!;
          const state = await repo.load();
          const me = state.members.find(
            (member) => member.subject === identity.subject && member.status === "active",
          );
          const app = appsOnly(state).find((item) => item.id === appId);
          const shown =
            me &&
            app &&
            effectivePermissions(state, me, [memberAppDescriptor(app)]).includes(
              `app.${appId}.open`,
            )
              ? shownVersion(app, editsApp(state, me, appId))
              : null;
          const opens = shown === null ? [] : ((await repo.version(appId, shown))?.opens ?? []);
          response =
            filesOn && openWithOn && me && app && opens.length
              ? await appFilesRequest(
                  request,
                  rest.split("/").filter(Boolean),
                  { me, state, app, opens },
                  { opens: fileOpens },
                )
              : new Response("Not found", { status: 404 });
        } else if (req.url === "/__e2e/files") {
          // slice-e2e-only: switches Files on or off, as FILES_ENABLED does, and Open with, as
          // FILES_OPEN_WITH does. Open with stays as it was when the request does not name it.
          const asked = JSON.parse(body?.toString() ?? "{}") as {
            on?: unknown;
            openWith?: unknown;
          };
          filesOn = asked.on === true;
          if (asked.openWith !== undefined) openWithOn = asked.openWith === true;
          response = Response.json({ on: filesOn, openWith: openWithOn });
        } else if (photo)
          response = photo[1]
            ? await photoFile(photo[1], { photos })
            : await photoChange(request, identity, repo, { photos });
        else if (skill) {
          const deps = { skills };
          response =
            skill[2] === "/file"
              ? await fileRequest(request, identity, skill[1], deps)
              : skill[2] === "/files"
                ? await saveRequest(request, identity, skill[1], deps)
                : skill[2] === "/download"
                  ? await downloadRequest(identity, skill[1], deps)
                  : await infoRequest(identity, skill[1], deps);
        } else if (req.url === "/__e2e/skill") {
          // slice-e2e-only: stands in for a member's AI publishing to a skill, and for the
          // upload address it would send pictures to.
          const { id, create, preview, replaces, ...changes } = JSON.parse(
            body?.toString() ?? "{}",
          );
          if (create)
            await skills.create(identity, {
              id,
              name: "Untitled Skill 1",
              description: "A new, empty skill.",
            });
          response = Response.json(
            await skills.publish(identity, id, changes, { preview, replaces }),
          );
        } else if (icon)
          response = await iconRequest(request, identity, icon[1], { service: memberApps });
        else if (info)
          response = Response.json(
            await appInfo(identity, repo, info[1], {
              usage: (appId) => appUsage(fixture.db, appId),
            }),
          );
        else if (req.url === "/__e2e/app-use") {
          // slice-e2e-only: stands in for the signed-in person using an app at its own address,
          // which the harness does not serve. Counted on the first day an app's owners and
          // editors are shown use, or today once that day has passed.
          const { appId, opens, seconds, counts, on } = JSON.parse(body?.toString() ?? "{}") as {
            appId: string;
            opens: number;
            seconds: number;
            /** The day it happened, as YYYY-MM-DD, for a test of a person's own use by day. */
            on?: string;
            /** What was counted inside the app: screens shown and what the app counts itself. */
            counts?: { kind: "screen" | "event"; name: string; times: number }[];
          };
          const me = (await repo.load()).members.find((m) => m.subject === identity.subject);
          const today = new Date().toISOString().slice(0, 10);
          const day =
            on && /^\d{4}-\d{2}-\d{2}$/.test(on)
              ? on
              : today > APP_ANALYTICS_FROM
                ? today
                : APP_ANALYTICS_FROM;
          if (!me) response = new Response(null, { status: 403 });
          else {
            await fixture.db
              .prepare(
                "INSERT INTO app_usage(member_id, app_id, day, opens, seconds, last_seen) VALUES (?, ?, ?, ?, ?, ?)",
              )
              .bind(me.id, appId, day, opens, seconds, new Date().toISOString())
              .run();
            for (const count of counts ?? [])
              await fixture.db
                .prepare(
                  "INSERT INTO app_counts(member_id, app_id, day, kind, name, times) VALUES (?, ?, ?, ?, ?, ?)",
                )
                .bind(me.id, appId, day, count.kind, count.name, count.times)
                .run();
            response = Response.json({ day });
          }
        } else if (files)
          response = await filesRequest(request, identity, files[1], { service: memberApps });
        else if (req.url === "/__e2e/member-app") {
          // slice-e2e-only: stands in for a member's AI creating and publishing an app.
          const { id, preview, again, replaces, ...bundle } = JSON.parse(body?.toString() ?? "{}");
          // A preview, or a version sent with "again", is a further version of an app that
          // exists; anything else creates it.
          if (!preview && !again)
            await memberApps.create(identity, {
              id,
              name: bundle.name,
              description: bundle.description,
            });
          response = Response.json(
            await memberApps.publish(identity, id, bundle, { preview, replaces }),
          );
        } else
          response = await membershipRequest(request, identity, repo, {
            photos,
            appHost: APP_HOST,
            files: filesOn,
            usage: (memberId) => ownUsage(fixture.db, memberId),
            usageByDay: (memberId) => ownUsageByDay(fixture.db, memberId),
          });
      } catch (error) {
        response = errorResponse(error);
      }
      res.writeHead(response.status, Object.fromEntries(response.headers));
      // As bytes: a skill's pictures and its zip are not text.
      res.end(Buffer.from(await response.arrayBuffer()));
    } else if (
      req.url === "/" ||
      // The launcher with one skill folder open (docs/skills.md#folders).
      /^\/\?folder=[a-z][a-z-]{0,39}$/.test(req.url ?? "") ||
      req.url === "/account" ||
      req.url === "/organization" ||
      req.url === "/platform" ||
      req.url === "/connect-ai" ||
      req.url === "/files" ||
      // With ?open=manage, the address an app's own frame links to for the people who run it.
      // or with ?file=<id>, where a person lands after choosing Open with on a file.
      /^\/build\/[a-z][a-z0-9-]{2,31}(?:\?(?:open=manage|file=[\w-]{22}))?$/.test(req.url ?? "") ||
      /^\/skills\/[a-z][a-z0-9-]{2,31}$/.test(req.url ?? "") ||
      /^\/apps\/[a-z][a-z0-9-]{0,39}(?:\/[a-z0-9-]+)*$/.test(req.url ?? "") ||
      /^\/about\/[a-z][a-z0-9-]{0,39}$/.test(req.url ?? "") ||
      /^\/people\/[\w-]{1,80}$/.test(req.url ?? "")
    ) {
      const html = await vite.transformIndexHtml(
        req.url ?? "/",
        `<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>Slice synthetic browser tests</title></head><body><div id="root"></div><script type="module" src="/tests/e2e/main.tsx"></script></body></html>`,
      );
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(html);
    } else
      vite.middlewares(req, res, () => {
        res.writeHead(404);
        res.end();
      });
  } catch {
    res.writeHead(500);
    res.end("Synthetic harness error");
  }
});
server.listen(port, "127.0.0.1");
async function close() {
  server.close();
  await vite.close();
  await fixture.runtime.dispose();
  await rm(new URL("../../.e2e/identity-key.pem", import.meta.url), { force: true });
  process.exit(0);
}
process.on("SIGINT", () => void close());
process.on("SIGTERM", () => void close());
